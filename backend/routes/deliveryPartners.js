"use strict";
const express=require("express");
const crypto=require("node:crypto");
const adminMiddleware=require("../middleware/adminMiddleware");
const ownerOnly=require("../middleware/requireAdminRole")("owner");
const {rateLimit}=require("../utils/security");
const sandbox=require("../services/dawuroboSandbox");
const {SandboxTest,SandboxReceipt}=require("../models/DeliveryPartnerSandbox");
function secureOwner(req,res,next){
  if(req.admin?.mfa!==true || req.admin?.transport!=="cookie")return res.status(403).json({message:"Sign in to the secure administrator portal using MFA."});
  next();
}
const actions=new Set(["estimate","create","get","track","cancel"]);
const summary=doc=>({
  slot:doc.slot, reference:doc.reference, remoteOrderId:doc.remoteOrderId||null,
  bookingState:doc.bookingState, providerStatus:doc.providerStatus||null, estimate:doc.estimate??null,
  pickupDate:doc.pickupDate||null,deliveryDate:doc.deliveryDate||null,deferred:doc.deferred===true,
  lastAction:doc.lastAction||null,lastError:doc.lastError||null,readAt:doc.readAt||null,
  cancelledAt:doc.cancelledAt||null,updatedAt:doc.updatedAt||null
});
function fail(res,err){
  if(err instanceof sandbox.PartnerError)return res.status(err.status).json({message:err.message,code:err.code});
  console.error("Delivery partner action failed:",err.name||"Error");
  return res.status(503).json({message:"Unable to complete the sandbox action."});
}
function makeRouter({tests=SandboxTest,receipts=SandboxReceipt,api=sandbox.call,env=process.env,auth=adminMiddleware,resolveEnv=async()=>env,recordHealth=async()=>{}}={}){
  const router=express.Router();
  router.use(auth,ownerOnly,secureOwner,rateLimit({windowMs:60000,max:20,key:req=>req.admin.id}));
  router.get("/",async(req,res)=>{
    try{
      const snapshot=await resolveEnv();
      const c=sandbox.configuration(snapshot);
      const docs=c.configured?await tests.find({namespace:c.namespace}).lean():[];
      const receipt=c.configured?await receipts.findOne({namespace:c.namespace,proof:sandbox.proofId(snapshot),expiresAt:{$gt:new Date()}}).sort({receivedAt:-1}).select("event receivedAt").lean():null;
      return res.json({...sandbox.safeConfiguration(snapshot),slots:sandbox.slots.map(slot=>docs.find(d=>d.slot===slot)?summary(docs.find(d=>d.slot===slot)):{slot,bookingState:"not_booked"}),
        webhook:receipt?{event:receipt.event,receivedAt:receipt.receivedAt}:null});
    }catch(err){return fail(res,err);}
  });
  router.post("/health",async(req,res)=>{
    try{if(!req.body||typeof req.body!=="object"||Array.isArray(req.body)||Object.keys(req.body).length!==0)return res.status(400).json({message:"Invalid request."});
      const snapshot=await resolveEnv();
      sandbox.requireConfig(snapshot);
      try{await api("health",undefined,{env:snapshot});}catch(e){await recordHealth(snapshot,false);throw e;}
      await recordHealth(snapshot,true);return res.json({ok:true});}catch(err){return fail(res,err);}
  });
  router.post("/tests/:slot/:action",async(req,res)=>{
    const {slot,action}=req.params;
    if(!sandbox.slots.includes(slot)||!actions.has(action)||!req.body||typeof req.body!=="object"||Array.isArray(req.body)||Object.keys(req.body).length)
      return res.status(400).json({message:"Invalid sandbox action."});
    let lockToken, id, doc;
    try{
      const snapshot=await resolveEnv();
      const c=sandbox.requireConfig(snapshot);
      id=c.namespace+":"+slot;
      const reference="MIEZA-SBX-"+crypto.randomBytes(16).toString("hex");
      // Persist identity before any external side effect. Never regenerate on retry.
      try{await tests.updateOne({_id:id},{$setOnInsert:{namespace:c.namespace,slot,reference,bookingState:"not_booked"}},{upsert:true});}
      catch(err){if(err.code!==11000)throw err;}
      lockToken=crypto.randomUUID();
      const now=new Date();
      doc=await tests.findOneAndUpdate({_id:id,$or:[{lockUntil:{$exists:false}},{lockUntil:null},{lockUntil:{$lte:now}}]},
        {$set:{lockToken,lockUntil:new Date(now.getTime()+30000),lastAction:action,lastActor:req.admin.id}}, {new:true});
      if(!doc)return res.status(409).json({message:"This test is already running. Wait and refresh."});
      const f=sandbox.fixture(slot,doc.reference);
      const set={lastError:null};
      if(action==="estimate"){
        const r=sandbox.safeSummary(action,await api("orders.estimate",f.estimate,{env:snapshot}));
        if(r.amount===null)throw new sandbox.PartnerError("ESTIMATE_NOT_RECOGNIZED",502);
        set.estimate=r.amount;
      } else if(action==="create"){
        if(doc.remoteOrderId||doc.cancelledAt)return res.status(409).json({message:"This slot already has a booking. Use Read, Track or Cancel."});
        // If interrupted before a response, the unknown state is durable.
        await tests.updateOne({_id:id,lockToken},{$set:{bookingState:"unknown"}});
        const r=sandbox.safeSummary(action,await api("orders.create",f.create,{env:snapshot}));
        if(!r.orderId)throw new sandbox.PartnerError("BOOKING_ID_MISSING",502);
        Object.assign(set,{remoteOrderId:r.orderId,bookingState:"booked",providerStatus:"placed",pickupDate:r.pickupDate,deliveryDate:r.deliveryDate,deferred:r.deferred});
      } else {
        if(!sandbox.remoteId(doc.remoteOrderId))return res.status(409).json({message:"Create a confirmed test booking first."});
        if(action==="cancel"&&doc.cancelledAt)return res.status(409).json({message:"Cancellation already requested. Read the booking for its status."});
        if(action==="cancel")await tests.updateOne({_id:id,lockToken},{$set:{cancelledAt:new Date()}});
        const payload={order_id:doc.remoteOrderId,...(action==="cancel"?{reason:"Sandbox cancellation test"}:{})};
        const r=sandbox.safeSummary(action,await api("orders."+action,payload,{env:snapshot}));
        if(r.orderId && r.orderId!==doc.remoteOrderId)throw new sandbox.PartnerError("ORDER_MISMATCH",502);
        if(r.status)set.providerStatus=r.status;
        if(r.pickupDate)set.pickupDate=r.pickupDate;
        if(r.deliveryDate)set.deliveryDate=r.deliveryDate;
        if(action==="get"||action==="track"){
          if(!r.status)throw new sandbox.PartnerError("STATUS_NOT_RECOGNIZED",502);
          set.readAt=new Date();
        }
        if(action==="cancel")set.cancelledAt=new Date(); // do not fabricate final state
      }
      const updated=await tests.findOneAndUpdate({_id:id,lockToken},{$set:set},{new:true});
      if(!updated)throw new sandbox.PartnerError("LOCK_LOST",409);
      return res.json({test:summary(updated)});
    }catch(err){
      if(doc&&lockToken)await tests.updateOne({_id:id,lockToken},{$set:{lastError:err instanceof sandbox.PartnerError?err.code:"INTERNAL_ERROR"}}).catch(()=>{});
      return fail(res,err);
    }finally{
      if(doc&&lockToken)await tests.updateOne({_id:id,lockToken},{$unset:{lockToken:1,lockUntil:1}}).catch(()=>{});
    }
  });
  return router;
}
function makeWebhook({receipts=SandboxReceipt,env=process.env,resolveEnv=async()=>env}={}){
  return async(req,res)=>{
    try{
      const snapshot=await resolveEnv();
      const verified=sandbox.verifyTestWebhook(req.body,req.get("x-webhook-signature"),{env:snapshot});
      if(!verified)return res.sendStatus(204);
      // Hash-only deduplication; no raw payload, customer data or secret is retained.
      try{await receipts.create({_id:verified.receiptId,namespace:verified.namespace,proof:verified.proof,event:verified.event,expiresAt:new Date(Date.now()+7*86400000)});}
      catch(err){if(err.code!==11000)throw err;}
      return res.sendStatus(204);
    }catch(err){return fail(res,err);}
  };
}
module.exports={makeRouter,makeWebhook,secureOwner};
