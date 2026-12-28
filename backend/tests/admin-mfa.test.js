const {test}=require("node:test");
const assert=require("node:assert/strict");
const bcrypt=require("bcryptjs");
const jwt=require("jsonwebtoken");
const Admin=require("../models/Admin");
const Sessions=require("../models/AdminSession");
const Challenge=require("../models/AdminLoginChallenge");
const mfa=require("../utils/adminMfa");
const session=require("../utils/adminSession");
const auth=require("../routes/adminAuth");
const middleware=require("../middleware/adminMiddleware");
const ID="aaaaaaaaaaaaaaaaaaaaaaaa";
const SECRET="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const fixture={_id:ID,email:"fixture@example.invalid",name:"Fixture",role:"owner",isActive:true,sessionVersion:1,mfaEnabled:false,password:bcrypt.hashSync("fixture-password-long",4)};
function env(t){for(const [key,value] of Object.entries({JWT_SECRET:"test-only-secret",MIEZA_ADMIN_MFA_KEY:"ab".repeat(32),MIEZA_ADMIN_COOKIE_ONLY:"false",MIEZA_ADMIN_REQUIRE_MFA:"false",ADMIN_EMAIL:""})){const old=process.env[key];process.env[key]=value;t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});}}
function stub(t,obj,key,fn){const old=obj[key];obj[key]=fn;t.after(()=>{obj[key]=old;});}
const select=data=>({select:async()=>data});
function response(){return {statusCode:200,body:null,cookies:[],status(n){this.statusCode=n;return this;},json(data){this.body=data;return this;},cookie(...args){this.cookies.push(args);return this;}};}
const route=(method,path)=>auth.stack.find(x=>x.route?.path===path&&x.route.methods[method]).route.stack.at(-1).handle;
const portalHeaders={host:"mieza.onrender.com",origin:session.adminOrigin,"sec-fetch-site":"same-origin"};
test("authenticator implements RFC 6238 vectors, time window and replay rejection",()=>{
 assert.equal(mfa.hotp(SECRET,1,8),"94287082");
 assert.equal(mfa.hotp(SECRET,37037036,8),"07081804");
 const code=mfa.hotp(SECRET,100);
 assert.equal(mfa.findStep(SECRET,code,3000000),100);
 assert.equal(mfa.findStep(SECRET,code,3030000),100);
 assert.equal(mfa.findStep(SECRET,code,3060000),null);
 assert.equal(mfa.findStep(SECRET,code,3000000,100),null);
 assert.equal(mfa.findStep(SECRET,"not-a-code",3000000),null);
});
test("MFA key is required; ciphertext authenticates account and recovery hashes are account scoped",t=>{
 env(t);const enc=mfa.encrypt(SECRET,ID);
 assert.notEqual(enc,SECRET);assert.equal(mfa.decrypt(enc,ID),SECRET);
 assert.throws(()=>mfa.decrypt(enc,"bbbbbbbbbbbbbbbbbbbbbbbb"));
 assert.notEqual(mfa.encrypt(SECRET,ID),enc);
 const r=mfa.recoveryCodes(ID);assert.equal(r.codes.length,8);assert.equal(new Set(r.hashes).size,8);
 assert.equal(mfa.recoveryHash(ID,r.codes[0].toLowerCase()),r.hashes[0]);
 assert.notEqual(mfa.recoveryHash("another",r.codes[0]),r.hashes[0]);assert(!r.hashes.includes(r.codes[0]));
 process.env.MIEZA_ADMIN_MFA_KEY="";assert.equal(mfa.configured(),false);assert.throws(()=>mfa.encrypt(SECRET,ID));
});
test("factor consumption is atomic, including concurrent OTP and one-time recovery replay",async t=>{
 env(t);const a={...fixture,mfaEnabled:true,mfaSecret:mfa.encrypt(SECRET,ID),mfaLastStep:-1};
 const rec=mfa.recoveryCodes(ID);let last=-1,hashes=new Set(rec.hashes);
 const model={updateOne:async(filter,update)=>{assert.equal(filter._id,ID);assert.equal(filter.sessionVersion,1);if(update.$set){const step=update.$set.mfaLastStep;assert.equal(filter.mfaLastStep.$lt,step);if(last>=step)return {modifiedCount:0};last=step;}else{assert.equal(filter.mfaRecoveryHashes,update.$pull.mfaRecoveryHashes);if(!hashes.delete(filter.mfaRecoveryHashes))return {modifiedCount:0};}return {modifiedCount:1};}};
 const code=mfa.hotp(SECRET,100);
 assert.deepEqual(await Promise.all([mfa.consumeFactor(model,a,code,3000000),mfa.consumeFactor(model,a,code,3000000)]),[true,false]);
 assert.deepEqual(await Promise.all([mfa.consumeFactor(model,a,rec.codes[0]),mfa.consumeFactor(model,a,rec.codes[0])]),[true,false]);
});
test("session persists random identifier; cookie response has no bearer token and enforces absolute and idle deadlines",async t=>{
 env(t);let record;stub(t,Sessions,"create",async d=>{record=d;});
 const res=response();await session.respond(res,fixture,{transport:"cookie",mfa:true});
 assert.equal(res.body.token,undefined);assert.equal(res.body.cookieSession,true);
 const [name,token,opts]=res.cookies[0];assert.equal(name,"__Host-mieza-admin");
 assert.deepEqual(opts,{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:14400000});
 const decoded=session.verify(token);assert.equal(decoded.mfa,true);assert.equal(decoded.transport,"cookie");
 assert.equal(decoded.exp-decoded.iat,14400);assert.equal(record._id,session.hash(decoded.jti));
 const now=Date.now();let allowed=true;stub(t,Sessions,"updateOne",async(filter,update)=>{assert.equal(+filter.expiresAt.$gt,now);assert.equal(+filter.lastSeenAt.$gt,now-1800000);assert.equal(+update.$max.lastSeenAt,now);return{matchedCount:+allowed};});
 assert.equal(await session.touch(decoded,now),true);allowed=false;assert.equal(await session.touch(decoded,now),false);
 assert.throws(()=>session.verify(jwt.sign({admin:true},process.env.JWT_SECRET)));
});
test("cookie policy guards cross-origin mutations, duplicate cookies and bearer migration",t=>{
 env(t);const req={method:"POST",headers:{...portalHeaders,authorization:"Bearer cookie-session",cookie:session.cookieName+"=example"}};
 assert.deepEqual(session.readCredential(req),{transport:"cookie",token:"example"});
 for(const headers of [{...req.headers,origin:"https://miezadelivery.com"},{...req.headers,"sec-fetch-site":"cross-site"},{...req.headers,host:"evil.invalid"},{...req.headers,origin:undefined},{...req.headers,cookie:req.headers.cookie+"; "+req.headers.cookie},{...req.headers,authorization:undefined}])assert.equal(session.readCredential({...req,headers}),null);
 assert.equal(session.transportForLogin(req),"cookie");assert.equal(session.transportForLogin({headers:{}}),"bearer");
 process.env.MIEZA_ADMIN_COOKIE_ONLY="true";assert.equal(session.transportForLogin({headers:{}}),null);
 assert.equal(session.readCredential({headers:{authorization:"Bearer test"}}),null);
 assert.equal(session.readCredential(req).transport,"cookie");
});
test("server gate denies unenrolled admin actions and sessions missing the second factor",async t=>{
 env(t);let a={...fixture};stub(t,Admin,"findById",()=>select(a));stub(t,session,"touch",async()=>true);
 const request=(mfaVerified=false,path="/orders",baseUrl="/api/admin")=>({method:"GET",baseUrl,path,headers:{authorization:"Bearer "+session.issue(a,{mfa:mfaVerified})}});
 process.env.MIEZA_ADMIN_REQUIRE_MFA="true";let res=response();await middleware(request(),res,()=>assert.fail("Protected route reached"));assert.equal(res.statusCode,403);
 let passed=false;await middleware(request(false,"/mfa/status","/api/admin-auth"),response(),()=>{passed=true;});assert(passed);
 a.mfaEnabled=true;res=response();await middleware(request(),res,()=>assert.fail("MFA bypass"));assert.equal(res.statusCode,401);
 passed=false;await middleware(request(true),response(),()=>{passed=true;});assert(passed);
});
test("correct password opens a time-bound challenge but issues no session for MFA account",async t=>{
 env(t);stub(t,Admin,"findOne",()=>select({...fixture,mfaEnabled:true}));
 let saved;stub(t,Challenge,"create",async x=>{saved=x;});stub(t,session,"respond",()=>assert.fail("Premature session"));
 const login=route("post","/login");
 let r=response();await login({body:{email:fixture.email,password:"wrong"},headers:portalHeaders},r);assert.equal(r.statusCode,401);assert.equal(saved,undefined);
 r=response();await login({body:{email:fixture.email,password:"fixture-password-long"},headers:portalHeaders},r);
 assert.equal(r.body.mfaRequired,true);assert.equal(r.body.token,undefined);assert.equal(r.cookies.length,0);
 assert.equal(saved._id,session.hash(r.body.challenge));assert.equal(saved.transport,"cookie");assert.equal(saved.attempts,0);assert(+saved.expiresAt>Date.now());
});
test("login challenge attempts are bounded, tied to transport, and exchanged once",async t=>{
 env(t);const raw="a".repeat(64);let claimed=false,attempts=0,valid=false,issued=0;
 stub(t,Challenge,"findOneAndUpdate",async(q,u)=>{assert.equal(q._id,session.hash(raw));assert.equal(q.transport,"cookie");assert.equal(q.attempts.$lt,5);assert(q.expiresAt.$gt instanceof Date);assert.equal(u.$inc.attempts,1);if(claimed||attempts>=5)return null;attempts++;return{adminId:ID,sessionVersion:1};});
 stub(t,Challenge,"deleteOne",async()=>claimed?{deletedCount:0}:(claimed=true,{deletedCount:1}));
 stub(t,Admin,"findById",()=>select({...fixture,mfaEnabled:true}));stub(t,Admin,"updateOne",async()=>({matchedCount:1}));stub(t,mfa,"consumeFactor",async()=>valid);
 stub(t,session,"respond",async(res,a,o)=>{assert.equal(o.mfa,true);assert.equal(o.transport,"cookie");issued++;res.json({cookieSession:true});});
 const run=async()=>{const r=response();await route("post","/login/mfa")({headers:portalHeaders,body:{challenge:raw,code:"123456"}},r);return r;};
 assert.equal((await run()).statusCode,401);valid=true;assert.equal((await run()).statusCode,200);assert.equal((await run()).statusCode,401);assert.equal(issued,1);
 claimed=false;attempts=5;assert.equal((await run()).statusCode,401);
});
test("setup requires current password, stores encrypted pending key, then atomically activates MFA",async t=>{
 env(t);let pending={...fixture},written;
 stub(t,Admin,"findById",()=>select(pending));
 stub(t,Admin,"updateOne",async(q,u)=>{written=u.$set;Object.assign(pending,written);return{matchedCount:1};});
 const request={admin:{id:ID,sessionVersion:1,transport:"cookie"},body:{password:"bad"}};
 let r=response();await route("post","/mfa/setup")(request,r);assert.equal(r.statusCode,401);assert.equal(written,undefined);
 r=response();request.body.password="fixture-password-long";await route("post","/mfa/setup")(request,r);
 const key=r.body.secret;assert.equal(mfa.decrypt(written.mfaPendingSecret,ID),key);assert.notEqual(written.mfaPendingSecret,key);assert.equal(written.mfaPendingAttempts,0);
 stub(t,Admin,"findOneAndUpdate",(q,u)=>{if(u.$inc.mfaPendingAttempts){assert.equal(q.mfaPendingAttempts.$lt,5);assert(q.mfaPendingExpiresAt.$gt instanceof Date);return select(pending);}assert.equal(q.mfaPendingSecret,written.mfaPendingSecret);assert.equal(u.$inc.sessionVersion,1);assert.equal(u.$set.mfaEnabled,true);assert.equal(u.$set.mfaRecoveryHashes.length,8);pending={...pending,...u.$set,sessionVersion:2};return Promise.resolve(pending);});
 stub(t,session,"respond",async(res,a,o)=>{assert.equal(a.sessionVersion,2);assert.equal(o.mfa,true);res.json(o.extra);});
 r=response();await route("post","/mfa/confirm")({...request,body:{code:mfa.hotp(key,Math.floor(Date.now()/30000))}},r);
 assert.equal(r.body.recoveryCodes.length,8);assert.equal(pending.mfaRecoveryHashes[0],mfa.recoveryHash(ID,r.body.recoveryCodes[0]));
});
test("required MFA cannot be disabled; wrong password cannot rotate recovery codes",async t=>{
 env(t);process.env.MIEZA_ADMIN_REQUIRE_MFA="true";const req={admin:{id:ID,sessionVersion:1,transport:"cookie"},body:{password:"bad",code:"123456"}};
 stub(t,Admin,"findById",()=>select({...fixture,mfaEnabled:true}));stub(t,mfa,"consumeFactor",()=>assert.fail("Should not consume factor"));
 let r=response();await route("post","/mfa/disable")(req,r);assert.equal(r.statusCode,403);
 r=response();await route("post","/mfa/recovery")(req,r);assert.equal(r.statusCode,401);
});
test("admin serialization hides MFA and password fields; portal serves only explicit admin bundle",()=>{
 const a=new Admin({...fixture,mfaSecret:"secret",mfaRecoveryHashes:["private"],mfaPendingSecret:"pending"}).toJSON();
 for(const key of ["password","mfaSecret","mfaRecoveryHashes","mfaPendingSecret","mfaLastStep"])assert(!Object.hasOwn(a,key));
 const {manifest,adminPortal}=require("../utils/adminPortal");
 for(const name of ["admin-login.html","admin-security.html","admin-dashboard.html","js/admin-origin.js","service-worker.js"])assert(manifest.has(name));
 for(const name of ["manifest.json",".env","server.js","index.html","backend/.env"])assert(!manifest.has(name));
 let next=false;adminPortal({headers:{host:"mieza.onrender.com"},method:"GET",path:"/.env"},response(),()=>{next=true;});assert(next);
 next=false;adminPortal({headers:{host:"miezadelivery.com"},method:"GET",path:"/admin-login.html"},response(),()=>{next=true;});assert(next);
});
