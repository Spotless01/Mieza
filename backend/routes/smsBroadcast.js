const express=require("express");
const mongoose=require("mongoose");
const Order=require("../models/Order");
const Consent=require("../models/SmsConsent");
const Campaign=require("../models/SmsCampaign");
const admin=require("../middleware/adminMiddleware");
const role=require("../middleware/requireAdminRole");
const {normalizePhone}=require("../utils/checkoutPolicy");
const marketing=require("../utils/smsMarketing");
const router=express.Router();
router.use(admin,role("owner"),(_req,res,next)=>{res.set("Cache-Control","no-store");next();});

// The existing delivered-order population is the source of truth. Recompute
// automatically from order history and saved consent; never infer consent from a purchase.
async function readAudience(filters={location:"",minOrders:1,lastOrderWithinDays:0}){
  const orders=await Order.find({status:"delivered"}).select("customerPhone customerName customerAddress deliveredAt createdAt").lean();
  const customers=marketing.aggregateOrders(orders,normalizePhone).filter(c=>marketing.matches(c,filters));
  const consents=await Consent.find({phone:{$in:customers.map(c=>c.phone)}}).select("+optOutToken").lean();
  return {customers,byPhone:new Map(consents.map(c=>[c.phone,c]))};
}
const hasActiveConsent=c=>Boolean(c?.subscribed===true && c.consentVersion===marketing.CONSENT_VERSION &&
  c.consentedAt && c.verifiedAt && c.optOutToken);

router.get("/audience",async(_req,res)=>{
  try{
    const {customers,byPhone}=await readAudience();
    const summary={total:customers.length,subscribed:0,notSubscribed:0,optedOut:0,eligible:0,recentlyContacted:0};
    for(const customer of customers){
      const c=byPhone.get(customer.phone);
      if(!hasActiveConsent(c)){
        if(c?.subscribed===false)summary.optedOut++;
        else summary.notSubscribed++;
        continue;
      }
      summary.subscribed++;
      if(marketing.eligible(c))summary.eligible++;
      else summary.recentlyContacted++;
    }
    // Counts only, never disclose customer contact details or unsubscribe tokens.
    res.json(summary);
  }catch(e){
    console.error("Customer SMS audience check failed:",e.name);
    res.status(503).json({message:"Unable to check previous customer SMS subscriptions. Try again."});
  }
});

router.post("/preview",async(req,res)=>{
  let draft;
  try {draft=marketing.validateDraft(req.body);} catch(e){return res.status(400).json({message:e.message});}
  try {
    // Only completed purchases count. No automatic consent is inferred from existing orders.
    const {customers,byPhone}=await readAudience(draft.filters);
    const audience={matched:customers.length,eligible:0,noConsent:0,recentlyContacted:0};
    const recipients=[];
    let units=0,example=null;
    for(const customer of customers) {
      const c=byPhone.get(customer.phone);
      if(!hasActiveConsent(c)) {audience.noConsent++;continue;}
      if(!marketing.eligible(c)){audience.recentlyContacted++;continue;}
      const message=marketing.messageFor(draft.template,customer.name,c.optOutToken);
      const count=marketing.segments(message);
      recipients.push({consentId:c._id,consentedAt:c.consentedAt,firstName:customer.name,segments:count,status:"pending"});
      units+=count;audience.eligible++;
      if(!example) example=marketing.messageFor(draft.template,"Customer","example-unsubscribe-link");
    }
    if(recipients.length>marketing.MAX_RECIPIENTS) return res.status(400).json({message:"Too many eligible recipients for one campaign. Narrow the filters to "+marketing.MAX_RECIPIENTS+" or fewer."});
    const rate=marketing.configuredRate();
    if(!recipients.length)return res.json({id:null,audience,units:0,rate,estimatedCost:rate===null?null:0,enabled:marketing.enabled(),example:marketing.messageFor(draft.template,"Customer","example-unsubscribe-link")});
    const campaign=await Campaign.create({createdBy:req.admin.id,...draft,audience,units,rate,recipients,expiresAt:new Date(Date.now()+10*60000)});
    res.json({...marketing.summarize(campaign),enabled:marketing.enabled(),example});
  }catch(e){
    console.error("Customer SMS preview failed:",e.name);
    res.status(503).json({message:"Could not prepare the recipient list. Try again."});
  }
});

router.post("/:id/send",async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id)||req.body?.confirm!==true)return res.status(400).json({message:"Review and explicitly confirm the preview."});
  if(!marketing.enabled())return res.status(503).json({message:"Customer SMS sending is disabled or the SMS provider is not configured."});
  try {
    // Atomic transition: retries and double-clicks never enqueue the same draft twice.
    const now=new Date();
    const queued=await Campaign.findOneAndUpdate({_id:req.params.id,createdBy:req.admin.id,state:"draft",expiresAt:{$gt:now}},
      {$set:{state:"queued",queuedAt:now},$unset:{expiresAt:1}},
      {new:true});
    if(queued)return res.status(202).json(marketing.summarize(queued));
    const existing=await Campaign.findOne({_id:req.params.id,createdBy:req.admin.id,state:{$in:["queued","sending","finished"]}});
    if(existing)return res.json(marketing.summarize(existing));
    res.status(409).json({message:"The preview has expired. Generate a fresh preview."});
  }catch(e){res.status(503).json({message:"Could not queue campaign. Check history before retrying."});}
});

router.get("/history",async(_req,res)=>{
  try {
    const rows=await Campaign.find({state:{$ne:"draft"}}).sort({createdAt:-1}).limit(30).lean();
    res.json({enabled:marketing.enabled(),campaigns:rows.map(marketing.summarize)});
  }catch(e){res.status(503).json({message:"Unable to load broadcast history."});}
});
module.exports=router;
