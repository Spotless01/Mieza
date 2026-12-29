"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const express=require("express");
const partner=require("../services/dawuroboSandbox");
const {makeRouter,makeWebhook}=require("../routes/deliveryPartners");
const env={MIEZA_DAWUROBO_SANDBOX:"true",DAWUROBO_STAGING_API_KEY:"pk_staging_fake_fixture_123",DAWUROBO_STAGING_SIGNING_SECRET:"sk_fake_fixture_123",DAWUROBO_STAGING_WEBHOOK_SECRET:"fake-webhook-fixture-not-a-real-secret"};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
test("stage-only gate, exact-byte HMAC, fixed host, no redirects, private headers",async()=>{
  let seen=0;
  const payload={pickup_location:{coordinates:{lat:5.58,lng:-0.22}},delivery_location:{coordinates:{lat:5.55,lng:-0.20}},priority:"standard"};
  const transport=async(url,opts)=>{
    seen++;assert.equal(url,"https://delivery.dawurobo.com/api/v1/delivery/orders.estimate");
    assert.equal(opts.redirect,"error");assert.equal(opts.method,"POST");assert.equal(opts.body,JSON.stringify(payload));
    const digest=crypto.createHash("sha256").update(opts.body).digest("hex");
    const canonical=["POST","/api/v1/delivery/orders.estimate","",digest,"1800000000","test-nonce"].join("\n");
    assert.equal(opts.headers["X-Signature"],crypto.createHmac("sha256",env.DAWUROBO_STAGING_SIGNING_SECRET).update(canonical).digest("hex"));
    assert.equal(opts.headers["X-API-Key"],env.DAWUROBO_STAGING_API_KEY);
    return response({status:"success",data:{estimated_price:12}});
  };
  const opts={env,transport,now:()=>1800000000000,nonce:()=>"test-nonce"};
  assert.deepEqual(await partner.call("orders.estimate",payload,opts),{estimated_price:12});
  await assert.rejects(partner.call("orders.estimate",payload,{...opts,env:{...env,MIEZA_DAWUROBO_SANDBOX:"false"}}),{code:"SANDBOX_NOT_CONFIGURED"});
  await assert.rejects(partner.call("orders.estimate",payload,{...opts,env:{...env,DAWUROBO_STAGING_API_KEY:"pk_production_fixture123"}}),{code:"SANDBOX_NOT_CONFIGURED"});
  await assert.rejects(partner.call("wallet.topup",{},opts),{code:"OPERATION_NOT_ALLOWED"});
  await assert.rejects(partner.call("orders.create",{payment:{payer:"partner"}},opts),{code:"WALLET_NOT_ALLOWED"});
  assert.equal(seen,1);
  assert.deepEqual(partner.safeConfiguration(env),{enabled:true,configured:true,webhookConfigured:true,productionDispatch:false});
});
test("provider errors and malformed or oversized responses fail closed without leaking details",async()=>{
  const opts={env,transport:async()=>response({status:"error",message:"private-key-and-customer-phone",code:"DUPLICATE_ORDER_REFERENCE"},409)};
  await assert.rejects(partner.call("orders.create",{payment:{payer:"recipient"}},opts),e=>e.code==="DUPLICATE_ORDER_REFERENCE"&&!e.message.includes("private-key"));
  await assert.rejects(partner.call("health",undefined,{env,transport:async()=>new Response("x".repeat(140000))}),{code:"RESPONSE_TOO_LARGE"});
  await assert.rejects(partner.call("health",undefined,{env,transport:async()=>{throw Error("SECRET");}}),e=>e.code==="NETWORK_OR_TIMEOUT"&&!e.message.includes("SECRET"));
  const result=partner.safeSummary("get",{order_details:{order_id:"ORD-abc",status:"placed",phone:"private",amount:8},secret:"private"});
  assert.equal(result.orderId,"ORD-abc");assert.equal(result.status,"placed");assert.equal(result.amount,8);assert.ok(!JSON.stringify(result).includes("private"));
});
test("synthetic data only, stable reference and recipient fee only",()=>{
  const ref="MIEZA-SBX-"+"a".repeat(32), f=partner.fixture("test-1",ref,Date.UTC(2027,0,2));
  assert.equal(f.create.order_reference,ref);assert.deepEqual(f.create.payment,{payer:"recipient"});
  assert.equal(f.create.delivery.city,"Accra");assert.match(f.create.customer.name,/Sandbox/);
  assert.equal(f.create.delivery_date,"2027-01-04");assert.throws(()=>partner.fixture("user-order",ref));
});
test("signed webhook exact bytes, tamper, stale timestamps, and non-test event handling",()=>{
  const now=Date.UTC(2027,0,2), signed=raw=>crypto.createHmac("sha256",env.DAWUROBO_STAGING_WEBHOOK_SECRET).update(raw).digest("hex");
  const raw=Buffer.from(JSON.stringify({event:"test.webhook",timestamp:new Date(now).toISOString()}));
  const opts={env,now:()=>now};
  assert.equal(partner.verifyTestWebhook(raw,signed(raw),opts).event,"test.webhook");
  assert.throws(()=>partner.verifyTestWebhook(Buffer.concat([raw,Buffer.from(" ")]),signed(raw),opts),{code:"INVALID_SIGNATURE"});
  assert.throws(()=>partner.verifyTestWebhook(raw,"0".repeat(64),opts),{code:"INVALID_SIGNATURE"});
  const stale=Buffer.from(JSON.stringify({event:"readiness.check",timestamp:new Date(now-3*3600000).toISOString()}));
  assert.throws(()=>partner.verifyTestWebhook(stale,signed(stale),opts),{code:"STALE_TEST"});
  const live=Buffer.from('{"event_type":"order.delivered","order_data":{"internal_order_id":"ORD-123"}}');
  assert.equal(partner.verifyTestWebhook(live,signed(live),opts),null);
});
function memory(){
  const docs=new Map();
  function change(doc,u){if(u.$set)Object.assign(doc,u.$set);for(const k of Object.keys(u.$unset||{}))delete doc[k];return doc}
  return {
    find:()=>({lean:async()=>[...docs.values()]}),
    updateOne:async(q,u,o)=>{let d=docs.get(q._id);if(!d&&o?.upsert){d={_id:q._id,...u.$setOnInsert};docs.set(q._id,d);}if(d&&(!q.lockToken||q.lockToken===d.lockToken))change(d,u);},
    findOneAndUpdate:async(q,u)=>{const d=docs.get(q._id);if(!d||q.$or&&d.lockUntil&&d.lockUntil>new Date()||q.lockToken&&q.lockToken!==d.lockToken)return null;return {...change(d,u)}}
  };
}
function receiptMemory(){const rows=new Map();return {rows,create:async d=>{if(rows.has(d._id))throw Object.assign(Error(),{code:11000});rows.set(d._id,{...d,receivedAt:new Date()})},findOne:()=>({sort:()=>({select:()=>({lean:async()=>[...rows.values()].at(-1)})})})}}
test("protected HTTP routes isolate tests, require owner MFA cookie, preserve uncertain booking reference and dedupe receipts",async t=>{
  const app=express();const receipts=receiptMemory(), tests=memory(), calls=[];
  let failCreate=true, unblock;
  app.post("/webhook",express.raw({type:"application/json"}),makeWebhook({receipts,env}));
  app.use(express.json());
  app.use("/admin",makeRouter({tests,receipts,env,
    auth:(req,res,next)=>{if(!req.get("x-fixture-role"))return res.sendStatus(401);req.admin={id:"test-owner",role:req.get("x-fixture-role"),mfa:req.get("x-fixture-mfa")==="yes",transport:req.get("x-fixture-transport")};next()},
    api:async (op,payload)=>{calls.push({op,payload});if(op==="orders.create"&&failCreate){failCreate=false;throw new partner.PartnerError("NETWORK_OR_TIMEOUT",502)}if(op==="orders.create"){if(unblock)await unblock;return {order_details:{order_id:"ORD-fixture",pickup_date:"2027-01-04"}}}return {order_details:{order_id:"ORD-fixture",status:"placed"},estimated_price:8}}
  }));
  const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());await new Promise(r=>server.on("listening",r));
  const base="http://127.0.0.1:"+server.address().port;
  const headers={"content-type":"application/json","x-fixture-role":"owner","x-fixture-mfa":"yes","x-fixture-transport":"cookie"};
  const call=(path,method="GET",h=headers,body={})=>fetch(base+path,{method,headers:h,...(method==="POST"?{body:JSON.stringify(body)}:{})});
  assert.equal((await call("/admin","GET",{})).status,401);
  assert.equal((await call("/admin","GET",{...headers,"x-fixture-role":"staff"})).status,403);
  assert.equal((await call("/admin","GET",{...headers,"x-fixture-mfa":"no"})).status,403);
  assert.equal((await call("/admin","GET",{...headers,"x-fixture-transport":"bearer"})).status,403);
  assert.equal((await call("/admin/tests/test-1/create","POST",headers,{customer:"private"})).status,400);
  assert.equal(calls.length,0);
  assert.equal((await call("/admin/tests/test-1/create","POST")).status,502);
  const first=await (await call("/admin")).json();
  assert.equal(first.slots[0].bookingState,"unknown");assert.equal(first.productionDispatch,false);assert.ok(!JSON.stringify(first).includes(env.DAWUROBO_STAGING_API_KEY));
  let release;unblock=new Promise(r=>release=r);
  const pending=call("/admin/tests/test-1/create","POST");
  while(calls.length<2)await new Promise(r=>setTimeout(r,5));
  assert.equal((await call("/admin/tests/test-1/create","POST")).status,409);
  release();assert.equal((await pending).status,200);
  assert.equal(calls[0].payload.order_reference,calls[1].payload.order_reference);
  assert.equal((await call("/admin/tests/test-1/create","POST")).status,409);
  assert.equal((await call("/admin/tests/test-1/get","POST")).status,200);
  assert.equal((await call("/admin/tests/test-1/cancel","POST")).status,200);
  assert.equal((await call("/admin/tests/test-1/cancel","POST")).status,409);
  const event={event:"test.webhook"}, sig=crypto.createHmac("sha256",env.DAWUROBO_STAGING_WEBHOOK_SECRET).update(JSON.stringify(event)).digest("hex");
  assert.equal((await call("/webhook","POST",{"content-type":"application/json","x-webhook-signature":"0".repeat(64)},event)).status,401);
  for(let i=0;i<2;i++)assert.equal((await call("/webhook","POST",{"content-type":"application/json","x-webhook-signature":sig},event)).status,204);
  assert.equal(receipts.rows.size,1);
});
test("public Mapbox configuration never returns secret or malformed tokens",t=>{
  const {MAPBOX_PUBLIC_TOKEN,MAPBOX_TOKEN}=process.env;
  t.after(()=>{for(const [k,v] of Object.entries({MAPBOX_PUBLIC_TOKEN,MAPBOX_TOKEN}))v===undefined?delete process.env[k]:process.env[k]=v});
  const handle=require("../routes/config").stack.find(x=>x.route?.path==="/mapbox").route.stack[0].handle;
  function check(){let status=200,data;const res={status(n){status=n;return this},json(v){data=v;return this}};handle({},res);return {status,data}}
  delete process.env.MAPBOX_PUBLIC_TOKEN;process.env.MAPBOX_TOKEN="sk.fixture.secret";
  assert.equal(check().status,503);assert.ok(!JSON.stringify(check()).includes("sk.fixture.secret"));
  process.env.MAPBOX_PUBLIC_TOKEN="pk.fixture.public";
  assert.deepEqual(check(),{status:200,data:{token:"pk.fixture.public"}});
});
