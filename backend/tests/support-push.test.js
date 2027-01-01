"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const {proof,endpointAllowed,matching}=require("../utils/pushSubscription");
const {createService,PAYLOAD,PATH,COOLDOWN}=require("../services/supportReplyPush");
const Subscription=require("../models/PushSubscription");
const A="a".repeat(64),B="b".repeat(64);
const env={VAPID_SUBJECT:"mailto:fixture@example.invalid",VAPID_PUBLIC_KEY:"fixture",VAPID_PRIVATE_KEY:"fixture"};
function credentials(id){
  const ec=crypto.createECDH("prime256v1");ec.generateKeys();
  return {endpoint:"https://fcm.googleapis.com/fcm/send/"+id,keys:{p256dh:ec.getPublicKey().toString("base64url"),auth:crypto.randomBytes(16).toString("base64url")}};
}
const read=(o,k)=>k.split(".").reduce((v,p)=>v?.[p],o);
function matches(o,q){
  return Object.entries(q).every(([k,v])=>{
    if(k==="$or")return v.some(x=>matches(o,x));
    const a=read(o,k);
    if(v&&typeof v==="object"&&!(v instanceof Date))return Object.entries(v).every(([op,b])=>op==="$ne"?a!==b:op==="$gt"?a>b:op==="$lte"?a<=b:op==="$exists"?(a!==undefined)===b:false);
    return v===null?a==null:a===v;
  });
}
function memory(rows){
  const query=value=>({select(){return this;},maxTimeMS(){return this;},lean:async()=>value&&structuredClone(value)});
  const apply=(o,u)=>{Object.assign(o,u.$set||{});for(const field of Object.keys(u.$unset||{}))delete o[field];};
  return {
    findOne:q=>query(rows.find(o=>matches(o,q))),
    updateOne:async(q,u)=>{const row=rows.find(o=>matches(o,q));if(row){apply(row,u);return {matchedCount:1};}return {matchedCount:0};},
    updateMany:async(q,u)=>{for(const row of rows.filter(o=>matches(o,q)))apply(row,u);},
    findOneAndUpdate(q,u){const row=rows.find(o=>matches(o,q));if(row)apply(row,u);return query(row);},
    deleteOne:async q=>{const i=rows.findIndex(o=>matches(o,q));if(i>=0)rows.splice(i,1);}
  };
}
test("approved HTTPS push endpoints and canonical browser cryptographic keys; reject SSRF and malicious input",()=>{
  const a=credentials("alpha");
  assert.deepEqual(proof(a),a);
  for(const endpoint of ["http://fcm.googleapis.com/fcm/send/x","https://fcm.googleapis.com.evil.test/x","https://abc@fcm.googleapis.com/x","https://fcm.googleapis.com:8443/x","https://127.0.0.1/x","https://fcm.googleapis.com/x#fragment","https://fcm.googleapis.com/","https://fcm.googleapis.com\\@evil.test/x",null,{$ne:""}]){
    assert.equal(endpointAllowed(endpoint),false,JSON.stringify(endpoint));assert.equal(proof({...a,endpoint}),null);
  }
  for(const keys of [null,{auth:{$ne:""},p256dh:a.keys.p256dh},{auth:a.keys.auth,p256dh:"A".repeat(87)},{auth:"a",p256dh:a.keys.p256dh}])assert.equal(proof({...a,keys}),null);
  assert.deepEqual(Object.keys(matching(a)),["endpoint","keys.p256dh","keys.auth"]);
});
test("reply notification links only the proven customer subscription for the active chat; one recipient, cooldown, expiry and revocation",async()=>{
  let time=Date.now(),failure=null;
  const a=credentials("alpha"),b=credentials("beta"),c=credentials("admin");
  const rows=[{_id:"1",...a,customer:true,adminId:null},{_id:"2",...b,customer:true,adminId:null},{_id:"3",...c,customer:true,adminId:"admin"}],sent=[];
  const db=memory(rows),service=createService({db,env,now:()=>new Date(time),getPush:()=>({sendNotification:async(s,p,options)=>{sent.push({s,p:JSON.parse(p),options});if(failure)throw failure;}}),logger:{warn(){}}});
  const doc=id=>({_id:id,state:"waiting",expiresAt:new Date(time+86400000)});
  assert.equal(await service.link(A,doc(B),a),false);
  assert.equal(await service.link(A,doc(A),{...a,keys:b.keys}),false);
  assert.equal(await service.link(A,doc(A),c),false);
  assert.equal(await service.link(A,{...doc(A),state:"resolved"},a),false);
  assert.equal(await service.link(A,{...doc(A),expiresAt:new Date(time-1)},a),false);
  assert.equal(await service.notify(A),"skipped");
  assert.equal(await service.link(A,doc(A),a),true);
  assert.equal(await service.link(B,doc(B),b),true);
  assert.equal(await service.notify(A),"accepted");
  assert.equal(sent.length,1);assert.deepEqual(sent[0].s,a);assert.deepEqual(sent[0].p,PAYLOAD);
  assert.equal(sent[0].options.topic,"mieza-support-reply");assert.equal(sent[0].options.TTL,86400);
  assert(!JSON.stringify(PAYLOAD).includes(A));assert(!JSON.stringify(PAYLOAD).includes(a.endpoint));
  assert.equal(await service.notify(A),"skipped");assert.equal(sent.length,1);
  assert.equal(await service.notify(B),"accepted");assert.deepEqual(sent[1].s,b);
  time+=COOLDOWN+1;
  await service.unlink(A);assert.equal(await service.notify(A),"skipped");
  assert.equal(await service.link(A,doc(A),a),true);
  // Starting a different remembered chat on that browser moves the binding.
  const C="c".repeat(64);
  assert.equal(await service.link(C,doc(C),a),true);assert.equal(await service.notify(A),"skipped");
  assert.equal(await service.notify(C),"accepted");assert.deepEqual(sent.at(-1).s,a);
  time+=COOLDOWN+1;
  failure=Object.assign(Error("expired"),{statusCode:410});
  assert.equal(await service.notify(C),"expired");assert(!rows.some(x=>x._id==="1"));assert(rows.some(x=>x._id==="2"));
  failure=Error("timeout");
  assert.equal(await service.notify(B),"unconfirmed");
  assert.equal(await service.notify(B),"skipped"); // do not retry uncertain sends
  time+=2*86400000;
  assert.equal(await service.notify(B),"skipped");
  const disabled=createService({db,env:{},getPush:()=>{throw Error("must not call provider");}});
  assert.equal(await disabled.notify(B),"disabled");
  assert.equal(await disabled.link(B,doc(B),b),false);
  assert.equal(Subscription.schema.path("supportChatId").options.select,false);
  assert(Subscription.schema.indexes().some(([fields,opts])=>fields.supportChatId===1&&opts.unique));
});
test("existing subscription registration cannot overwrite another browser's keys or link; opt-out validates proof",async t=>{
  const router=require("../routes/webPush"),a=credentials("alpha");
  const oldUpdate=Subscription.updateOne,oldDelete=Subscription.deleteOne,oldReady=Subscription.db.readyState;
  t.after(()=>{Subscription.updateOne=oldUpdate;Subscription.deleteOne=oldDelete;Subscription.db.readyState=oldReady;});
  Subscription.db.readyState=1;
  const find=p=>router.stack.find(l=>l.route?.path===p).route.stack.at(-1).handle;
  const calls=[];
  Subscription.updateOne=async(q,u)=>{calls.push({q,u});return {matchedCount:1};};
  Subscription.deleteOne=async q=>{calls.push({q});};
  async function run(fn,body,extra={}){
    let status=200;await fn({body,...extra},{sendStatus(n){status=n;},status(n){status=n;return this;},json(){}});return status;
  }
  assert.equal(await run(find("/subscribe"),a),204);assert.deepEqual(calls[0].q,{...matching(a),adminId:null});
  assert.equal(calls[0].u.$set.customer,true);
  Subscription.updateOne=async()=>{throw Object.assign(Error("duplicate endpoint"),{code:11000});};
  assert.equal(await run(find("/subscribe"),a),409);
  assert.equal(await run(find("/subscribe"),{...a,endpoint:"https://evil.invalid/"}),400);
  assert.equal(await run(find("/unsubscribe"),{endpoint:a.endpoint,auth:{$ne:""}}),400);
  assert.equal(await run(find("/unsubscribe"),{endpoint:a.endpoint,auth:a.keys.auth}),204);
  assert.deepEqual(calls.at(-1).q,{endpoint:a.endpoint,"keys.auth":a.keys.auth});
});
test("service worker presents only generic support alert and opens fixed same-origin chat deep link",async()=>{
  const listeners={},shown=[],opened=[];
  const context={URL,navigator:{},self:{location:{origin:"https://miezadelivery.com"},addEventListener:(n,f)=>listeners[n]=f,registration:{showNotification:async(t,o)=>shown.push({t,o})},clients:{openWindow:async u=>opened.push(u)}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../service-worker.js"),"utf8"),context);
  const run=async(name,args)=>{let p;listeners[name]({...args,waitUntil(v){p=v;}});await p;};
  await run("push",{data:{json:()=>({...PAYLOAD,title:"not trusted",body:"private test text"})}});
  assert.equal(shown.length,1);assert.equal(shown[0].t,PAYLOAD.title);assert.equal(shown[0].o.body,PAYLOAD.body);assert.equal(shown[0].o.tag,"mieza-support-reply");assert.equal(shown[0].o.data.path,PATH);
  await run("push",{data:{json:()=>({...PAYLOAD,path:"https://evil.invalid"})}});assert.equal(shown.length,1);
  await run("notificationclick",{notification:{data:shown[0].o.data,close(){}}});
  await run("notificationclick",{notification:{data:{path:"https://evil.invalid"},close(){}}});
  assert.deepEqual(opened,["https://miezadelivery.com"+PATH]);
  await run("push",{data:{json:()=>({title:"Sale",body:"Today",path:"/index.html",image:"https://example.invalid/p.png"})}});assert.equal(shown[1].t,"Sale");assert.equal(shown[1].o.tag,undefined);
});

test("admin push registration and revocation require matching account intent, cryptographic proof and current session version",async t=>{
  const router=require("../routes/webPush"),a=credentials("admin-private"),account="a".repeat(24),other="b".repeat(24);
  const oldUpdate=Subscription.updateOne,oldReady=Subscription.db.readyState;
  t.after(()=>{Subscription.updateOne=oldUpdate;Subscription.db.readyState=oldReady;});
  Subscription.db.readyState=1;
  const calls=[];
  Subscription.updateOne=async(q,u)=>{calls.push({q,u});return {matchedCount:1};};
  const find=p=>router.stack.find(l=>l.route?.path===p).route.stack.at(-1).handle;
  const admin={id:account,sessionVersion:3,role:"owner"};
  async function run(path,body){
    let status=200;
    await find(path)({body,admin,adminSubscription:true},{sendStatus(n){status=n;},status(n){status=n;return this;},json(){}});
    return status;
  }
  assert.equal(await run("/admin-subscribe",{...a,accountId:other}),403);
  assert.equal(await run("/admin-subscribe",{...a,accountId:account}),204);
  assert.equal(calls[0].u.$set.adminId,account);assert.equal(calls[0].u.$set.adminSessionVersion,3);assert.equal(calls[0].u.$set.customer,false);
  assert.equal(await run("/admin-unsubscribe",{endpoint:a.endpoint,accountId:account}),400);
  assert.equal(await run("/admin-unsubscribe",{...a,accountId:other}),403);
  assert.equal(await run("/admin-unsubscribe",{...a,accountId:account}),204);
  assert.deepEqual(calls[1].q,{...matching(a),adminId:account,adminSessionVersion:3});
  assert.deepEqual(calls[1].u.$unset,{adminId:1,adminSessionVersion:1});
});
