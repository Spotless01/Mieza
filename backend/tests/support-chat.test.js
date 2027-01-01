"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),express=require("express"),crypto=require("node:crypto");
const core=require("../services/supportChat"),routes=require("../routes/supportChat"),Admin=require("../models/Admin"),session=require("../utils/adminSession"),middleware=require("../middleware/adminMiddleware");
const {SupportChat,SupportBudget}=require("../models/SupportChat");
const token=()=>crypto.randomBytes(32).toString("hex"),message=text=>({id:crypto.randomBytes(16).toString("hex"),text});
const OWNER="a".repeat(24),AGENT="b".repeat(24),OTHER="c".repeat(24);
const copy=x=>structuredClone(x);
function fixture(){
  const docs=new Map(),alerts=[],reservations=[];
  const get=id=>docs.get(id);
  const db={
    contacts:async()=>["+233551836194","+233501234567"],
    eligible:async(req)=>[OWNER,AGENT,OTHER].includes(req.admin.id),
    reserve:async(kind,max)=>{reservations.push({kind,max});return true;},
    get:async(id,now)=>{const d=get(id);return d&&d.expiresAt>now?copy(d):null;},
    create:async(id,m,now)=>{if(get(id))throw Object.assign(Error("duplicate"),{code:11000});const d={_id:id,state:"waiting",assignedTo:null,revision:0,alert:"pending",count:1,messages:[m],createdAt:now,updatedAt:now,expiresAt:new Date(+now+30*86400000)};docs.set(id,d);return copy(d);},
    append:async(id,m,now,actor)=>{const d=get(id);if(!d||d.expiresAt<=now||d.count>=80||["resolved","closed_no_reply"].includes(d.state)||actor&&(!["assigned","awaiting_customer"].includes(d.state)||d.assignedTo!==actor)||d.messages.some(x=>x.id===m.id))return null;d.messages.push(m);d.count++;d.revision++;if(actor)d.state="awaiting_customer";else if(d.state==="awaiting_customer")d.state="assigned";return copy(d);},
    list:async(actor,owner,now,view)=>[...docs.values()].filter(d=>d.expiresAt>now&&(owner||d.state==="waiting"||d.assignedTo===actor)&&d.state===(view||"waiting")).map(copy),
    transition:async(id,action,actor,owner,revision,now)=>{const d=get(id);if(!d||d.expiresAt<=now||d.revision!==revision)return null;if(action==="claim"){if(d.state!=="waiting"||d.assignedTo)return null;d.state="assigned";d.assignedTo=actor;}else{if(!["assigned","awaiting_customer"].includes(d.state)||!owner&&d.assignedTo!==actor||action==="close_no_reply"&&d.state!=="awaiting_customer")return null;if(action==="release"){d.state="waiting";d.assignedTo=null;}else d.state=action==="close_no_reply"?"closed_no_reply":"resolved";}d.revision++;return copy(d);},
    alert:async(id,s)=>{alerts.push(s);if(get(id))get(id).alert=s;}
  };
  return {db,docs,alerts,reservations};
}
test("strict text and capability validation, configured Ghana lines normalized and deduplicated",()=>{
  assert.deepEqual(core.phones({supportPhone1:"055 183 6194",supportPhone2:"+233551836194",supportPhone3:"00233501234567",supportPhone4:"https://evil.invalid",supportPhone5:{"$gt":""}}),["+233551836194","+233501234567"]);
  for(const bad of [null,[],{text:"",id:"a".repeat(32)},{text:"x".repeat(1201),id:"a".repeat(32)},{text:"test",id:"a".repeat(32),recipient:"0550000000"},{text:"x",id:{"$ne":""}},{text:"\u0000",id:"a".repeat(32)}])assert.equal(core.input(bad),null);
  assert.deepEqual(core.input({text:" hello ",id:"a".repeat(32)}),{text:"hello",id:"a".repeat(32)});
  assert.equal(core.validToken("a".repeat(64)),true);assert.equal(core.validToken("a".repeat(63)),false);assert.notEqual(core.hash("a".repeat(64)),"a".repeat(64));
});
test("SMS is opt-in, fixed recipient and text, capped and provider acceptance not assumed",async()=>{
  const f=fixture(),calls=[],send=async(n,m)=>{calls.push([n,m]);return {status:calls.length===1?"success":"failed"};};
  await core.notifyNewChat("id",{db:f.db,send,env:{}});assert.deepEqual(calls,[]);assert.equal(f.alerts.at(-1),"disabled");
  await core.notifyNewChat("id",{db:f.db,send,env:{MIEZA_SUPPORT_SMS_ALERTS:"true",ARKESEL_API_KEY:"fixture"}});
  assert.equal(calls.length,2);assert.equal(f.alerts.at(-1),"partial");assert.deepEqual(f.reservations,[{kind:"alerts",max:30}]);assert(calls.every(([n,m])=>n.startsWith("+233")&&m==="Mieza: New customer support chat. Sign in to respond: https://mieza.onrender.com/admin-support.html"));
  f.db.reserve=async()=>false;await core.notifyNewChat("id",{db:f.db,send,env:{MIEZA_SUPPORT_SMS_ALERTS:"true",ARKESEL_API_KEY:"fixture"}});assert.equal(f.alerts.at(-1),"limited");assert.equal(calls.length,2);
});
test("atomic store predicates and private schema retention",async t=>{
  const old=SupportChat.findOneAndUpdate;t.after(()=>SupportChat.findOneAndUpdate=old);
  let q,u;SupportChat.findOneAndUpdate=(query,update)=>{q=query;u=update;return{lean:async()=>null};};
  const now=new Date();await core.store.append("f".repeat(64),{...message("x"),sender:"support"},now,AGENT);
  assert.equal(q.assignedTo,AGENT);assert.deepEqual(q.state.$in,["assigned","awaiting_customer"]);assert.equal(u.$set.state,"awaiting_customer");assert.equal(q.count.$lt,80);assert.equal(q.expiresAt.$gt,now);assert(q["messages.id"].$ne);assert.equal(u.$inc.revision,1);
  const actual={state:"assigned"};
  SupportChat.findOneAndUpdate=(query,update)=>{q=query;u=update;return{lean:async()=>actual};};
  assert.equal(await core.store.append("f".repeat(64),{...message("customer reply"),sender:"customer"},now),actual);
  assert.equal(q.state,"awaiting_customer");assert.equal(u.$set.state,"assigned");assert.equal(u.$inc.revision,1);
  SupportChat.findOneAndUpdate=(query,update)=>{q=query;u=update;return{lean:async()=>null};};
  await core.store.transition("f".repeat(64),"close_no_reply",AGENT,false,5,now);
  assert.equal(q.state,"awaiting_customer");assert.equal(q.assignedTo,AGENT);assert.equal(q.revision,5);assert.equal(u.$set.state,"closed_no_reply");
  await core.store.transition("f".repeat(64),"claim",AGENT,false,5,now);assert.equal(q.revision,5);assert.equal(q.state,"waiting");assert.equal(q.assignedTo,null);
  assert(SupportChat.schema.indexes().some(([fields,opts])=>fields.expiresAt===1&&opts.expireAfterSeconds===0));assert(SupportBudget.schema.indexes().some(([fields,opts])=>fields.expiresAt===1&&opts.expireAfterSeconds===0));
  assert.equal(SupportChat.schema.path("messages").schema.path("actor").options.select,false);
});
test("HTTP support queue: private chat capabilities, idempotent send, exclusive claims, MFA, resolution, no other-user data",async t=>{
  const f=fixture(),alerts=[],replies=[],links=[],unlinks=[],app=express();app.use(express.json({limit:"16kb"}));
  app.use("/public",routes.publicRouter({db:f.db,notify:id=>alerts.push(id),push:{link:async(id,doc,details)=>{links.push({id,details});return details.fixture==="proof";},unlink:async id=>unlinks.push(id)}}));
  app.use("/admin",routes.adminRouter({db:f.db,notifyReply:id=>replies.push(id),authenticate:(req,res,next)=>{const who=req.get("x-fixture-agent");if(!who)return res.sendStatus(401);req.admin={id:who,role:who===OWNER?"owner":"support",transport:req.get("x-fixture-transport")||"cookie",mfa:req.get("x-fixture-mfa")!=="false"};next();}}));
  const server=app.listen(0);t.after(()=>server.close());await new Promise(r=>server.once("listening",r));const base="http://127.0.0.1:"+server.address().port;
  const ask=async(path,{token:tok,agent,body,headers={}}={})=>{const r=await fetch(base+path,{method:body?"POST":"GET",headers:{...(tok?{Authorization:"Support "+tok}:{}),...(agent?{"x-fixture-agent":agent}:{}),...(body?{"Content-Type":"application/json"}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json().catch(()=>null),cache:r.headers.get("cache-control")};};
  const a=token(),b=token(),m=message("<img src=x onerror=alert(1)> hello");
  assert.equal((await ask("/public/chat",{body:m})).status,401);
  assert.equal((await ask("/public/chat",{token:a,body:m,headers:{Origin:"https://evil.invalid"}})).status,403);
  let r=await ask("/public/chat",{token:a,body:{...m,push:{fixture:"proof"}}});assert.equal(r.status,201);assert.equal(r.data.pushLinked,true);assert.deepEqual(links,[{id:core.hash(a),details:{fixture:"proof"}}]);assert.equal(r.cache,"no-store");assert.equal(r.data.messages[0].text,m.text);assert(!JSON.stringify(r.data).includes(core.hash(a)));assert.equal(r.data.messages[0].actor,undefined);
  assert.equal((await ask("/public/chat",{token:a,body:m})).status,200);assert.equal(alerts.length,1);
  assert.equal((await ask("/public/chat",{token:b})).status,404);
  assert.equal((await ask("/public/chat/push",{body:{fixture:"proof"}})).status,401);
  assert.equal((await ask("/public/chat/push",{token:b,body:{fixture:"proof"}})).status,404);
  assert.equal((await ask("/public/chat/push",{token:a,body:{fixture:"proof"}})).data.linked,true);
  assert.equal((await ask("/public/chat/push/unlink",{token:a,body:{id:core.hash(b)}})).status,400);
  assert.equal((await ask("/public/chat/push/unlink",{token:a,body:{}})).data.linked,false);assert.deepEqual(unlinks,[core.hash(a)]);
  assert.equal((await ask("/public/chat",{token:core.hash(a)})).status,404);
  assert.equal((await ask("/admin")).status,401);
  assert.equal((await ask("/admin",{agent:AGENT,headers:{"x-fixture-mfa":"false"}})).status,403);
  assert.equal((await ask("/admin",{agent:AGENT,headers:{"x-fixture-transport":"bearer"}})).status,403);
  assert.equal((await ask("/admin",{agent:"unlisted"})).status,403);
  const id=core.hash(a);r=await ask("/admin",{agent:AGENT});
  assert.equal(r.data.chats.length,1);assert(!JSON.stringify(r.data).includes(m.text));assert.equal((await ask("/admin/"+id,{agent:AGENT})).status,404);
  const claimed=await Promise.all([AGENT,OTHER].map(agent=>ask("/admin/"+id+"/claim",{agent,body:{revision:0}})));
  assert.deepEqual(claimed.map(x=>x.status).sort(),[200,409]);const winner=claimed[0].status===200?AGENT:OTHER,loser=winner===AGENT?OTHER:AGENT;
  assert.equal((await ask("/admin/"+id,{agent:loser})).status,404);
  const reply=message("Happy to help");
  assert.equal((await ask("/admin/"+id+"/message",{agent:loser,body:reply})).status,404);
  r=await ask("/admin/"+id+"/message",{agent:winner,body:reply});assert.equal(r.status,200);assert.equal(r.data.state,"awaiting_customer");
  assert.equal((await ask("/admin?view=awaiting_customer",{agent:winner})).data.chats.length,1);
  assert.equal((await ask("/admin?view=awaiting_customer",{agent:loser})).data.chats.length,0);
  assert.equal((await ask("/admin/"+id+"/close_no_reply",{agent:loser,body:{revision:2}})).status,409);
  await ask("/admin/"+id+"/message",{agent:winner,body:reply});
  assert.deepEqual(replies,[id]);
  r=await ask("/public/chat",{token:a});assert.equal(r.data.messages.length,2);assert.equal(r.data.messages[1].text,reply.text);
  const follow=message("Thank you");await ask("/public/chat/message",{token:a,body:follow});await ask("/public/chat/message",{token:a,body:follow});assert.equal(f.docs.get(id).count,3);assert.equal(f.docs.get(id).state,"assigned");
  assert.equal((await ask("/admin/"+id+"/close_no_reply",{agent:winner,body:{revision:2}})).status,409);
  assert.equal((await ask("/admin/"+id+"/close_no_reply",{agent:winner,body:{revision:3}})).status,409);
  assert.equal((await ask("/admin/"+id+"/resolve",{agent:loser,body:{revision:3}})).status,409);
  r=await ask("/admin/"+id+"/resolve",{agent:winner,body:{revision:3}});assert.equal(r.status,200);assert.equal(r.data.state,"resolved");
  assert.equal((await ask("/public/chat/message",{token:a,body:message("More")})).status,409);
  // Separate unanswered chat: terminal and readable only with its own capability.
  const c=token(),cid=core.hash(c);
  assert.equal((await ask("/public/chat",{token:c,body:message("Another concern")})).status,201);
  assert.equal((await ask("/admin/"+cid+"/claim",{agent:winner,body:{revision:0}})).status,200);
  assert.equal((await ask("/admin/"+cid+"/message",{agent:winner,body:message("Please confirm")})).data.state,"awaiting_customer");
  assert.equal((await ask("/admin/"+cid+"/close_no_reply",{agent:winner,body:{revision:2}})).data.state,"closed_no_reply");
  assert.equal((await ask("/public/chat",{token:c})).data.messages.length,2);
  assert.equal((await ask("/admin?view=closed_no_reply",{agent:winner})).data.chats.length,1);
  assert.equal((await ask("/admin?view=resolved",{agent:winner})).data.chats.length,1);
  assert.equal((await ask("/public/chat/message",{token:c,body:message("Late reply")})).status,409);
  assert.equal((await ask("/admin/"+cid+"/message",{agent:winner,body:message("Late agent")})).status,409);
  assert.deepEqual(replies,[id,cid]);
  assert.equal((await ask("/admin/"+cid,{agent:loser})).status,404);
  f.docs.get(id).expiresAt=new Date(0);assert.equal((await ask("/public/chat",{token:a})).status,404);
});
test("support role cannot reach other authenticated admin APIs or use bearer/unenrolled access even if global MFA optional",async t=>{
  const originalFind=Admin.findById,oldTouch=session.touch,oldSecret=process.env.JWT_SECRET,oldMfa=process.env.MIEZA_ADMIN_REQUIRE_MFA,oldOnly=process.env.MIEZA_ADMIN_COOKIE_ONLY;
  t.after(()=>{Admin.findById=originalFind;session.touch=oldTouch;for(const [k,v] of Object.entries({JWT_SECRET:oldSecret,MIEZA_ADMIN_REQUIRE_MFA:oldMfa,MIEZA_ADMIN_COOKIE_ONLY:oldOnly}))v===undefined?delete process.env[k]:process.env[k]=v;});
  process.env.JWT_SECRET="support-fixture-not-production";process.env.MIEZA_ADMIN_REQUIRE_MFA="false";process.env.MIEZA_ADMIN_COOKIE_ONLY="false";
  const a={_id:AGENT,isActive:true,role:"support",mfaEnabled:true,sessionVersion:0};Admin.findById=()=>({select:async()=>a});session.touch=async()=>true;
  const run=async(baseUrl,path,transport="cookie",mfa=true)=>{let code=200,passed=false;const jwt=session.issue(a,{mfa,transport});const req={baseUrl,path,method:"GET",headers:transport==="cookie"?{host:"mieza.onrender.com",authorization:"Bearer cookie-session",cookie:session.cookieName+"="+jwt}: {authorization:"Bearer "+jwt}};
    await middleware(req,{status(n){code=n;return this;},json(){}},()=>{passed=true;});return{code,passed};};
  for(const p of ["/api/admin","/api/orders","/api/admin/delivery-partners","/api/web-push","/api/notifications","/api/payment"])assert.deepEqual(await run(p,"/"),{code:403,passed:false});
  assert.deepEqual(await run("/api/admin/support","/"),{code:200,passed:true});
  assert.deepEqual(await run("/api/admin-auth","/mfa/disable"),{code:403,passed:false});
  assert.deepEqual(await run("/api/admin/support","/","bearer"),{code:403,passed:false});
  a.mfaEnabled=false;assert.deepEqual(await run("/api/admin/support","/","cookie",false),{code:403,passed:false});assert.deepEqual(await run("/api/admin-auth","/mfa/setup","cookie",false),{code:200,passed:true});
});
