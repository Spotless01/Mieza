"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const express=require("express");
const fs=require("node:fs");
const path=require("node:path");
const core=require("../services/deliveryNetwork");
const {makeRouter}=require("../routes/deliveryNetwork");
const {PartnerProfile,RoutingTrial}=require("../models/DeliveryNetwork");
const baseRoute={origin:"Obuasi",destination:"Obuasi",service:"food",feePesewas:1200,etaMin:20,etaMax:45};
const make=(name,opts={})=>({name,mode:"manual",planningEnabled:false,routes:[baseRoute],...opts});
const q={origin:"obuasi",destination:"Obuasi",service:"food",preference:"cost"};
const row=(name,opts={})=>{const {id,...p}=core.createInput(make(name,opts));return {_id:id,...p,planningEnabled:true,revision:1};};
test("strict partner identity, reserved adapters, unknown fields, disabled onboarding and bounded coverage",()=>{
  const valid=core.createInput(make("Hills Courier"));
  assert.equal(valid.id,core.createInput(make("hills  courier")).id);
  assert.equal(valid.planningEnabled,false);
  for(const payload of [
    make("Dawurobo"),make("Mieza Riders"),make("Bad",{mode:"dawurobo_sandbox"}),
    make("Bad",{planningEnabled:true}),make("Bad",{apiKey:"private"}),
    make("Bad",{routes:[{...baseRoute,customerPhone:"123"}]}),
    make("Bad",{routes:[{...baseRoute,feePesewas:-1}]}),
    make("Bad",{routes:[{...baseRoute,etaMin:60,etaMax:20}]}),
    make("Bad",{routes:[{...baseRoute,destination:"Accra"}]}),
    make("Bad",{routes:[baseRoute,{...baseRoute,origin:"obuasi"}]}),
    make("Bad",{routes:Array(31).fill(baseRoute)}),make("https://evil.invalid"),
    {...make("Bad"),$set:{planningEnabled:true}},JSON.parse('{"name":"Bad","mode":"manual","planningEnabled":false,"routes":[],"__proto__":{}}')
  ])assert.throws(()=>core.createInput(payload),{code:"INVALID_INPUT"});
  assert.throws(()=>core.updateInput("dawurobo",{revision:0,mode:"manual",planningEnabled:false,routes:[]}));
  assert.throws(()=>core.updateInput("p-"+"a".repeat(32),{revision:1,mode:"manual",planningEnabled:true,routes:[]}));
});
test("normalised exact routes, estimates in integer pesewas, cost/speed ranking and incomplete coverage excluded",()=>{
  const slow=row("Low Cost",{routes:[{...baseRoute,feePesewas:800,etaMax:60}]}),fast=row("Fast Courier",{routes:[{...baseRoute,feePesewas:1000,etaMax:30}]}),
    unpriced=row("Unknown Fees",{routes:[{...baseRoute,feePesewas:null}]}),disabled={...row("Off Courier"),planningEnabled:false},
    other=row("Other Town",{routes:[{...baseRoute,origin:"Accra",destination:"Accra"}]});
  const profiles=core.profiles([slow,fast,unpriced,disabled,other]);
  assert.equal(profiles.filter(p=>p.builtin).length,2);
  const r=core.rank(profiles,core.query(q));
  assert.equal(r.recommended,slow._id);assert.equal(r.candidates.length,2);assert.equal(r.incomplete[0].partnerId,unpriced._id);
  assert.equal(core.rank(profiles,core.query({...q,preference:"speed"})).recommended,fast._id);
  assert.equal(core.rank(profiles,core.query(q),[slow._id]).recommended,fast._id);
  assert.equal(r.liveDispatch,false);
  assert.throws(()=>core.query({...q,customerAddress:"private"}));
  assert.throws(()=>core.choose(r,disabled._id),{code:"NO_ELIGIBLE_PARTNER"});
  assert.throws(()=>core.query({...q,service:"intercity"}));
});
test("simulation transition requires explicit failure, excludes attempted partners, and cannot revive terminal successes",()=>{
  const a=row("Alpha Courier"),b=row("Bravo Courier");
  const profiles=core.profiles([a,b]),c=core.choose(core.rank(profiles,q),a._id);
  let d={revision:1,state:"pending",route:q,attempts:[core.nextAttempt(c,new Date())]};
  assert.throws(()=>core.transition(d,{revision:1,action:"fallback",selection:"recommended"},profiles,new Date()),{code:"FALLBACK_NOT_ALLOWED"});
  const failed=core.transition(d,{revision:1,action:"failed",selection:null},[],new Date());
  d={...d,...failed,revision:2};
  assert.throws(()=>core.transition(d,{revision:1,action:"fallback",selection:"recommended"},profiles,new Date()),{code:"STALE_REVISION"});
  const next=core.transition(d,{revision:2,action:"fallback",selection:"recommended"},profiles,new Date());
  assert.equal(next.attempts[1].partnerId,b._id);assert.equal(next.attempts[0].outcome,"failed");
  const done=core.transition({...d,...next,revision:3},{revision:3,action:"success",selection:null},[],new Date());
  assert.throws(()=>core.transition({...d,...done,revision:4},{revision:4,action:"fallback",selection:"recommended"},profiles,new Date()),{code:"FALLBACK_NOT_ALLOWED"});
  assert.equal(core.metrics([done]).reduce((sum,v)=>sum+v.attempts,0),2);
});
test("schemas store only planning data in independent collections and keep audit/fingerprint private",async()=>{
  const entry=row("Test Courier"),now=new Date();
  const profile=new PartnerProfile({...entry,audit:[{actor:"fixture",action:"create",revision:1,at:now}]});
  await profile.validate();
  const chosen=core.choose(core.rank(core.profiles([entry]),q),entry._id);
  const trial=new RoutingTrial({_id:"trial-"+"1".repeat(32),route:q,fingerprint:"fixture",state:"pending",revision:1,attempts:[core.nextAttempt(chosen,now)]});
  await trial.validate();
  assert.equal(PartnerProfile.schema.path("audit").options.select,false);assert.equal(RoutingTrial.schema.path("fingerprint").options.select,false);
  assert.notEqual(PartnerProfile.collection.name,RoutingTrial.collection.name);
  assert.equal(RoutingTrial.schema.path("orderId"),undefined);
  assert.ok(!JSON.stringify(core.trialSummary(trial.toObject())).includes("fixture"));
});
function memoryStore(){
  const profiles=new Map(),trials=new Map();
  const copy=v=>v?structuredClone(v):null;
  const create=(map,d)=>{
    if(map.has(d._id))throw Object.assign(new Error("duplicate"),{code:11000});
    const saved={...copy(d),createdAt:new Date(),updatedAt:new Date()};map.set(saved._id,saved);return copy(saved);
  };
  const change=(map,id,revision,set,e)=>{
    const old=map.get(id);if(!old||old.revision!==revision)return null;
    Object.assign(old,copy(set),{revision:revision+1,updatedAt:new Date()});old.audit.push(e);return copy(old);
  };
  return {profiles,trials,listProfiles:async()=>[...profiles.values()].map(copy),profile:async id=>copy(profiles.get(id)),
    createProfile:async d=>create(profiles,d),changeProfile:async(...args)=>change(profiles,...args),
    listTrials:async()=>[...trials.values()].map(copy),trial:async id=>copy(trials.get(id)),createTrial:async d=>create(trials,d),changeTrial:async(...args)=>change(trials,...args)};
}
test("HTTP directory and simulator require owner MFA cookie; reject malformed and live fields, protect revisions, replay safely, audit only authenticated actor",async t=>{
  const app=express(),store=memoryStore();app.use(express.json({limit:"128kb"}));
  app.use("/network",makeRouter({store,auth:(req,res,next)=>{
    if(!req.get("x-fixture-role"))return res.sendStatus(401);
    req.admin={id:"authenticated-owner",role:req.get("x-fixture-role"),mfa:req.get("x-fixture-mfa")==="yes",transport:req.get("x-fixture-transport")};next();
  }}));
  const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());await new Promise(r=>server.on("listening",r));
  const base="http://127.0.0.1:"+server.address().port+"/network",headers={"Content-Type":"application/json","x-fixture-role":"owner","x-fixture-mfa":"yes","x-fixture-transport":"cookie"};
  const call=(p="",method="GET",body=null,h=headers)=>fetch(base+p,{method,headers:h,...(method!=="GET"?{body:JSON.stringify(body)}:{})});
  assert.equal((await call("","GET",null,{})).status,401);
  assert.equal((await call("/providers","POST",make("Unauthorized"),{...headers,"x-fixture-role":"staff"})).status,403);
  assert.equal((await call("","GET",null,{...headers,"x-fixture-mfa":"no"})).status,403);
  assert.equal((await call("","GET",null,{...headers,"x-fixture-transport":"bearer"})).status,403);
  assert.equal((await call("/providers","POST",make("Invalid",{apiUrl:"https://evil.invalid"}))).status,400);
  assert.equal((await call("/providers","POST",make("Invalid",{actor:"fake"}))).status,400);
  assert.equal((await call("/providers","POST",make("Bad MIME"),{...headers,"Content-Type":"text/plain"})).status,415);
  assert.equal(store.profiles.size,0);
  let snapshot=await (await call()).json();
  assert.equal(snapshot.providers.length,2);assert.equal(snapshot.liveDispatch,false);
  const create=async(name,fee)=>{
    const r=await call("/providers","POST",make(name,{routes:[{...baseRoute,feePesewas:fee}]}));
    assert.equal(r.status,201);const p=(await r.json()).provider;
    assert.equal(p.planningEnabled,false);
    const edit={revision:p.revision,mode:p.mode,planningEnabled:true,routes:p.routes};
    const res=await call("/providers/"+p.id,"PUT",edit);
    assert.equal(res.status,200);return {p:(await res.json()).provider,edit};
  };
  const alpha=await create("Alpha Courier",800),beta=await create("Beta Courier",1000);
  assert.equal((await call("/providers/"+alpha.p.id,"PUT",alpha.edit)).status,409);
  assert.equal((await call("/providers","POST",make("alpha courier"))).status,409);
  const r=await (await call("/compare","POST",q)).json();assert.equal(r.recommended,alpha.p.id);
  const input={requestId:crypto.randomUUID(),route:q,selection:"recommended"};
  const [response1,response2]=await Promise.all([call("/trials","POST",input),call("/trials","POST",input)]);
  assert.deepEqual([response1.status,response2.status].sort(),[200,201]);
  const trial=(await response1.json()).trial;assert.equal(store.trials.size,1);assert.equal(trial.attempts[0].partnerId,alpha.p.id);
  assert.equal((await call("/trials","POST",{...input,selection:beta.p.id})).status,409);
  assert.equal((await call("/trials/"+trial.id+"/action","POST",{revision:1,action:"fallback",selection:"recommended"})).status,409);
  assert.equal((await call("/trials/"+trial.id+"/action","POST",{revision:1,action:"failed",selection:null})).status,200);
  const next=await call("/trials/"+trial.id+"/action","POST",{revision:2,action:"fallback",selection:"recommended"});
  assert.equal(next.status,200);assert.equal((await next.json()).trial.attempts[1].partnerId,beta.p.id);
  assert.equal((await call("/trials/"+trial.id+"/action","POST",{revision:3,action:"success",selection:null})).status,200);
  snapshot=await (await call()).json();
  assert.equal(snapshot.trials[0].state,"success");assert.equal(snapshot.metrics.length,2);assert.ok(!JSON.stringify(snapshot).includes("authenticated-owner"));
  assert.equal(store.trials.get(trial.id).audit.every(x=>x.actor==="authenticated-owner"),true);
  assert.ok(!JSON.stringify(snapshot).includes("fingerprint"));
});
test("network routes cannot call external providers, read orders or move money; private portal and public build are isolated",()=>{
  const root=path.resolve(__dirname,"../..");
  const read=f=>fs.readFileSync(path.join(root,f),"utf8");
  const route=read("backend/routes/deliveryNetwork.js");
  assert.doesNotMatch(route,/require\(["']\.\.\/(?:models\/Order|services\/dawuroboSandbox|config\/payment)/);
  assert.doesNotMatch(route,/\bfetch\(|\baxios\.|\bhttps?:\/\//);
  assert.match(read("backend/server.js"),/app.use\("\/api\/admin\/delivery-network", require\("\.\/routes\/deliveryNetwork"\).makeRouter\(\)\);/);
  for(const file of ["admin-delivery-network.html","js/admin-delivery-network.js","css/admin-delivery-network.css"]){
    assert.ok(JSON.parse(read("backend/admin-ui/manifest.json")).includes(file));
    assert.ok(read("seo/build.mjs").includes(file.split("/").at(-1)));
  }
  const {adminPortal}=require("../utils/adminPortal");
  for(const file of ["admin-delivery-partners.html","admin-delivery-network.html","admin-delivery-integration.html"]){
    const headers={};
    adminPortal({headers:{host:"mieza.onrender.com"},method:"GET",path:"/"+file},{set:(k,v)=>typeof k==="string"?headers[k]=v:Object.assign(headers,k),sendFile:f=>assert.equal(f,file)},()=>assert.fail("Protected page was not served"));
    assert.match(headers["Content-Security-Policy"],/script-src 'self'; style-src 'self'; connect-src 'self'/);
    assert.doesNotMatch(headers["Content-Security-Policy"],/unsafe-inline/);
  }
  const js=read("js/admin-delivery-network.js");assert.doesNotMatch(js,/innerHTML|outerHTML|insertAdjacentHTML|eval\(/);
  assert.match(js,/credentials:"same-origin"/);
});
