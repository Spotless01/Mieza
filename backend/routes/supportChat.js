"use strict";
const express=require("express");
const core=require("../services/supportChat");
const replyPush=require("../services/supportReplyPush");
const auth=require("../middleware/adminMiddleware");
const {rateLimit}=require("../utils/security");
const allowedOrigins=new Set(["https://miezadelivery.com","https://www.miezadelivery.com","https://spotless01.github.io"]);
const fail=(res,status,message)=>res.status(status).json({message});
const missing=res=>fail(res,404,"Conversation unavailable or expired.");
const conflict=res=>fail(res,409,"Conversation changed, is closed, or has reached its message limit. Refresh and check.");
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){console.error("Support request failed:",e?.name||"Error");fail(res,503,"Support is temporarily unavailable. Please try again or use a support line.");}};
const noCache=(req,res,next)=>{res.set("Cache-Control","no-store");if(!["GET","HEAD"].includes(req.method)&&!req.is("application/json"))return fail(res,415,"JSON required.");next();};
const credential=req=>{const header=req.get("Authorization");return typeof header==="string"&&header.startsWith("Support ")&&core.validToken(header.slice(8))?core.hash(header.slice(8)):null;};
const sameMessage=(doc,m,sender,actor)=>doc?.messages.some(x=>x.id===m.id&&x.sender===sender&&x.text===m.text&&(!actor||String(doc.assignedTo)===actor));
function publicRouter({db=core.store,now=()=>new Date(),notify=id=>core.notifyNewChat(id),push=replyPush}={}){
  const r=express.Router();
  r.use(noCache,(req,res,next)=>{
    if(req.get("Origin")&&!allowedOrigins.has(req.get("Origin")))return fail(res,403,"Origin not allowed.");
    next();
  },rateLimit({windowMs:60000,max:150}));
  r.get("/contact",wrap(async(req,res)=>{const numbers=await db.contacts();res.json({phones:numbers.length?numbers:[core.FALLBACK]});}));
  r.use("/chat",(req,res,next)=>{req.chatId=credential(req);if(!req.chatId)return fail(res,401,"Conversation credential required.");next();});
  r.get("/chat",wrap(async(req,res)=>{const doc=await db.get(req.chatId,now());if(!doc)return missing(res);res.json(core.conversation(doc));}));
  async function tryLink(id,doc,details){
    if(!details)return false;
    try{return await push.link(id,doc,details);}catch(e){console.warn("Support push link unavailable:",e?.name||"Error");return false;}
  }
  r.post("/chat/push",rateLimit({windowMs:60000,max:10,key:req=>req.chatId}),wrap(async(req,res)=>{
    const doc=await db.get(req.chatId,now());if(!doc)return missing(res);
    res.json({linked:await tryLink(req.chatId,doc,req.body)});
  }));
  r.post("/chat/push/unlink",rateLimit({windowMs:60000,max:10,key:req=>req.chatId}),wrap(async(req,res)=>{
    if(!core.empty(req.body))return fail(res,400,"Invalid unlink request.");
    await push.unlink(req.chatId);res.json({linked:false});
  }));
  r.post("/chat",rateLimit({windowMs:3600000,max:8}),wrap(async(req,res)=>{
    const optional=req.body&&typeof req.body==="object"&&!Array.isArray(req.body)&&Object.hasOwn(req.body,"push");
    const {push:details,...message}=optional?req.body:{push:null};
    const m=core.input(optional?message:req.body);if(!m)return fail(res,400,"Enter a message of 1 to 1200 characters.");
    const time=now(),id=req.chatId;
    const response=async doc=>({...core.conversation(doc),...(optional?{pushLinked:await tryLink(id,doc,details)}:{})});
    const existing=await db.get(id,time);
    if(existing)return res.json(await response(existing));
    if(!await db.reserve("chats",core.MAX_STARTS,time))return fail(res,429,"Chat capacity reached. Please use a support line.");
    let doc;try{doc=await db.create(id,{...m,sender:"customer",at:time},time);}catch(e){
      if(e.code!==11000)throw e;doc=await db.get(id,time);if(!doc)return missing(res);return res.json(await response(doc));
    }
    res.status(201).json(await response(doc));
    // A failed or interrupted SMS never discards a saved chat; not retried.
    Promise.resolve().then(()=>notify(id)).catch(()=>{});
  }));
  r.post("/chat/message",rateLimit({windowMs:60000,max:12,key:req=>req.chatId}),wrap(async(req,res)=>{
    const m=core.input(req.body);if(!m)return fail(res,400,"Enter a message of 1 to 1200 characters.");
    const time=now();
    let doc=await db.append(req.chatId,{...m,sender:"customer",at:time},time);
    if(!doc){doc=await db.get(req.chatId,time);if(!doc)return missing(res);if(!sameMessage(doc,m,"customer"))return conflict(res);}
    res.json(core.conversation(doc));
  }));
  return r;
}
function adminRouter({db=core.store,authenticate=auth,now=()=>new Date(),env=process.env,notifyReply=id=>replyPush.notify(id)}={}){
  const r=express.Router();
  r.use(noCache,authenticate,(req,res,next)=>{
    if(req.admin?.transport!=="cookie"||req.admin?.mfa!==true)return fail(res,403,"Use the secure administrator portal with two-factor authentication.");
    next();
  },rateLimit({windowMs:60000,max:100,key:req=>req.admin.id}));
  r.use(async(req,res,next)=>{try{
    const numbers=await db.contacts();
    if(!await db.eligible(req,numbers))return fail(res,403,"Your account is not enabled for customer support. Contact the owner.");
    req.supportNumbers=numbers;next();
  }catch(e){fail(res,503,"Support access could not be checked.");}});
  const owner=req=>req.admin.role==="owner";
  const canRead=(req,doc)=>owner(req)||String(doc.assignedTo)===req.admin.id;
  const view=(req,doc)=>({...core.summary(doc,req.admin.id),...core.conversation(doc)});
  r.get("/",wrap(async(req,res)=>{
    if(req.query.view!==undefined&&!core.STATES.includes(req.query.view))return fail(res,400,"Invalid view.");
    const rows=await db.list(req.admin.id,owner(req),now(),req.query.view);
    res.json({chats:rows.map(x=>core.summary(x,req.admin.id)),smsEnabled:core.smsEnabled(env),lineCount:req.supportNumbers.length,alertLimit:core.MAX_ALERTS,owner:owner(req)});
  }));
  r.use("/:id",(req,res,next)=>core.validId(req.params.id)?next():missing(res));
  r.get("/:id",wrap(async(req,res)=>{
    const doc=await db.get(req.params.id,now());
    if(!doc||!canRead(req,doc))return missing(res);
    res.json(view(req,doc));
  }));
  for(const action of ["claim","release","resolve","close_no_reply"])r.post("/:id/"+action,wrap(async(req,res)=>{
    if(!req.body||Object.keys(req.body).length!==1||!Number.isSafeInteger(req.body.revision)||req.body.revision<0)return fail(res,400,"Refresh the conversation first.");
    const doc=await db.transition(req.params.id,action,req.admin.id,owner(req),req.body.revision,now());
    if(!doc)return conflict(res);
    res.json(action==="release"?core.summary(doc,req.admin.id):view(req,doc));
  }));
  r.post("/:id/message",wrap(async(req,res)=>{
    const m=core.input(req.body);if(!m)return fail(res,400,"Enter a message of 1 to 1200 characters.");
    const time=now(),actor=req.admin.id;
    let doc=await db.append(req.params.id,{...m,sender:"support",at:time,actor},time,actor);
    const created=!!doc;
    if(!doc){doc=await db.get(req.params.id,time);if(!doc||!canRead(req,doc))return missing(res);if(!sameMessage(doc,m,"support",actor))return conflict(res);}
    res.json(view(req,doc));
    // Only the successful atomic append can trigger an alert. Never retry a
    // notification from a replayed message or let push failure affect the chat.
    if(created)Promise.resolve().then(()=>notifyReply(req.params.id)).catch(()=>{});
  }));
  return r;
}
module.exports={publicRouter,adminRouter};
