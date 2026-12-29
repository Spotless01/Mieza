"use strict";
const express=require("express");
const adminMiddleware=require("../middleware/adminMiddleware");
const ownerOnly=require("../middleware/requireAdminRole")("owner");
const {secureOwner}=require("./deliveryPartners");
const {rateLimit}=require("../utils/security");
const core=require("../services/deliveryNetwork");
const {PartnerProfile,RoutingTrial}=require("../models/DeliveryNetwork");
const projection="_id name mode planningEnabled routes revision updatedAt";
const trialProjection="_id route state revision attempts createdAt updatedAt";
const createStore=(P=PartnerProfile,T=RoutingTrial)=>({
  async listProfiles(){return P.find({}).select(projection).sort({_id:1}).limit(core.MAX_PROVIDERS+1).lean();},
  async profile(id){return P.findById(id).select(projection).lean();},
  async createProfile(d){return (await P.create(d)).toObject();},
  async changeProfile(id,revision,set,event){return P.findOneAndUpdate({_id:id,revision},{$set:set,$inc:{revision:1},$push:{audit:{$each:[event],$slice:-30}}},{new:true,runValidators:true}).select(projection).lean();},
  async listTrials(){return T.find({}).select(trialProjection).sort({createdAt:-1,_id:1}).limit(30).lean();},
  async trial(id){return T.findById(id).select(trialProjection+" +fingerprint").lean();},
  async createTrial(d){return (await T.create(d)).toObject();},
  async changeTrial(id,revision,set,event){return T.findOneAndUpdate({_id:id,revision},{$set:set,$inc:{revision:1},$push:{audit:{$each:[event],$slice:-30}}},{new:true,runValidators:true}).select(trialProjection).lean();}
});
const error=(res,e)=>{
  if(e instanceof core.NetworkError)return res.status(e.status).json({message:e.message,code:e.code});
  if(e?.code===11000)return res.status(409).json({message:"That record already exists. Refresh and try again.",code:"DUPLICATE_RECORD"});
  console.error("Delivery network planning failed:",e?.name||"Error");
  return res.status(503).json({message:"Unable to complete the planning request."});
};
function makeRouter({store=createStore(),auth=adminMiddleware,now=()=>new Date()}={}){
  const router=express.Router();
  router.use(auth,ownerOnly,secureOwner,rateLimit({windowMs:60000,max:35,key:req=>req.admin.id}));
  router.use((req,res,next)=>{
    res.set("Cache-Control","no-store");
    if(!["GET","HEAD"].includes(req.method)&&!req.is("application/json"))return res.status(415).json({message:"JSON required."});
    next();
  });
  const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){error(res,e);}};
  const list=async()=>{
    const rows=await store.listProfiles();
    if(rows.length>core.MAX_PROVIDERS)throw new core.NetworkError("DIRECTORY_LIMIT","Partner directory limit reached.",409);
    return core.profiles(rows);
  };
  const event=(req,revision,action)=>({revision,action,actor:String(req.admin.id),at:now()});
  router.get("/",wrap(async(req,res)=>{
    const providers=await list(),trials=(await store.listTrials()).map(core.trialSummary);
    res.json({providers,trials,metrics:core.metrics(trials),metricScope:"most_recent_30_simulations",liveDispatch:false});
  }));
  router.post("/providers",wrap(async(req,res)=>{
    const input=core.createInput(req.body),profiles=await list();
    if(profiles.length>=core.MAX_PROVIDERS)throw new core.NetworkError("DIRECTORY_LIMIT","Partner directory limit reached.",409);
    const {id,...fields}=input,doc=await store.createProfile({_id:id,...fields,revision:1,audit:[event(req,1,"create")]});
    res.status(201).json({provider:core.profile(doc),liveDispatch:false});
  }));
  router.put("/providers/:id",wrap(async(req,res)=>{
    const id=req.params.id, input=core.updateInput(id,req.body),{revision,...fields}=input;
    const existing=await store.profile(id);
    let updated;
    if(!existing){
      const builtin=core.BUILTINS.find(b=>b.id===id);
      if(!builtin)throw core.notFound();
      if(revision!==0)throw core.conflict();
      updated=await store.createProfile({_id:id,name:builtin.name,...fields,revision:1,audit:[event(req,1,"configure")]});
    }else{
      if(existing.revision!==revision)throw core.conflict();
      updated=await store.changeProfile(id,revision,fields,event(req,revision+1,fields.planningEnabled?"configure_planning":"disable_planning"));
      if(!updated)throw core.conflict();
    }
    res.json({provider:core.profile(updated),liveDispatch:false});
  }));
  router.post("/compare",wrap(async(req,res)=>{
    const q=core.query(req.body);
    res.json(core.rank(await list(),q));
  }));
  router.post("/trials",wrap(async(req,res)=>{
    const v=core.trialCreate(req.body);
    const replay=async()=>{
      const old=await store.trial(v.id);
      if(!old)return false;
      if(old.fingerprint!==v.fingerprint)throw new core.NetworkError("REQUEST_CONFLICT","This request ID was already used for different input.",409);
      res.json({trial:core.trialSummary(old),replayed:true});return true;
    };
    if(await replay())return;
    const selected=core.choose(core.rank(await list(),v.route),v.selection);
    const doc={_id:v.id,fingerprint:v.fingerprint,route:v.route,state:"pending",revision:1,
      attempts:[core.nextAttempt(selected,now())],audit:[event(req,1,"simulate_create")]};
    let saved;
    try{saved=await store.createTrial(doc);}catch(e){if(e?.code===11000&&await replay())return;throw e;}
    res.status(201).json({trial:core.trialSummary(saved),replayed:false});
  }));
  router.post("/trials/:id/action",wrap(async(req,res)=>{
    if(!core.trialId(req.params.id))throw core.invalid();
    const a=core.trialAction(req.body),d=await store.trial(req.params.id);
    if(!d)throw core.notFound();
    const update=core.transition(d,a,a.action==="fallback"?await list():[],now());
    const saved=await store.changeTrial(req.params.id,a.revision,update,event(req,a.revision+1,"simulate_"+a.action));
    if(!saved)throw core.conflict();
    res.json({trial:core.trialSummary(saved)});
  }));
  return router;
}
module.exports={makeRouter,createStore};
