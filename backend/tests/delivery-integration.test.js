"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),express=require("express");
const core=require("../services/deliveryIntegration"),sandbox=require("../services/dawuroboSandbox");
const {makeRouter,verifyStep,adapters,evidence}=require("../routes/deliveryIntegration");
const {Vault,Checklist,Health}=require("../models/DeliveryIntegration");
const {makeRouter:partnerRouter,makeWebhook}=require("../routes/deliveryPartners");
const sample={apiKey:"pk_staging_fixture_only_123",signingSecret:"sk_fixture_secret_456",webhookSecret:"fixture-webhook-secret-only-789"};
const env={MIEZA_LOGISTICS_VAULT_ENABLED:"true",MIEZA_LOGISTICS_VAULT_KEY:crypto.randomBytes(32).toString("hex"),MIEZA_DAWUROBO_SANDBOX:"true",
  DAWUROBO_STAGING_API_KEY:"pk_staging_legacy_fixture",DAWUROBO_STAGING_SIGNING_SECRET:"sk_legacy_fixture",DAWUROBO_STAGING_WEBHOOK_SECRET:"legacy-fixture-webhook-secret"};
const generation=crypto.randomUUID(),proof={password:"fixture-password",code:"123456"};
test("vault encryption authenticates provider and generation, rejects tampering, weak or reused key and invalid credentials",()=>{
  const c=core.seal(sample,generation,env);
  assert.notEqual(c,core.seal(sample,generation,env));
  assert.deepEqual(core.open(c,generation,env),sample);
  for(const secret of Object.values(sample))assert.ok(!c.includes(secret));
  for(const [text,g,e] of [[c,crypto.randomUUID(),env],[c,generation,{...env,MIEZA_LOGISTICS_VAULT_KEY:crypto.randomBytes(32).toString("hex")}],[c.replace(/^[^.]/,c[0]==="A"?"B":"A"),generation,env]])assert.throws(()=>core.open(text,g,e),{status:503});
  assert.equal(core.keyReady({...env,MIEZA_ADMIN_MFA_KEY:env.MIEZA_LOGISTICS_VAULT_KEY}),false);
  assert.equal(core.keyReady({...env,MIEZA_LOGISTICS_VAULT_KEY:"0".repeat(64)}),false);
  assert.throws(()=>core.credentials({...sample,apiKey:"pk_production_fixture"}));
  assert.throws(()=>core.credentials({...sample,apiKey:"https://example.invalid/"}));
  assert.throws(()=>core.credentials({...sample,webhookSecret:sample.signingSecret}));
  assert.throws(()=>core.credentials({...sample,url:"https://example.invalid"}));
  assert.throws(()=>core.createCredentialsInput({revision:0,credentials:sample,...proof,reconciled:false,liveDispatch:true}));
  assert.throws(()=>core.createCredentialsInput({revision:0,credentials:sample,...proof,code:"recovery",reconciled:false}));
});
test("explicit vault selection fails closed; server kill switch and pause override credentials, never fallback to legacy secret",async()=>{
  const doc={revision:1,generation,sealed:core.seal(sample,generation,env),enabled:false};
  const store={vault:async()=>doc};
  const paused=await core.resolve(env,store);
  assert.equal(sandbox.configuration(paused).configured,true);assert.equal(sandbox.configuration(paused).enabled,false);
  doc.enabled=true;
  const active=await core.resolve(env,store);assert.equal(active.DAWUROBO_STAGING_API_KEY,sample.apiKey);
  assert.equal(sandbox.configuration(active).enabled,true);
  assert.equal(sandbox.configuration(await core.resolve({...env,MIEZA_DAWUROBO_SANDBOX:"false"},store)).enabled,false);
  for(const [e,st] of [[env,{vault:async()=>null}],[{...env,MIEZA_LOGISTICS_VAULT_KEY:"invalid"},store],[env,{vault:async()=>({...doc,sealed:"bad"})}]]){
    const v=await core.resolve(e,st);assert.equal(sandbox.configuration(v).configured,false);assert.ok(!JSON.stringify(v).includes(env.DAWUROBO_STAGING_API_KEY));
  }
  await assert.rejects(core.resolve(env,{vault:async()=>{throw Error("database unavailable")}}));
  const original=await core.resolve({...env,MIEZA_LOGISTICS_VAULT_ENABLED:"false"},store);
  assert.equal(original.DAWUROBO_STAGING_API_KEY,env.DAWUROBO_STAGING_API_KEY);
  const next={...active,MIEZA_DAWUROBO_CREDENTIAL_GENERATION:crypto.randomUUID()};
  assert.notEqual(core.proofId(active),core.proofId(next));
  assert.notEqual(core.proofId(active),core.proofId({...active,DAWUROBO_STAGING_WEBHOOK_SECRET:"another-secret-not-real-123"}));
});
test("step-up requires a current active owner password and a new OTP, not a recovery code",async()=>{
  const user={_id:"fixture",role:"owner",isActive:true,mfaEnabled:true,sessionVersion:3,password:"hash"};
  const req={admin:{id:"fixture",sessionVersion:3}};let used=0;
  const admins={findById:()=>({select:async()=>user})};
  const opts={admins,compare:async p=>p===proof.password,consume:async()=>++used===1};
  assert.equal(await verifyStep(req,{...proof,password:"wrong"},opts),false);assert.equal(used,0);
  assert.equal(await verifyStep(req,{...proof,code:"recovery"},opts),false);assert.equal(used,0);
  assert.equal(await verifyStep(req,proof,opts),true);assert.equal(await verifyStep(req,proof,opts),false);
  assert.equal(await verifyStep({...req,admin:{...req.admin,sessionVersion:2}},proof,opts),false);
  user.role="staff";assert.equal(await verifyStep(req,proof,opts),false);
});
function memory(){
  let doc=null;const checks=new Map(),health=new Map();
  return {get doc(){return doc;},vault:async()=>doc,createVault:async v=>{if(doc)throw Object.assign(Error(),{code:11000});return doc={...v,updatedAt:new Date()};},
    async changeVault(rev,set,event){if(!doc||doc.revision!==rev)return null;doc={...doc,...set,revision:rev+1,audit:[...doc.audit,event],updatedAt:new Date()};return doc;},
    listChecks:async()=>[...checks.values()],check:async id=>checks.get(id),createCheck:async(id,v)=>{if(checks.has(id))throw Object.assign(Error(),{code:11000});const d={_id:id,...v};checks.set(id,d);return d;},
    changeCheck:async(id,rev,set,event)=>{const c=checks.get(id);if(c?.revision!==rev)return null;const v={...c,...set,revision:rev+1,audit:[...c.audit,event]};checks.set(id,v);return v;},
    health:async id=>health.get(id),recordHealth:async(id,ok,checkedAt)=>health.set(id,{ok,checkedAt})};
}
const auth=(req,res,next)=>{const role=req.get("x-test-role");if(!role)return res.sendStatus(401);req.admin={id:"owner-fixture",role,transport:req.get("x-test-transport"),mfa:req.get("x-test-mfa")==="yes",sessionVersion:1};next();};
const owner={"x-test-role":"owner","x-test-transport":"cookie","x-test-mfa":"yes","content-type":"application/json"};
const provider={id:"dawurobo",name:"Dawurobo",mode:"dawurobo_sandbox",planningEnabled:false,routes:[]};
const future={id:"p-"+"1".repeat(32),name:"Fixture Courier",mode:"manual",planningEnabled:false,routes:[]};
const blank={health:null,webhook:null,confirmed:0,read:0,cancelConfirmed:0,unconfirmed:0,total:3};
async function serve(t,app){
  const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());await new Promise(r=>server.on("listening",r));
  return (path,method="GET",body,headers=owner)=>fetch("http://127.0.0.1:"+server.address().port+path,{method,headers,...(method==="GET"?{}:{body:JSON.stringify(body)})});
}
test("owner-only HTTP vault write/enable/pause, same snapshot feeds existing sandbox, bounded rotation and explicit review",async t=>{
  const store=memory(),app=express(),cfg={...env};let clock=Date.UTC(2027,0,1),spent=new Set(),calls=[];
  const opts=adapters({env:cfg,store});
  app.use(express.json());
  app.use("/integration",makeRouter({env:cfg,store,profiles:async()=>[provider,future],readEvidence:async(e,s)=>({...blank,health:await s.health(core.proofId(e))||null}),auth,now:()=>new Date(clock),
    step:async(req,v)=>{if(v.password!==proof.password||spent.has(v.code))return false;spent.add(v.code);return true;}}));
  app.use("/sandbox",partnerRouter({...opts,auth,api:async(op,p,{env})=>{calls.push({op,env});return {status:"success"};}}));
  // Health invokes the real router but no external provider or database.
  const call=await serve(t,app);
  for(const headers of [{}, {...owner,"x-test-role":"staff"},{...owner,"x-test-mfa":"no"},{...owner,"x-test-transport":"bearer"}])assert.ok([401,403].includes((await call("/integration","GET",undefined,headers)).status));
  const seed={revision:0,credentials:sample,...proof,reconciled:false};
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,password:"wrong"})).status,401);
  assert.equal(store.doc,null);
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,production:true})).status,400);
  const saved=await call("/integration/dawurobo/credentials","POST",seed);assert.equal(saved.status,200);
  const payload=await saved.json();assert.equal(payload.vault.configured,true);assert.equal(payload.vault.sandboxEnabled,false);
  const serialized=JSON.stringify(payload);for(const secret of [...Object.values(sample),proof.password,proof.code,store.doc.sealed,store.doc.generation])assert.ok(!serialized.includes(secret));
  assert.equal(store.doc.audit[0].actor,"owner-fixture");
  assert.equal((await call("/sandbox/health","POST",{})).status,503);
  assert.equal((await call("/integration/dawurobo/enable","POST",{revision:1,...proof})).status,401); // replay
  cfg.MIEZA_DAWUROBO_SANDBOX="false";
  assert.equal((await call("/integration/dawurobo/enable","POST",{revision:1,password:proof.password,code:"123457"})).status,409);
  cfg.MIEZA_DAWUROBO_SANDBOX="true";
  assert.equal((await call("/integration/dawurobo/enable","POST",{revision:1,password:proof.password,code:"123457"})).status,200);
  assert.equal((await call("/sandbox/health","POST",{})).status,200);
  assert.equal(calls.length,1);assert.equal(calls[0].env.DAWUROBO_STAGING_API_KEY,sample.apiKey);
  const status=await (await call("/integration")).json();assert.equal(status.evidence.health.ok,true);assert.equal(status.liveDispatch,false);
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,revision:2,code:"123458",reconciled:true})).status,409);
  assert.equal((await call("/integration/dawurobo/pause","POST",{revision:2})).status,200);
  assert.equal((await call("/sandbox/health","POST",{})).status,503);
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,revision:3,code:"123458",reconciled:true})).status,409);
  clock+=61000;
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,revision:3,code:"123458",reconciled:true})).status,429);
  clock+=15*60000;
  assert.equal((await call("/integration/dawurobo/credentials","POST",{...seed,revision:3,code:"123458",reconciled:true})).status,200);
  const after=await (await call("/integration")).json();assert.equal(after.evidence.health,null);assert.equal(after.vault.sandboxEnabled,false);
  const checks=Object.fromEntries(core.FLAGS.map(k=>[k,true]));
  const result=await call("/integration/partners/"+future.id+"/checklist","PUT",{revision:0,checks});
  assert.equal(result.status,200);assert.equal((await result.json()).liveDispatch,false);
  assert.equal((await call("/integration/partners/"+future.id+"/checklist","PUT",{revision:0,checks})).status,409);
  assert.equal((await call("/integration/partners/"+future.id+"/checklist","PUT",{revision:1,checks:{...checks,activate:true}})).status,400);
  assert.equal((await call("/integration/partners/mieza-riders/checklist","PUT",{revision:0,checks})).status,400);
});
test("timestamped webhook evidence is scoped to current credentials; identical signed events cannot create a second receipt after generation change",async t=>{
  const store=memory(),doc={...sample},cfg={...env},app=express();
  await store.createVault({revision:1,generation,sealed:core.seal(doc,generation,cfg),enabled:true,audit:[]});
  const entries=new Map(),receipts={create:async r=>{if(entries.has(r._id))throw Object.assign(Error(),{code:11000});entries.set(r._id,r);}};
  const opts=adapters({env:cfg,store});
  app.post("/webhook",express.raw({type:"application/json"}),makeWebhook({...opts,receipts}));
  const call=await serve(t,app);
  const signed=async(body)=>call("/webhook","POST",body,{"content-type":"application/json","x-webhook-signature":crypto.createHmac("sha256",sample.webhookSecret).update(JSON.stringify(body)).digest("hex")});
  const without={event:"test.webhook"};
  assert.equal((await signed(without)).status,204);assert.equal([...entries.values()][0].proof,null);
  const body={event:"readiness.check",timestamp:new Date().toISOString()};
  assert.equal((await signed(body)).status,204);
  assert.equal([...entries.values()][1].proof,core.proofId(await opts.resolveEnv()));
  const newer=crypto.randomUUID();await store.changeVault(1,{generation:newer,sealed:core.seal(doc,newer,cfg)},{}); // synthetic rotation
  assert.equal((await signed(body)).status,204);assert.equal(entries.size,2);
  assert.notEqual([...entries.values()][1].proof,core.proofId(await opts.resolveEnv()));
  assert.equal((await signed({event:"order.delivered",timestamp:body.timestamp})).status,204);assert.equal(entries.size,2);
  assert.equal((await signed({event:"readiness.check",timestamp:new Date(Date.now()-3*3600000).toISOString()})).status,422);
});
test("vault and checklist are isolated; audit/ciphertext private and admin bundle excluded from public build",()=>{
  assert.equal(Vault.schema.path("sealed").options.select,false);assert.equal(Vault.schema.path("generation").options.select,false);
  assert.equal(Vault.schema.path("audit").options.select,false);assert.equal(Checklist.schema.path("audit").options.select,false);
  assert.ok(Health.schema.indexes().some(([fields,opts])=>fields.expiresAt===1&&opts.expireAfterSeconds===0));
  const fs=require("node:fs"),path=require("node:path"),root=path.resolve(__dirname,"../.."),read=p=>fs.readFileSync(path.join(root,p),"utf8");
  const route=read("backend/routes/deliveryIntegration.js");
  assert.doesNotMatch(route,/require\(["'][^"']*(?:Order|payment|payout|Wallet)[^"']*["']\)/i);
  assert.match(read("backend/utils/adminPortal.js"),/"admin-delivery-integration.html"\].includes\(file\)/);
  assert.match(read("seo/build.mjs"),/admin-delivery-integration\.html/);
  assert.match(read("backend/admin-ui/manifest.json"),/admin-delivery-integration\.html/);
  const js=read("js/admin-delivery-integration.js");
  assert.doesNotMatch(js,/innerHTML|localStorage|sessionStorage|console\.log/);
  assert.match(js,/pagehide",closeForms/);
});
test("readiness uses scoped proof and actual sandbox statuses without order data",async()=>{
  const resolved={MIEZA_DAWUROBO_SANDBOX:"true",DAWUROBO_STAGING_API_KEY:sample.apiKey,DAWUROBO_STAGING_SIGNING_SECRET:sample.signingSecret,DAWUROBO_STAGING_WEBHOOK_SECRET:sample.webhookSecret};
  const expected=core.proofId(resolved),store={health:async id=>{assert.equal(id,expected);return {ok:true,checkedAt:new Date(),secret:"private"};}};
  const tests={find:q=>{assert.equal(q.namespace,sandbox.configuration(resolved).namespace);return {select:()=>({lean:async()=>[{bookingState:"booked",readAt:new Date(),providerStatus:"cancelled",cancelledAt:new Date(),remoteOrderId:"private"},{bookingState:"unknown"}]})};}};
  const receipts={findOne:q=>{assert.equal(q.proof,expected);assert.ok(q.expiresAt.$gt instanceof Date);return {sort:()=>({select:()=>({lean:async()=>({event:"test.webhook",receivedAt:new Date(),proof:"private"})})})};}};
  const val=await evidence(resolved,store,tests,receipts);
  assert.equal(val.confirmed,1);assert.equal(val.read,1);assert.equal(val.cancelConfirmed,1);assert.equal(val.unconfirmed,1);assert.ok(!JSON.stringify(val).includes("private"));
  const empty=await evidence({},store,tests,receipts);assert.deepEqual(empty,blank);
});
