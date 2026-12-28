const express = require("express");
const crypto = require("node:crypto");
const Verification = require("../models/CheckoutVerification");
const Order = require("../models/Order");
const sms = require("../config/sms");
const {normalizePhone,digest,codeHash,TERMS_VERSION} = require("../utils/checkoutPolicy");
const router = express.Router();
const MIN = 60000;
const DAY = 24*60*MIN;
// In addition to the persistent per-phone limits, bound aggregate SMS traffic.
let sends = [];
router.post("/send-code", require("../utils/security").rateLimit({windowMs:600000,max:15}), async (req,res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({message:"Enter a valid Ghanaian phone number."});
  if (!process.env.JWT_SECRET || !process.env.ARKESEL_API_KEY) return res.status(503).json({message:"SMS verification is temporarily unavailable. Contact Mieza support."});
  const now = Date.now();
  sends = sends.filter(t=>t>now-10*MIN);
  if(sends.length>=100) return res.status(429).json({message:"SMS verification is busy. Please try again later."});
  try {
    const code = String(crypto.randomInt(100000,1000000));
    const existing = await Verification.findOne({phone});
    const reset = !existing || +existing.windowStart <= now-DAY;
    if(existing && +existing.sentAt>now-MIN) return res.status(429).json({message:"Wait one minute before requesting another code."});
    if(existing && !reset && existing.sendCount>=5) return res.status(429).json({message:"Daily SMS limit reached. Try again tomorrow or contact support."});
    sends.push(now);
    const values = {phone,codeHash:codeHash(phone,code),codeExpiresAt:new Date(now+5*MIN),tokenHash:null,verifiedUntil:null,attempts:0,sendCount:reset?1:existing.sendCount+1,windowStart:reset?new Date(now):existing.windowStart,sentAt:new Date(now),expiresAt:new Date(now+DAY)};
    if(existing){
      const changed=await Verification.updateOne({_id:existing._id,sentAt:existing.sentAt},{$set:values});
      if(!changed.modifiedCount) return res.status(429).json({message:"A code was just requested. Wait one minute."});
    }else await Verification.create(values);
    await sms(phone,"Mieza phone verification code: "+code+". Expires in 5 minutes. Never share this code with anyone.");
    return res.json({message:"Code sent. Check your SMS."});
  }catch(e){return res.status(e.code===11000?429:503).json({message:e.code===11000?"A code was just requested. Please wait.":"Unable to send verification SMS. Please try again shortly."});}
});
router.post("/verify-code",require("../utils/security").rateLimit({windowMs:600000,max:40}),async(req,res)=>{
  const phone=normalizePhone(req.body.phone), code=String(req.body.code||"");
  if(!phone||!/^\d{6}$/.test(code)) return res.status(400).json({message:"Enter your six-digit SMS code."});
  try{
    const now=new Date();
    const challenge=await Verification.findOneAndUpdate({phone,codeExpiresAt:{$gt:now},attempts:{$lt:5},codeHash:{$ne:null}},{$inc:{attempts:1}},{new:true});
    if(!challenge||challenge.codeHash!==codeHash(phone,code)) return res.status(400).json({message:"Invalid or expired code. Check the code or request a new one."});
    const token=crypto.randomBytes(32).toString("hex");
    const verified=await Verification.updateOne({_id:challenge._id,codeHash:challenge.codeHash,sentAt:challenge.sentAt,codeExpiresAt:{$gt:now}},{$set:{codeHash:null,tokenHash:digest(token),verifiedUntil:new Date(+now+30*MIN)}});
    if(!verified.modifiedCount) return res.status(409).json({message:"Code already used. Request a new code."});
    const restricted=!!await Order.exists({customerPhone:phone,"failureReview.restricted":true});
    res.json({token,phone,restricted,termsVersion:TERMS_VERSION,expiresIn:1800});
  }catch(e){res.status(503).json({message:"Unable to verify phone. Try again."});}
});
async function verifiedCheckout(phone,token){
  if(!phone||typeof token!=="string"||!/^([a-f0-9]{64})$/.test(token))return null;
  const tokenHash=digest(token);
  return await Verification.exists({phone,tokenHash,verifiedUntil:{$gt:new Date()}})?tokenHash:null;
}
module.exports={router,verifiedCheckout};
