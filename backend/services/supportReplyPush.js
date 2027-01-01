"use strict";
const Subscription=require("../models/PushSubscription");
const {proof,matching}=require("../utils/pushSubscription");
const DAY=86400000,COOLDOWN=10000;
const PATH="/index.html#support-chat";
const PAYLOAD=Object.freeze({kind:"support_reply",title:"Mieza Customer Support",body:"Our support team has responded to your message. Tap to continue your conversation.",path:PATH});
const ownerFilter={customer:true,adminId:null};
const unset={supportChatId:1,supportExpiresAt:1,supportLastPushAt:1};
const idOK=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const ready=env=>!!(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT);
function createService({db=Subscription,getPush=()=>require("web-push"),env=process.env,now=()=>new Date(),logger=console}={}){
  async function unlink(id){
    if(!idOK(id))return;
    await db.updateMany({supportChatId:id},{$unset:unset},{timestamps:false,maxTimeMS:5000});
  }
  async function link(id,doc,body){
    const s=proof(body),time=now(),expiry=new Date(doc?.expiresAt);
    if(!idOK(id)||String(doc?._id)!==id||!s||!ready(env)||!["waiting","assigned","awaiting_customer"].includes(doc.state)||!Number.isFinite(+expiry)||expiry<=time||+expiry>+time+30*DAY)return false;
    const filter={...matching(s),...ownerFilter};
    // The supplied endpoint is never a destination by itself. Possession of
    // BOTH browser keys and the conversation credential must match an existing
    // opted-in customer subscription. Admin subscriptions are excluded.
    const target=await db.findOne(filter).select("_id").maxTimeMS(2500).lean();
    if(!target)return false;
    // Rotation/replacement: drop other devices for this conversation only
    // after proving ownership of the new subscription. A unique index prevents
    // two simultaneous bindings. A device can remember just one chat.
    await db.updateMany({supportChatId:id,_id:{$ne:target._id}},{$unset:unset},{timestamps:false,maxTimeMS:2500});
    try{
      const updated=await db.updateOne({...filter,_id:target._id},{$set:{supportChatId:id,supportExpiresAt:expiry}},{timestamps:false,maxTimeMS:2500,runValidators:true});
      return updated.matchedCount===1;
    }catch(e){if(e?.code===11000)return false;throw e;}
  }
  async function notify(id){
    if(!idOK(id)||!ready(env))return "disabled";
    try{
      const time=now();
      // Atomic per-device cooldown. Only a newly persisted agent message
      // invokes this service. Rapid replies coalesce instead of spamming.
      const sub=await db.findOneAndUpdate({
        ...ownerFilter,supportChatId:id,supportExpiresAt:{$gt:time},
        $or:[{supportLastPushAt:{$exists:false}},{supportLastPushAt:{$lte:new Date(+time-COOLDOWN)}}]
      },{$set:{supportLastPushAt:time}},{new:true,timestamps:false,maxTimeMS:5000})
        .select("endpoint keys +supportExpiresAt").lean();
      if(!sub)return "skipped";
      const s=proof(sub);
      if(!s)return "skipped";
      const ttl=Math.min(86400,Math.floor((+new Date(sub.supportExpiresAt)-+time)/1000));
      if(ttl<1)return "skipped";
      try{
        await getPush().sendNotification(s,JSON.stringify(PAYLOAD),{
          TTL:ttl,timeout:10000,topic:"mieza-support-reply",
          vapidDetails:{subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY}
        });
        return "accepted"; // provider acceptance, not device delivery proof
      }catch(e){
        if([404,410].includes(e?.statusCode)){
          // Remove only the exact stale subscription; never delete a replacement.
          await db.deleteOne({_id:sub._id,...matching(s)},{maxTimeMS:5000});
          return "expired";
        }
        logger.warn("Support reply push not confirmed:",e?.name||"Error");
        return "unconfirmed"; // no automatic retry; chat remains saved
      }
    }catch(e){logger.warn("Support reply push unavailable:",e?.name||"Error");return "unconfirmed";}
  }
  return {link,unlink,notify};
}
module.exports={...createService(),createService,PAYLOAD,PATH,COOLDOWN};
