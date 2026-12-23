const express = require("express");
const {changeVerifiedPreference,optOut} = require("../services/smsConsent");
const router=express.Router();
router.post("/preference",async(req,res)=>{
  res.set("Cache-Control","no-store");
  try {
    const result=await changeVerifiedPreference(req.body || {});
    res.status(result.code).json({message:result.message,subscribed:result.subscribed});
  } catch(e) {
    console.error("SMS preference update failed:",e.name);
    res.status(503).json({message:"Could not save your SMS preference. Please try again."});
  }
});
router.post("/unsubscribe",async(req,res)=>{
  res.set("Cache-Control","no-store");
  try {
    if(!await optOut(req.body?.token)) return res.status(400).json({message:"Invalid unsubscribe link. Verify your phone below to manage your preference."});
    res.json({message:"You are unsubscribed from Mieza promotional SMS. Order and delivery messages are unaffected."});
  } catch(e) {res.status(503).json({message:"Could not unsubscribe. Please try again."});}
});
module.exports=router;
