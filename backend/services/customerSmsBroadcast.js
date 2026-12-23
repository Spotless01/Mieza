const crypto=require("node:crypto");
const axios=require("axios");
const Consent=require("../models/SmsConsent");
const Campaign=require("../models/SmsCampaign");
const m=require("../utils/smsMarketing");
const LEASE_MS=120000;
let running=false;

// Do not log personal SMS content, numbers, or provider response bodies.
async function submitSms(phone,message) {
  try {
    const r=await axios.post("https://sms.arkesel.com/api/v2/sms/send",
      {sender:"MIEZA",message,recipients:[phone]},
      {headers:{"api-key":process.env.ARKESEL_API_KEY,"Content-Type":"application/json"},timeout:15000});
    if(String(r.data?.status).toLowerCase()==="success") {
      const data=Array.isArray(r.data.data)?r.data.data[0]:r.data.data;
      return {status:"accepted",providerId:String(data?.id||"").slice(0,100)};
    }
    // Unrecognized responses may have been charged; never automatically resend.
    return {status:["error","failed","failure"].includes(String(r.data?.status).toLowerCase())?"failed":"unknown",reason:"Provider did not confirm acceptance"};
  } catch(e) {
    return {status:e.response?.status>=400&&e.response?.status<500&&e.response?.status!==408&&e.response?.status!==429?"failed":"unknown",reason:"Provider request not confirmed"};
  }
}
async function tick() {
  if(running||!m.enabled()||!m.sendWindow())return;
  running=true;
  try {
    const leaseId=crypto.randomUUID(), now=new Date();
    const c=await Campaign.findOneAndUpdate({state:{$in:["queued","sending"]},$or:[{leaseUntil:{$exists:false}},{leaseUntil:{$lte:now}}]},
      {$set:{state:"sending",leaseId,leaseUntil:new Date(+now+LEASE_MS)}},{sort:{queuedAt:1},new:true});
    if(!c)return;
    const owner={_id:c._id,leaseId,state:"sending"};
    // Abandoned in-flight requests may have reached Arkesel. Mark unknown, never resend.
    await Campaign.updateOne(owner,{$set:{"recipients.$[r].status":"unknown","recipients.$[r].reason":"Interrupted during provider submission"}},{arrayFilters:[{"r.status":"sending"}]});
    for(let i=0,processed=0;i<c.recipients.length&&processed<10;i++){
      if(!m.enabled()||!m.sendWindow())break;
      const recipient=c.recipients[i];
      if(recipient.status!=="pending")continue;
      processed++;
      const current=Date.now(), prefix="recipients."+i+".";
      const claim=await Campaign.updateOne({...owner,leaseUntil:{$gt:new Date(current)},[prefix+"status"]:"pending"},
        {$set:{[prefix+"status"]:"sending",leaseUntil:new Date(current+LEASE_MS)}});
      if(!claim.modifiedCount)return;
      let result;
      if(current-+c.queuedAt>2*m.DAY)result={status:"skipped",reason:"Campaign expired before sending"};
      else {
        // Reserve the once-per-24-hour promotional attempt immediately before dispatch.
        // Revalidate consent and reject a changed/withdrawn consent, even after preview.
        const consent=await Consent.findOneAndUpdate({_id:recipient.consentId,subscribed:true,consentVersion:m.CONSENT_VERSION,
          consentedAt:recipient.consentedAt,verifiedAt:{$ne:null},
          $or:[{lastAttemptAt:{$exists:false}},{lastAttemptAt:{$lte:new Date(current-m.DAY)}}]},
          {$set:{lastAttemptAt:new Date(current)}},{new:true}).select("+optOutToken");
        if(!consent?.optOutToken)result={status:"skipped",reason:"Consent changed or daily contact limit reached"};
        else {
          // The consent may be withdrawn between reservation and dispatch.
          const stillEligible=await Consent.exists({_id:consent._id,subscribed:true,consentVersion:m.CONSENT_VERSION,consentedAt:recipient.consentedAt});
          const stillOwned=await Campaign.exists({...owner,leaseUntil:{$gt:new Date()}});
          if(!stillOwned)return;
          result=stillEligible&&m.enabled()&&m.sendWindow() ? await submitSms(consent.phone,m.messageFor(c.template,recipient.firstName,consent.optOutToken)) :
            {status:"skipped",reason:"Consent withdrawn or sending paused"};
        }
      }
      const update={[prefix+"status"]:result.status,leaseUntil:new Date(Date.now()+LEASE_MS)};
      if(result.reason)update[prefix+"reason"]=result.reason;
      if(result.providerId)update[prefix+"providerId"]=result.providerId;
      if(!(await Campaign.updateOne({...owner,[prefix+"status"]:"sending"},{$set:update})).modifiedCount)return;
    }
    const remaining=await Campaign.exists({...owner,recipients:{$elemMatch:{status:{$in:["pending","sending"]}}}});
    if(remaining)await Campaign.updateOne(owner,{$set:{state:"queued"},$unset:{leaseUntil:1,leaseId:1}});
    else await Campaign.updateOne(owner,{$set:{state:"finished",finishedAt:new Date()},$unset:{leaseUntil:1,leaseId:1}});
  }catch(e){console.error("Customer broadcast worker:",e.name);}
  finally{running=false;}
}
module.exports={tick,submitSms};
