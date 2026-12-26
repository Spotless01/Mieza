const test=require("node:test");
const assert=require("node:assert/strict");
const mongoose=require("mongoose");
const m=require("../utils/smsMarketing");
const {normalizePhone,digest}=require("../utils/checkoutPolicy");
const Consent=require("../models/SmsConsent");
const Campaign=require("../models/SmsCampaign");
const Order=require("../models/Order");
const Verification=require("../models/CheckoutVerification");
const {changeVerifiedPreference,optOut}=require("../services/smsConsent");
const route=require("../routes/smsBroadcast");
const worker=require("../services/customerSmsBroadcast");
const axios=require("axios");
function handler(method,path){return route.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route.stack.at(-1).handle;}
async function run(fn,req){const out={code:200};await fn(req,{status(n){out.code=n;return this},json(d){out.data=d;return this},set(){return this}});return out;}
function stub(t,obj,key,value){const before=obj[key];obj[key]=value;t.after(()=>{obj[key]=before;});}
const now=Date.now(), stamp=new Date(now-1000);
const phone="+233241234567",token="a".repeat(64),optToken="a".repeat(22);
const consent={_id:new mongoose.Types.ObjectId(),phone,subscribed:true,consentVersion:m.CONSENT_VERSION,consentedAt:stamp,verifiedAt:stamp,optOutToken:optToken};
test("deduplicate completed order contacts and use latest address, frequency and recency",()=>{
 const rows=[{customerPhone:"024 123-4567",customerName:"Sam One",customerAddress:"Obuasi",createdAt:new Date(now-2000)},
 {customerPhone:phone,customerName:"Sam Two",customerAddress:"KNUST campus",deliveredAt:stamp},
 {customerPhone:"invalid",customerName:"X",createdAt:stamp}];
 const c=m.aggregateOrders(rows,normalizePhone);
 assert.equal(c.length,1);assert.equal(c[0].orders,2);assert.equal(c[0].address,"KNUST campus");
 assert.equal(m.matches(c[0],{location:"knust",minOrders:2,lastOrderWithinDays:1},now),true);
 assert.equal(m.matches(c[0],{location:"Obuasi",minOrders:1,lastOrderWithinDays:0},now),false);
});
test("consent is explicit and current, no default or stale opt-in, cooldown prevents duplicate promotions",()=>{
 assert.equal(m.eligible(null),false);assert.equal(m.eligible({...consent,subscribed:false}),false);
 assert.equal(m.eligible({...consent,consentVersion:"old"}),false);
 assert.equal(m.eligible({...consent,lastAttemptAt:new Date(now-500)},now),false);
 assert.equal(m.eligible(consent,now),true);
});
test("SMS includes sender, personalized first name, opt-out URL and estimates GSM/UCS2 segments",()=>{
 const message=m.messageFor("Hi {{firstName}}, shop again!", "Ama Doe",optToken);
 assert.ok(message.startsWith("MIEZA: Hi Ama,"));
 assert.ok(message.endsWith("/sms-preferences.html#"+optToken));
 assert.equal(m.segments("a".repeat(160)),1);assert.equal(m.segments("a".repeat(161)),2);
 assert.equal(m.segments("^".repeat(81)),2);assert.equal(m.segments("é".repeat(160)),1);
 assert.equal(m.segments("🙂".repeat(35)),1);assert.equal(m.segments("🙂".repeat(36)),2);
 assert.equal(m.configuredRate(""),null);assert.equal(m.configuredRate("0.025"),0.025);
 assert.throws(()=>m.validateDraft({message:"hi",filters:{minOrders:0}}));
 assert.equal(m.sendWindow(new Date("2026-12-23T08:00:00Z")),true);
 assert.equal(m.sendWindow(new Date("2026-12-27T12:00:00Z")),false);
});
test("verified subscription records explicit consent, repeated opt-out wins over stale requests",async t=>{
 let stored=null;
 stub(t,Consent,"init",async()=>{});
 stub(t,Verification,"findOne",q=>{assert.equal(q.phone,phone);assert.equal(q.tokenHash,digest(token));return {select:()=>({lean:async()=>({verifiedUntil:new Date(now+29*60000)})})};});
 stub(t,Consent,"findOneAndUpdate",async(q,u)=>{
   assert.equal(q.phone,phone);
   if(stored && !(stored.lastActionAt<q.$or[0].lastActionAt.$lt)){const e=new Error("duplicate");e.code=11000;throw e;}
   stored={...stored,...u.$setOnInsert,...u.$set};return stored;
 });
 stub(t,Consent,"findOne",async()=>stored);
 stub(t,Consent,"updateOne",async(q,u)=>{assert.equal(q.optOutToken,stored.optOutToken);Object.assign(stored,u.$set);return{matchedCount:1};});
 assert.equal((await changeVerifiedPreference({phone,subscribe:true})).code,403);
 assert.equal((await changeVerifiedPreference({phone,verificationToken:token,subscribe:true,consentVersion:"old"})).code,400);
 const request={phone,verificationToken:token,subscribe:true,consentVersion:m.CONSENT_VERSION,source:"checkout"};
 assert.equal((await changeVerifiedPreference(request)).code,200);
 assert.equal(stored.subscribed,true);assert.equal(stored.consentSource,"checkout");
 assert.ok(/^[A-Za-z0-9_-]{22}$/.test(stored.optOutToken));
 assert.equal(await optOut(stored.optOutToken),true);assert.equal(stored.subscribed,false);
 assert.equal((await changeVerifiedPreference(request)).code,409);assert.equal(stored.subscribed,false);
});
test("preview includes only consented past customers, masks recipients, and stores a sendable snapshot",async t=>{
 let stored;
 stub(t,Order,"find",q=>{assert.deepEqual(q,{status:"delivered"});return{select:()=>({lean:async()=>[
  {customerPhone:phone,customerName:"Ama Test",customerAddress:"Obuasi",deliveredAt:stamp},
  {customerPhone:"0241234567",customerName:"Ama Test",customerAddress:"Obuasi",deliveredAt:stamp},
  {customerPhone:"+233501234567",customerName:"Other",customerAddress:"Obuasi",deliveredAt:stamp}
 ]})};});
 stub(t,Consent,"find",()=>({select:()=>({lean:async()=>[consent]})}));
 stub(t,Campaign,"create",async d=>{stored=d;return{...d,_id:new mongoose.Types.ObjectId(),state:"draft",createdAt:stamp};});
 const r=await run(handler("post","/preview"),{admin:{id:"owner"},body:{message:"Hello {{firstName}}",filters:{}}});
 assert.equal(r.code,200);assert.deepEqual(r.data.audience,{matched:2,eligible:1,noConsent:1,recentlyContacted:0});
 assert.equal(stored.recipients.length,1);
 assert.ok(!JSON.stringify(r.data).includes(phone));assert.ok(!JSON.stringify(r.data).includes(optToken));
 assert.ok(!JSON.stringify(r.data).includes("Ama"));
});
test("campaign queue is owner-protected, confirmation required, repeated confirm does not create duplicate",async t=>{
 const guard=route.stack.filter(x=>!x.route)[1].handle;
 let next=false;const denied={status(n){this.code=n;return this},json(){return this}};
 guard({admin:{role:"staff"}},denied,()=>{next=true;});assert.equal(denied.code,403);assert.equal(next,false);
 const id=new mongoose.Types.ObjectId().toString(),existing={_id:id,state:"queued",recipients:[],units:0,template:"test"};
 stub(t,process.env,"CUSTOMER_SMS_BROADCAST_ENABLED","true");stub(t,process.env,"ARKESEL_API_KEY","unit-test");
 let called=0;
 stub(t,Campaign,"findOneAndUpdate",async(q,u)=>{assert.equal(q.createdBy,"owner");assert.equal(q.state,"draft");assert.equal(u.$set.state,"queued");return ++called===1?existing:null;});
 stub(t,Campaign,"findOne",async()=>existing);
 const req={params:{id},admin:{id:"owner"},body:{confirm:true}};
 assert.equal((await run(handler("post","/:id/send"),{...req,body:{}})).code,400);
 assert.equal((await run(handler("post","/:id/send"),req)).code,202);
 assert.equal((await run(handler("post","/:id/send"),req)).code,200);
});
test("worker rechecks consent and does not submit an opted-out recipient; abandoned attempts marked unknown",async t=>{
 stub(t,m,"enabled",()=>true);stub(t,m,"sendWindow",()=>true);
 const campaign={_id:"campaign",queuedAt:new Date(),template:"hello",recipients:[
   {consentId:"stale",consentedAt:stamp,status:"sending"},{consentId:"withdrawn",consentedAt:stamp,status:"pending"}]};
 stub(t,Campaign,"findOneAndUpdate",async()=>campaign);
 const updates=[];
 stub(t,Campaign,"updateOne",async(q,u)=>{updates.push(u);return{modifiedCount:1};});
 stub(t,Campaign,"exists",async()=>null);
 stub(t,Consent,"findOneAndUpdate",q=>{assert.equal(q.subscribed,true);assert.equal(q.consentVersion,m.CONSENT_VERSION);return{select:async()=>null};});
 stub(t,axios,"post",async()=>{throw Error("must not send");});
 await worker.tick();
 assert.ok(updates.some(u=>u.$set["recipients.$[r].status"]==="unknown"));
 assert.ok(updates.some(u=>u.$set["recipients.1.status"]==="skipped"));
 assert.ok(updates.some(u=>u.$set.state==="finished"));
});
test("Arkesel success is acceptance only; timeout is unknown and no retry",async t=>{
 let calls=0;
 stub(t,axios,"post",async(url,body)=>{calls++;assert.equal(body.sender,"MIEZA");assert.deepEqual(body.recipients,[phone]);return{data:{status:"success",data:[{id:"provider-msg"}]}};});
 assert.deepEqual(await worker.submitSms(phone,"message"),{status:"accepted",providerId:"provider-msg"});
 axios.post=async()=>{calls++;throw Error("timeout");};
 assert.equal((await worker.submitSms(phone,"message")).status,"unknown");assert.equal(calls,2);
});

test("read-only audience summary automatically recognises already subscribed past customers, separates opt-outs, and sends nothing",async t=>{
 const p2="+233501234567", p3="+233541234567", p4="+233551234567";
 stub(t,Order,"find",q=>{
   assert.deepEqual(q,{status:"delivered"});
   return {select:()=>({lean:async()=>[phone,"0241234567",p2,p3,p4].map(customerPhone=>({customerPhone,deliveredAt:stamp}))})};
 });
 stub(t,Consent,"find",q=>{
   assert.equal(q.phone.$in.length,4);
   return {select:()=>({lean:async()=>[
     consent,{...consent,phone:p2,subscribed:false},{...consent,phone:p3,lastAttemptAt:stamp}
   ]})};
 });
 stub(t,Campaign,"create",()=>{throw Error("must not create a campaign");});
 stub(t,axios,"post",()=>{throw Error("must not contact provider");});
 const r=await run(handler("get","/audience"),{admin:{id:"owner"}});
 assert.equal(r.code,200);
 assert.deepEqual(r.data,{total:4,subscribed:2,notSubscribed:1,optedOut:1,eligible:1,recentlyContacted:1});
 assert.ok(!JSON.stringify(r.data).includes(phone));
 assert.ok(!JSON.stringify(r.data).includes(optToken));
});
