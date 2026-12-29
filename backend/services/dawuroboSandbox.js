"use strict";
// The only network path to Dawurobo. This release deliberately cannot use
// production credentials, send marketplace orders, or spend wallet funds.
const crypto = require("node:crypto");
const ORIGIN = "https://delivery.dawurobo.com";
const PREFIX = "/api/v1/delivery/";
const operations = Object.freeze({
  health: "GET", "orders.estimate": "POST", "orders.create": "POST",
  "orders.get": "POST", "orders.track": "POST", "orders.cancel": "POST"
});
const slots = Object.freeze(["test-1", "test-2", "test-3"]);
const states = new Set(["placed","accepted","processing","rejected","received","toGoOut","pickedUp","inTransit","inTransitToHub","inTransitToRecipient","delivered","cancelled","rescheduled","returned","to_return_to_vendor","returned_to_vendor","refunded"]);
const hash = input => crypto.createHash("sha256").update(input).digest("hex");
class PartnerError extends Error {
  constructor(code, status = 503) { super("Dawurobo sandbox action could not be confirmed."); this.code = code; this.status = status; }
}
function configuration(env = process.env) {
  const key = env.DAWUROBO_STAGING_API_KEY || "";
  const secret = env.DAWUROBO_STAGING_SIGNING_SECRET || "";
  const webhook = env.DAWUROBO_STAGING_WEBHOOK_SECRET || "";
  const enabled = env.MIEZA_DAWUROBO_SANDBOX === "true";
  const valid = /^pk_staging_[A-Za-z0-9_-]{8,256}$/.test(key) &&
    /^sk_[A-Za-z0-9_-]{8,256}$/.test(secret) && key !== secret;
  const webhookValid = typeof webhook === "string" && webhook.length >= 24 && webhook.length <= 512 && webhook !== secret && webhook !== key;
  return { enabled, configured: valid, webhookConfigured: webhookValid, key, secret, webhook,
    namespace: valid ? hash(key) : "" };
}
function proofId(env=process.env) {
  const c=configuration(env);
  if(!c.configured)return null;
  return hash(JSON.stringify([c.key,c.secret,c.webhook,env.MIEZA_DAWUROBO_CREDENTIAL_GENERATION||"environment"]));
}
function safeConfiguration(env) {
  const {enabled, configured, webhookConfigured} = configuration(env);
  return {enabled, configured, webhookConfigured, productionDispatch:false};
}
function requireConfig(env) {
  const c = configuration(env);
  if (!c.enabled || !c.configured) throw new PartnerError("SANDBOX_NOT_CONFIGURED");
  return c;
}
function signature(secret, method, path, body, timestamp, nonce) {
  const canonical = [method, path, "", hash(body), timestamp, nonce].join("\n");
  return crypto.createHmac("sha256", secret).update(canonical).digest("hex");
}
async function boundedJSON(response) {
  if (!response.body) throw new PartnerError("INVALID_RESPONSE",502);
  const parts = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 128 * 1024) throw new PartnerError("RESPONSE_TOO_LARGE",502);
    parts.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); }
  catch { throw new PartnerError("INVALID_RESPONSE",502); }
}
async function call(operation, payload, {env=process.env, transport=globalThis.fetch, now=Date.now, nonce=crypto.randomUUID} = {}) {
  const config = requireConfig(env);
  if (!Object.hasOwn(operations,operation)) throw new PartnerError("OPERATION_NOT_ALLOWED",400);
  if (operation === "orders.create" && payload?.payment?.payer !== "recipient") throw new PartnerError("WALLET_NOT_ALLOWED",400);
  const method = operations[operation], path = PREFIX + operation;
  const body = method === "GET" ? "" : JSON.stringify(payload);
  const timestamp = String(Math.floor(now()/1000)), unique = nonce();
  try {
    const response = await transport(ORIGIN+path, {
      method, redirect:"error", signal:AbortSignal.timeout(10000),
      headers:{"Accept":"application/json","Content-Type":"application/json","X-API-Key":config.key,
        "X-Signature":signature(config.secret,method,path,body,timestamp,unique),"X-Timestamp":timestamp,"X-Nonce":unique},
      ...(method === "POST" ? {body} : {})
    });
    const json = await boundedJSON(response);
    if (!response.ok || json?.status === "error" || json?.status === false) {
      // Do not reflect the provider's arbitrary error strings or request details.
      const raw = json?.code || json?.error?.code;
      const safeCodes = ["DUPLICATE_ORDER_REFERENCE","NON_WORKING_DAY","DATE_BLOCKED","DATE_IN_PAST","ROUTE_NOT_PRICED","DOOR_NOT_AVAILABLE","INVALID_SIGNATURE","INSUFFICIENT_SCOPE","ORDER_NOT_FOUND","MISSING_REQUIRED_FIELD","CANCELLATION_REFUSED","INVALID_ORDER_STATUS"];
      throw new PartnerError(safeCodes.includes(raw) ? raw : response.status === 409 ? "DUPLICATE_OR_CONFLICT" : "PROVIDER_REJECTED",
        response.status >= 400 && response.status < 500 ? 409 : 502);
    }
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new PartnerError("INVALID_RESPONSE",502);
    return json.data && typeof json.data === "object" ? json.data : json;
  } catch (err) {
    if (err instanceof PartnerError) throw err;
    throw new PartnerError("NETWORK_OR_TIMEOUT",502);
  }
}
// Entirely synthetic. Never take customer, merchant, location or payment data
// from the browser or marketplace database for these sandbox bookings.
function fixture(slot, reference, now=Date.now()) {
  if (!slots.includes(slot) || !/^MIEZA-SBX-[a-f0-9]{32}$/.test(reference)) throw new PartnerError("INVALID_TEST",400);
  const i = slots.indexOf(slot);
  const pickup={lat:5.58,lng:-0.22}, drop={lat:5.556+i*0.001,lng:-0.2057};
  const date=new Date(now+86400000);
  if(date.getUTCDay()===0)date.setUTCDate(date.getUTCDate()+1);
  const day=date.toISOString().slice(0,10);
  return {
    estimate:{pickup_location:{coordinates:pickup},delivery_location:{coordinates:drop},priority:"standard"},
    create:{order_reference:reference,customer:{name:"Mieza Sandbox Recipient",phone:"0200000000"},
      delivery:{address:"Sandbox test destination (not a real delivery)",city:"Accra",region:"Greater Accra",coordinates:drop},
      pickup:{address:"Sandbox test pickup (not a real delivery)",contact_person:"Mieza Sandbox Vendor",contact_phone:"0200000000",coordinates:pickup},
      item:"Synthetic test parcel",delivery_date:day,payment:{payer:"recipient"},special_instructions:"SANDBOX ONLY. Do not dispatch."}
  };
}
const remoteId = v => typeof v==="string" && /^ORD-[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null;
function safeSummary(operation,data) {
  const details = data?.order_details || data?.order_data || data?.order || data;
  const id=remoteId(details?.order_id || details?.internal_order_id);
  const status=data?.current_status || details?.current_status || details?.status || data?.status;
  const amount=data?.estimated_price ?? details?.estimated_price ?? data?.amount ?? details?.amount;
  const value=typeof amount==="number" ? amount : typeof amount==="string" && /^\d{1,6}(\.\d{1,2})?$/.test(amount) ? Number(amount) : NaN;
  const date=v=>typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  return {orderId:id, status:states.has(status)?status:null, amount:Number.isFinite(value)&&value>=0&&value<=1e6?value:null,
    pickupDate:date(details?.pickup_date),deliveryDate:date(details?.delivery_date),deferred:!!details?.deferred};
}
function verifyTestWebhook(raw, signatureValue, {env=process.env,now=Date.now}={}) {
  const c=configuration(env);
  if (!c.enabled || !c.configured || !c.webhookConfigured) throw new PartnerError("WEBHOOK_DISABLED",503);
  if(!Buffer.isBuffer(raw)||raw.length>64*1024||typeof signatureValue!=="string"||! /^[a-f0-9]{64}$/i.test(signatureValue)) throw new PartnerError("INVALID_SIGNATURE",401);
  const expected=crypto.createHmac("sha256",c.webhook).update(raw).digest();
  if(!crypto.timingSafeEqual(expected,Buffer.from(signatureValue,"hex"))) throw new PartnerError("INVALID_SIGNATURE",401);
  let data;try{data=JSON.parse(raw.toString("utf8"));}catch{throw new PartnerError("INVALID_JSON",400);}
  // No production or sandbox order event can modify a marketplace order here.
  const event=data?.event;
  if(!["test.webhook","readiness.check"].includes(event))return null;
  if(data.timestamp!==undefined){
    const t=typeof data.timestamp==="string"?Date.parse(data.timestamp):NaN;
    if(!Number.isFinite(t)||t>now()+60000||t<now()-2*3600000)throw new PartnerError("STALE_TEST",422);
  }
  const digest=hash(raw);
  return {event,digest,namespace:c.namespace,proof:data.timestamp===undefined?null:proofId(env),
    receiptId:crypto.createHmac("sha256",c.webhook).update(digest).digest("hex")};
}
module.exports={PartnerError,slots,configuration,proofId,safeConfiguration,requireConfig,signature,call,fixture,safeSummary,remoteId,verifyTestWebhook};
