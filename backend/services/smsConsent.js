const crypto = require("node:crypto");
const Consent = require("../models/SmsConsent");
const Verification = require("../models/CheckoutVerification");
const {normalizePhone,digest} = require("../utils/checkoutPolicy");
const {CONSENT_VERSION} = require("../utils/smsMarketing");

// The verification must precede an explicit action and must not be replayed after an opt-out.
async function changeVerifiedPreference({phone,verificationToken,subscribe,consentVersion,source}) {
  phone = normalizePhone(phone);
  if(!phone || typeof verificationToken !== "string" || !/^[a-f0-9]{64}$/.test(verificationToken)) return {code:403,message:"Verify your phone first."};
  if(typeof subscribe !== "boolean" || (subscribe && consentVersion !== CONSENT_VERSION)) return {code:400,message:"Select your SMS preference and accept the current consent wording."};
  const now = new Date();
  const verification = await Verification.findOne({phone,tokenHash:digest(verificationToken),verifiedUntil:{$gt:now}}).select("verifiedUntil").lean();
  if(!verification) return {code:403,message:"Phone verification expired. Please verify again."};
  const verifiedAt = new Date(+verification.verifiedUntil - 30*60000);
  // Each verification authorizes at most one preference change. An old request cannot undo a later opt-out.
  const values = {subscribed:subscribe,lastActionAt:now,verifiedAt};
  if(subscribe) Object.assign(values,{consentVersion:CONSENT_VERSION,consentedAt:now,consentSource:source==="checkout"?"checkout":"preferences"});
  else values.optedOutAt = now;
  // Wait for the unique phone/token indexes before any upsert.
  await Consent.init();
  let result;
  try {
    result = await Consent.findOneAndUpdate({phone,$or:[{lastActionAt:{$lt:verifiedAt}},{lastActionAt:{$exists:false}}]},
      {$set:values,$setOnInsert:{phone,optOutToken:crypto.randomBytes(16).toString("base64url")}},
      {upsert:true,new:true,runValidators:true,setDefaultsOnInsert:true});
  } catch(e) {
    if(e.code!==11000) throw e;
    result = await Consent.findOne({phone});
    if(!result || result.subscribed!==subscribe || (subscribe && result.consentVersion!==CONSENT_VERSION)) return {code:409,message:"Your preference was already changed. Verify your phone again to change it."};
  }
  return {code:200,subscribed:result.subscribed,message:subscribe?"You are subscribed to Mieza promotional SMS.":"You are unsubscribed from Mieza promotional SMS."};
}
async function optOut(token) {
  if(typeof token!=="string" || !/^[A-Za-z0-9_-]{22}$/.test(token)) return false;
  // Always advance the action time, including repeated opt-out clicks.
  const now = new Date();
  const result = await Consent.updateOne({optOutToken:token},{$set:{subscribed:false,optedOutAt:now,lastActionAt:now}});
  return Boolean(result.matchedCount);
}
module.exports={changeVerifiedPreference,optOut};
