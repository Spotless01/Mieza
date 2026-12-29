"use strict";
const express=require("express");
const bcrypt=require("bcryptjs");
const crypto=require("node:crypto");
const Admin=require("../models/Admin");
const authDefault=require("../middleware/adminMiddleware");
const ownerOnly=require("../middleware/requireAdminRole")("owner");
const {secureOwner}=require("./deliveryPartners");
const {rateLimit}=require("../utils/security");
const mfa=require("../utils/adminMfa");
const integration=require("../services/deliveryIntegration");
const sandbox=require("../services/dawuroboSandbox");
const network=require("../services/deliveryNetwork");
const {PartnerProfile}=require("../models/DeliveryNetwork");
const {SandboxTest,SandboxReceipt}=require("../models/DeliveryPartnerSandbox");
async function verifyStep(req,values,{admins=Admin,compare=bcrypt.compare,consume=mfa.consumeFactor}={}){
  const a=await admins.findById(req.admin.id).select("+password +mfaSecret +mfaLastStep");
  if(!a||a.role!=="owner"||!a.isActive||!a.mfaEnabled||a.mustChangePassword||
    Number(a.sessionVersion||0)!==req.admin.sessionVersion||!await compare(values.password,a.password))return false;
  // Recovery codes are intentionally not accepted for credential changes.
  return /^\d{6}$/.test(values.code)&&await consume(admins,a,values.code);
}
const projectProfiles=async()=>network.profiles(await PartnerProfile.find({}).select("_id name mode planningEnabled routes revision updatedAt").limit(network.MAX_PROVIDERS+1).lean());
async function evidence(env,store,tests=SandboxTest,receipts=SandboxReceipt){
  const c=sandbox.configuration(env),proof=integration.proofId(env);
  if(!proof)return {health:null,webhook:null,confirmed:0,read:0,cancelConfirmed:0,unconfirmed:0,total:3};
  const [h,r,rows]=await Promise.all([
    store.health(proof),
    receipts.findOne({proof,expiresAt:{$gt:new Date()}}).sort({receivedAt:-1}).select("event receivedAt").lean(),
    tests.find({namespace:c.namespace}).select("slot bookingState providerStatus readAt cancelledAt").lean()
  ]);
  return {health:h?{ok:h.ok===true,checkedAt:h.checkedAt}:null,webhook:r?{event:r.event,receivedAt:r.receivedAt}:null,
    confirmed:rows.filter(x=>x.bookingState==="booked").length,read:rows.filter(x=>x.readAt).length,
    cancelConfirmed:rows.filter(x=>x.providerStatus==="cancelled"&&x.cancelledAt).length,unconfirmed:rows.filter(x=>x.bookingState==="unknown").length,total:3};
}
const error=(res,e)=>{
  if(e instanceof integration.IntegrationError)return res.status(e.status).json({message:e.message});
  if(e?.code===11000)return res.status(409).json({message:"Configuration changed. Refresh and try again."});
  // Do not log validation details, request bodies, ciphertext, passwords, provider errors or credentials.
  console.error("Logistics integration request failed:",e?.name||"Error");
  return res.status(503).json({message:"Unable to complete the integration request. Refresh the status before retrying."});
};
function makeRouter({env=process.env,store=integration.makeStore(),profiles=projectProfiles,readEvidence=evidence,
  auth=authDefault,step=verifyStep,now=()=>new Date()}={}){
  const router=express.Router();
  router.use(auth,ownerOnly,secureOwner,rateLimit({windowMs:60000,max:35,key:req=>req.admin.id}));
  router.use((req,res,next)=>{res.set("Cache-Control","no-store");if(req.method!=="GET"&&!req.is("application/json"))return res.status(415).json({message:"JSON required."});next();});
  const sensitive=rateLimit({windowMs:15*60000,max:8,key:req=>req.admin.id,now:()=>now().getTime()});
  const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){error(res,e);}};
  const event=(req,rev,action)=>({actor:String(req.admin.id),revision:rev,action,at:now()});
  const verify=async(req,v)=>{if(!await step(req,v))throw new integration.IntegrationError(401,"Current password or fresh authenticator code was not accepted.");};
  function vaultOnly(requireKey=true){
    if(!integration.vaultMode(env))throw new integration.IntegrationError(409,"Dashboard vault is not enabled on the backend.");
    if(requireKey&&!integration.keyReady(env))throw integration.unavailable();
  }
  router.get("/",wrap(async(req,res)=>{
    const doc=integration.vaultMode(env)?await store.vault():null;
    const resolved=integration.resolveRecord(env,doc);
    const [partners,checks,proof]=await Promise.all([profiles(),store.listChecks(),readEvidence(resolved,store)]);
    res.json({vault:integration.safeVault(doc,env,resolved,now().getTime()),evidence:proof,
      partners:partners.filter(p=>p.mode!=="internal").map(p=>({id:p.id,name:p.name,mode:p.mode,routeCount:p.routes.length,planningEnabled:p.planningEnabled,
        review:integration.checklistSummary(checks.find(c=>String(c._id)===p.id))})),liveDispatch:false});
  }));
  router.post("/dawurobo/credentials",sensitive,wrap(async(req,res)=>{
    vaultOnly();
    const v=integration.createCredentialsInput(req.body),doc=await store.vault();
    if((doc?.revision||0)!==v.revision)throw integration.conflict();
    if(doc&&(doc.enabled||!v.reconciled||(doc.pausedAt&&now().getTime()-new Date(doc.pausedAt).getTime()<integration.PAUSE_MS)))throw new integration.IntegrationError(409,"Pause sandbox, wait one minute and reconcile or revoke the old credentials before replacement.");
    await verify(req,v);
    const generation=crypto.randomUUID(),set={generation,sealed:integration.seal(v.credentials,generation,env),enabled:false,pausedAt:null};
    const audit=event(req,v.revision+1,doc?"replace_staging_credentials":"save_staging_credentials");
    const saved=doc?await store.changeVault(v.revision,set,audit):await store.createVault({...set,revision:1,audit:[audit]});
    if(!saved)throw integration.conflict();
    res.json({vault:integration.safeVault(saved,env,integration.resolveRecord(env,saved),now().getTime()),liveDispatch:false});
  }));
  router.post("/dawurobo/enable",sensitive,wrap(async(req,res)=>{
    vaultOnly();
    integration.exact(req.body,["revision","password","code"]);
    const rev=integration.revision(req.body.revision),v=integration.stepInput(req.body),doc=await store.vault();
    if(!doc||doc.revision!==rev)throw integration.conflict();
    if(doc.enabled)throw new integration.IntegrationError(409,"Sandbox is already enabled.");
    if(env.MIEZA_DAWUROBO_SANDBOX!=="true")throw new integration.IntegrationError(409,"Backend sandbox safety gate is off.");
    integration.open(doc.sealed,doc.generation,env);
    await verify(req,v);
    const saved=await store.changeVault(rev,{enabled:true,pausedAt:null},event(req,rev+1,"enable_staging_only"));
    if(!saved)throw integration.conflict();
    res.json({vault:integration.safeVault(saved,env,integration.resolveRecord(env,saved),now().getTime()),liveDispatch:false});
  }));
  // An authenticated owner can immediately pause new actions, even if the vault key is temporarily unavailable.
  router.post("/dawurobo/pause",wrap(async(req,res)=>{
    vaultOnly(false);
    integration.exact(req.body,["revision"]);
    const rev=integration.revision(req.body.revision),doc=await store.vault();
    if(!doc||doc.revision!==rev)throw integration.conflict();
    if(!doc.enabled)return res.json({vault:integration.safeVault(doc,env,integration.resolveRecord(env,doc),now().getTime()),liveDispatch:false});
    const saved=await store.changeVault(rev,{enabled:false,pausedAt:now()},event(req,rev+1,"pause_staging"));
    if(!saved)throw integration.conflict();
    res.json({vault:integration.safeVault(saved,env,integration.resolveRecord(env,saved),now().getTime()),liveDispatch:false});
  }));
  router.put("/partners/:id/checklist",wrap(async(req,res)=>{
    const id=req.params.id;
    if(!network.providerId(id)||id==="mieza-riders")throw new integration.IntegrationError(400,"Invalid external partner.");
    const v=integration.checklistInput(req.body);
    if(!(await profiles()).some(p=>p.id===id&&p.mode!=="internal"))throw new integration.IntegrationError(404,"Partner not found.");
    const row=await store.check(id);
    if((row?.revision||0)!==v.revision)throw integration.conflict();
    const audit=event(req,v.revision+1,"update_manual_review");
    const saved=row?await store.changeCheck(id,v.revision,v.checks,audit):await store.createCheck(id,{...v.checks,revision:1,audit:[audit]});
    if(!saved)throw integration.conflict();
    res.json({review:integration.checklistSummary(saved),liveDispatch:false});
  }));
  return router;
}
function adapters({env=process.env,store=integration.makeStore()}={}){
  return {
    resolveEnv:()=>integration.resolve(env,store),
    recordHealth:async(snapshot,ok)=>{const id=integration.proofId(snapshot);if(id)await store.recordHealth(id,ok,new Date());}
  };
}
module.exports={makeRouter,verifyStep,evidence,adapters};
