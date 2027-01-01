"use strict";
const crypto=require("node:crypto");
const Settings=require("../models/Settings");
const Admin=require("../models/Admin");
const {SupportChat,SupportBudget}=require("../models/SupportChat");
const sendSMS=require("../config/sms");
const {normalizePhone}=require("../utils/checkoutPolicy");
const DAY=86400000, MAX_MESSAGES=80, MAX_STARTS=500, MAX_ALERTS=30;
const CONTACT_FIELDS=Array.from({length:5},(_,i)=>"supportPhone"+(i+1));
const FALLBACK="+233551836194";
const PORTAL="https://mieza.onrender.com/admin-support.html";
const smsEnabled=(env=process.env)=>env.MIEZA_SUPPORT_SMS_ALERTS==="true"&&!!env.ARKESEL_API_KEY;
const validToken=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const hash=v=>crypto.createHash("sha256").update(v).digest("hex");
const validId=v=>validToken(v);
function phones(settings){
  return [...new Set(CONTACT_FIELDS.map(k=>settings?.[k]).filter(v=>typeof v==="string"&&v.length<=40).map(normalizePhone).filter(Boolean))];
}
function input(body){
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==2||!Object.hasOwn(body,"text")||!Object.hasOwn(body,"id")||typeof body.text!=="string"||body.text.length>1200||!body.text.trim()||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(body.text)||typeof body.id!=="string"||!/^[a-f0-9]{32}$/.test(body.id))return null;
  return {id:body.id,text:body.text.trim()};
}
const empty=body=>body&&typeof body==="object"&&!Array.isArray(body)&&Object.keys(body).length===0;
const summary=(doc,actor)=>({id:String(doc._id),state:doc.state,count:doc.count,updatedAt:doc.updatedAt,createdAt:doc.createdAt,assignedToMe:String(doc.assignedTo)===actor,revision:doc.revision,alert:doc.alert});
function conversation(doc){
  return {state:doc.state,count:doc.count,messages:doc.messages.map(m=>({id:m.id,sender:m.sender,text:m.text,at:m.at}))};
}
const STATES=["waiting","assigned","awaiting_customer","resolved","closed_no_reply"];
const OPEN=["assigned","awaiting_customer"];
const active=now=>({expiresAt:{$gt:now}});
const store={
  async contacts(){return phones(await Settings.findOne().select(CONTACT_FIELDS.join(" ")).lean());},
  async eligible(req,contactNumbers){
    if(req.admin.role==="owner")return true;
    if(!["support","staff","cofounder"].includes(req.admin.role))return false;
    const a=await Admin.findById(req.admin.id).select("phone isActive role mfaEnabled").lean();
    return !!(a?.isActive&&a.mfaEnabled&&a.role===req.admin.role&&contactNumbers.includes(normalizePhone(a.phone)));
  },
  async reserve(kind,limit,now){
    // Single atomic per-day budget, shared by all instances. Duplicate ID on
    // concurrent first insert or exhausted budget fails closed, never oversends.
    const day=Math.floor(+now/DAY),id=kind+":"+day;
    try{
      const doc=await SupportBudget.findOneAndUpdate({_id:id,count:{$lt:limit}},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((day+2)*DAY)}},{upsert:true,new:true});
      return !!doc;
    }catch(e){if(e.code===11000)return false;throw e;}
  },
  async get(id,now){return SupportChat.findOne({_id:id,...active(now)}).lean();},
  async create(id,m,now){
    return (await SupportChat.create({_id:id,state:"waiting",messages:[m],count:1,expiresAt:new Date(+now+30*DAY)})).toObject();
  },
  async append(id,m,now,actor){
    const filter={_id:id,...active(now),count:{$lt:MAX_MESSAGES},"messages.id":{$ne:m.id}};
    const update={$push:{messages:m},$inc:{count:1,revision:1}};
    const write=(condition,values)=>SupportChat.findOneAndUpdate({...filter,...condition},{...update,...(values?{$set:values}:{})},{new:true,runValidators:true}).lean();
    // A support reply awaits the customer's response; a customer reply reopens
    // that same assignment atomically. Neither terminal state accepts messages.
    if(actor)return write({state:{$in:OPEN},assignedTo:actor},{state:"awaiting_customer"});
    for(let attempt=0;attempt<2;attempt++){
      const reopened=await write({state:"awaiting_customer"},{state:"assigned"});
      if(reopened)return reopened;
      const unchanged=await write({state:{$in:["waiting","assigned"]}});
      if(unchanged)return unchanged;
    }
    return null;
  },
  async list(actor,owner,now,view){
    const scope=owner?{}:{$or:[{state:"waiting"},{assignedTo:actor}]};
    const state=STATES.includes(view)?view:"waiting";
    return SupportChat.find({...scope,...active(now),state:{$in:[state]}}).select("_id state count assignedTo revision alert createdAt updatedAt").sort(state==="waiting"?{createdAt:1,_id:1}:{updatedAt:-1,_id:1}).limit(100).lean();
  },
  async transition(id,action,actor,owner,revision,now){
    const canOwn=owner?{}:{assignedTo:actor};
    let filter,values;
    if(action==="claim"){filter={state:"waiting",assignedTo:null};values={state:"assigned",assignedTo:actor};}
    else if(action==="release"){filter={state:{$in:OPEN},...canOwn};values={state:"waiting",assignedTo:null};}
    else if(action==="resolve"){filter={state:{$in:OPEN},...canOwn};values={state:"resolved"};}
    else if(action==="close_no_reply"){filter={state:"awaiting_customer",...canOwn};values={state:"closed_no_reply"};}
    else return null;
    return SupportChat.findOneAndUpdate({_id:id,...active(now),...filter,revision},{$set:values,$inc:{revision:1},$push:{events:{$each:[{action,actor,at:now}],$slice:-80}}},{new:true,runValidators:true}).lean();
  },
  async alert(id,state){await SupportChat.updateOne({_id:id},{$set:{alert:state}},{timestamps:false});}
};
async function notifyNewChat(id,{db=store,send=sendSMS,now=new Date(),env=process.env}={}){
  // Only a fixed generic notification goes to stored support lines. No user
  // content, URL capabilities, order/payment data, or user-supplied recipient.
  try{
    if(!smsEnabled(env))return await db.alert(id,"disabled");
    const numbers=await db.contacts();
    if(!numbers.length)return await db.alert(id,"no_numbers");
    if(!await db.reserve("alerts",MAX_ALERTS,now))return await db.alert(id,"limited");
    await db.alert(id,"sending");
    const results=await Promise.allSettled(numbers.map(n=>Promise.resolve().then(()=>send(n,"Mieza: New customer support chat. Sign in to respond: "+PORTAL))));
    const accepted=results.filter(r=>r.status==="fulfilled"&&String(r.value?.status).toLowerCase()==="success").length;
    await db.alert(id,accepted===numbers.length?"accepted":accepted?"partial":"unconfirmed");
  }catch(e){try{await db.alert(id,"unconfirmed");}catch{}console.error("Support alert unavailable:",e?.name||"Error");}
}
module.exports={store,phones,input,empty,hash,validToken,validId,summary,conversation,smsEnabled,notifyNewChat,FALLBACK,CONTACT_FIELDS,MAX_MESSAGES,MAX_STARTS,MAX_ALERTS,STATES};
