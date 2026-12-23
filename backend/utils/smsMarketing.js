const CONSENT_VERSION = "2026-12-23";
const SITE = "https://miezadelivery.com";
const MAX_RECIPIENTS = 500;
const DAY = 86400000;
const GSM_BASIC = new Set(Array.from("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"));
const GSM_EXT = new Set(Array.from("^{}\\[~]|€\f"));
function segments(text) {
  let count = 0;
  for(const ch of text) {
    if(GSM_BASIC.has(ch)) count++;
    else if(GSM_EXT.has(ch)) count += 2;
    else return text.length <= 70 ? 1 : Math.ceil(text.length / 67);
  }
  return count <= 160 ? 1 : Math.ceil(count / 153);
}
function firstName(value) {
  return String(value || "").trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{M}'’-]/gu,"").slice(0,30) || "Customer";
}
function messageFor(template, name, optOutToken) {
  return "MIEZA: " + template.replaceAll("{{firstName}}", firstName(name)) +
    "\nOpt out: " + SITE + "/sms-preferences.html#" + optOutToken;
}
function validateDraft(body) {
  const template = typeof body?.message === "string" ? body.message.trim() : "";
  if(!template || template.length > 450 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(template)) throw Error("Enter a message of 1–450 characters.");
  const f = body.filters || {};
  const location = typeof f.location === "string" ? f.location.trim().slice(0,80) : "";
  const minOrders = Number(f.minOrders ?? 1), lastOrderWithinDays = Number(f.lastOrderWithinDays ?? 0);
  if(!Number.isInteger(minOrders)||minOrders<1||minOrders>100||!Number.isInteger(lastOrderWithinDays)||lastOrderWithinDays<0||lastOrderWithinDays>3650) throw Error("Invalid audience filters.");
  return {template, filters:{location,minOrders,lastOrderWithinDays}};
}
function aggregateOrders(orders, normalizePhone) {
  const customers = new Map();
  for(const order of orders) {
    const phone = normalizePhone(order.customerPhone);
    const last = +new Date(order.deliveredAt || order.createdAt);
    if(!phone || !Number.isFinite(last)) continue;
    const existing = customers.get(phone);
    if(existing) {
      existing.orders++;
      if(last >= existing.last) Object.assign(existing,{last,name:firstName(order.customerName),address:String(order.customerAddress || "")});
    } else customers.set(phone,{phone,orders:1,last,name:firstName(order.customerName),address:String(order.customerAddress || "")});
  }
  return [...customers.values()];
}
function matches(c, f, now=Date.now()) {
  return c.orders >= f.minOrders && (!f.location || c.address.toLowerCase().includes(f.location.toLowerCase())) &&
    (!f.lastOrderWithinDays || c.last >= now-f.lastOrderWithinDays*DAY);
}
function eligible(consent, now=Date.now()) {
  return Boolean(consent?.subscribed === true && consent.consentVersion === CONSENT_VERSION && consent.consentedAt &&
    consent.verifiedAt && (!consent.lastAttemptAt || +consent.lastAttemptAt <= now-DAY));
}
function sendWindow(now=new Date()) { return now.getUTCDay() !== 0 && now.getUTCHours() >= 8 && now.getUTCHours() < 19; }
function configuredRate(value=process.env.SMS_BROADCAST_SEGMENT_COST_GHS) {
  if(value == null || String(value).trim()==="") return null;
  const n = Number(value); return Number.isFinite(n)&&n>0 ? n : null;
}
function enabled() {return process.env.CUSTOMER_SMS_BROADCAST_ENABLED === "true" && Boolean(process.env.ARKESEL_API_KEY);}
function summarize(c) {
  const counts = {pending:0,sending:0,accepted:0,failed:0,unknown:0,skipped:0};
  for(const r of c.recipients || []) counts[r.status]++;
  return {id:String(c._id),message:c.template,state:c.state,audience:c.audience,units:c.units,rate:c.rate ?? null,
    estimatedCost:c.rate == null ? null : Math.round(c.units*c.rate*100)/100,counts,createdAt:c.createdAt,queuedAt:c.queuedAt,finishedAt:c.finishedAt};
}
module.exports = {CONSENT_VERSION,SITE,MAX_RECIPIENTS,DAY,segments,firstName,messageFor,validateDraft,aggregateOrders,matches,eligible,sendWindow,configuredRate,enabled,summarize};
