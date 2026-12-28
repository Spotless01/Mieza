const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
process.env.JWT_SECRET="fixture-only-not-a-production-secret";
const jwt=require("jsonwebtoken");
const {rateLimit,corsOptions,payoutFields,securityHeaders}=require("../utils/security");
const sessions=require("../utils/adminSession");
const access=require("../utils/orderAccess");
const Admin=require("../models/Admin");
const Shop=require("../models/Shop");
const Rider=require("../models/Rider");
const Review=require("../models/Review");
const Order=require("../models/Order");
const Verification=require("../models/CheckoutVerification");
const shopRouter=require("../routes/shops");
const adminRouter=require("../routes/admin");
const adminAuth=require("../routes/adminAuth");
const riderRouter=require("../routes/riderOrders");
const reviewRouter=require("../routes/reviews");
const tracking=require("../routes/tracking");
const orders=require("../routes/orders");
const paymentRouter=require("../routes/payment");
const {verifyRegistrationPayment,matchesTransaction}=require("../services/registrationPayment");
const A="aaaaaaaaaaaaaaaaaaaaaaaa",B="bbbbbbbbbbbbbbbbbbbbbbbb";
function route(router,p,method){return router.stack.find(l=>l.route?.path===p&&l.route.methods[method])?.route.stack.map(l=>l.handle);}
function stub(t,obj,key,value){const prev=obj[key];obj[key]=value;t.after(()=>obj[key]=prev);}
function res(){return {code:200,data:null,headers:{},status(n){this.code=n;return this;},json(d){this.data=d;return this;},set(k,v){if(typeof k==="object")Object.assign(this.headers,k);else this.headers[k]=v;return this;}};}
async function run(handler,req){const r=res();let next=false;await handler(req,r,()=>next=true);return {r,next};}
const select=v=>({select:async()=>v});

test("obsolete anonymous approval and alternate registration closed; owner/staff approval requires admin middleware",async()=>{
 assert.equal(route(shopRouter,"/approve/:id","put"),undefined);
 const protectedRoute=route(adminRouter,"/shops/:id/approve","put");
 assert.ok(protectedRoute);
 const verdict=await run(protectedRoute[0],{headers:{}});
 assert.equal(verdict.r.code,401);assert.equal(verdict.next,false);
 const old=route(require("../routes/authRoutes"),"/register","post");
 assert.equal((await run(old[0],{})).r.code,410);
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,"../server.js"),"utf8"),/app\.post\("\/api\/test-sms"/);
});

test("vendor payout update accepts only approved string fields and rejects protected fields",async t=>{
 assert.deepEqual(payoutFields({momoName:" Test ",payoutMethod:"momo"}),{momoName:"Test",payoutMethod:"momo"});
 for(const body of [{commissionRate:0},{isApproved:true},{isActive:true},{password:"new"},{paystackRecipientCode:"invalid"},{products:[]},{momoNumber:123}]){
  assert.throws(()=>payoutFields(body));
 }
 let saved=false;
 const fixture={commissionRate:10,isApproved:true,paystackRegistered:false,save:async()=>{saved=true;}};
 stub(t,Shop,"findById",async()=>fixture);
 const handler=route(shopRouter,"/payout-details","put").at(-1);
 assert.equal((await run(handler,{shopId:A,body:{commissionRate:1}})).r.code,400);
 assert.equal(fixture.commissionRate,10);assert.equal(saved,false);
 assert.equal((await run(handler,{shopId:A,body:{momoName:"Test payer"}})).r.code,200);
 assert.equal(fixture.momoName,"Test payer");
 fixture.paystackRegistered=true;
 assert.equal((await run(handler,{shopId:A,body:{momoName:"Different"}})).r.code,409);
});

test("shop and rider serializers exclude password hashes and reset material",()=>{
 for(const Model of [Shop,Rider]){
  const doc=new Model({password:"fixture",passwordResetTokenHash:"fixture",passwordResetExpiresAt:new Date()});
  for(const key of ["password","passwordResetTokenHash","passwordResetExpiresAt"])assert.equal(Object.hasOwn(doc.toJSON(),key),false);
  assert.equal(Model.schema.path("password").options.select,false);
 }
});

test("admin tokens use isolated signing, expiry and revocation version; no legacy bearer acceptance",async t=>{
 const middleware=require("../middleware/adminMiddleware");
 const fixture={_id:A,name:"Owner",email:"test@example.invalid",role:"owner",isActive:true,sessionVersion:3,mustChangePassword:false};
 stub(t,Admin,"findById",()=>select(fixture));
 stub(t,sessions,"touch",async()=>true);
 const token=sessions.issue(fixture);
 const decoded=sessions.verify(token);
 assert.equal(decoded.exp-decoded.iat,14400);
 assert.throws(()=>jwt.verify(token,process.env.JWT_SECRET));
 const req={headers:{authorization:"Bearer "+token},baseUrl:"/api/admin",path:"/orders"};
 assert.equal((await run(middleware,req)).next,true);
 fixture.sessionVersion=4;assert.equal((await run(middleware,req)).r.code,401);
 fixture.sessionVersion=3;fixture.isActive=false;assert.equal((await run(middleware,req)).r.code,403);
 fixture.isActive=true;fixture.mustChangePassword=true;assert.equal((await run(middleware,req)).r.code,403);
 assert.equal((await run(middleware,{...req,baseUrl:"/api/admin-auth",path:"/change-password"})).next,true);
 const old=jwt.sign({admin:true,adminId:A},process.env.JWT_SECRET);
 assert.equal((await run(middleware,{headers:{authorization:"Bearer "+old}})).r.code,401);
 assert.ok(route(adminAuth,"/logout","post"));
});

test("vendor and rider middleware checks live approval and session revocation",async t=>{
 for(const [Model,middleware,key] of [[Shop,require("../middleware/authMiddleware"),"shopId"],[Rider,require("../middleware/riderAuthMiddleware"),"riderId"]]){
  let current={sessionVersion:2};
  stub(t,Model,"findOne",q=>{assert.deepEqual(q,{_id:A,isActive:true,isApproved:true});return select(current);});
  const valid=jwt.sign({[key]:A,sessionVersion:2},process.env.JWT_SECRET);
  const req={headers:{authorization:"Bearer "+valid}};
  assert.equal((await run(middleware,req)).next,true);
  current={sessionVersion:3};assert.equal((await run(middleware,req)).r.code,401);
  current=null;assert.equal((await run(middleware,req)).r.code,403);
 }
});

test("scoped order token cannot authorize another order or general JWT; expiry enforced",()=>{
 const now=Date.now(),grant=access.issueOrderAccess(A,now);
 assert.equal(access.validOrderAccess(A,grant,now),true);
 assert.equal(access.validOrderAccess(B,grant,now),false);
 assert.equal(access.validOrderAccess(A,grant,now+31*86400000),false);
 assert.equal(access.validOrderAccess(A,grant.slice(0,-2)+"xx",now),false);
 assert.throws(()=>jwt.verify(grant,process.env.JWT_SECRET));
 assert.match(access.orderLink("track-order",A),/#access=/);
});

test("tracking, live locations and review submission require valid order grant before touching DB",async()=>{
 const handlers=[route(tracking,"/:orderId","get")[0],route(orders,"/tracking/live/:orderId","get")[0],route(reviewRouter,"/","post")[0]];
 for(const handler of handlers){
  const req={params:{orderId:A},body:{orderId:A},get:()=>undefined};
  assert.equal((await run(handler,req)).r.code,403);
  req.get=()=>access.issueOrderAccess(B);assert.equal((await run(handler,req)).r.code,403);
  req.get=()=>access.issueOrderAccess(A);assert.equal((await run(handler,req)).next,true);
 }
});

test("legacy tracking grant requires verified SMS token and exact normalized order phone",async t=>{
 stub(t,Verification,"exists",async q=>q.phone==="+233241234567");
 let account={customerPhone:"0241234567"};
 stub(t,Order,"findById",()=>select(account));
 const handler=route(tracking,"/:orderId/access","post").at(-1);
 const req={params:{orderId:A},body:{phone:"0241234567",verificationToken:"a".repeat(64)}};
 assert.equal((await run(handler,{...req,body:{phone:"0241234567"}})).r.code,403);
 const success=await run(handler,req);assert.equal(success.r.code,200);
 assert.ok(access.validOrderAccess(A,success.r.data.accessToken));
 account={customerPhone:"0551234567"};
 assert.equal((await run(handler,req)).r.code,403);
});

test("review listing returns only display fields; no phone, order or rider identifier",async t=>{
 stub(t,Review,"find",()=>({select(fields){assert.doesNotMatch(fields,/customerPhone|orderId/);return {sort:async()=>[{customerName:"Fixture Person",customerPhone:"0100000000",orderId:A,shopRating:5,shopReview:"Good",riderRating:4,riderReview:"Good"}]};}}));
 for(const url of ["/shop/:shopId","/rider/:riderId"]){
  const result=await run(route(reviewRouter,url,"get").at(-1),{params:{shopId:A,riderId:B}});
  assert.equal(result.r.code,200);assert.equal(result.r.data[0].customerName,"Fixture");
  assert.equal("customerPhone" in result.r.data[0],false);assert.equal("orderId" in result.r.data[0],false);
 }
});

test("private financial routes require login; rider cannot query another rider",async()=>{
 assert.equal((await run(route(riderRouter,"/earnings/:riderId","get")[0],{headers:{}})).r.code,401);
 assert.equal((await run(route(riderRouter,"/earnings/:riderId","get").at(-1),{riderId:A,params:{riderId:B}})).r.code,403);
 assert.equal((await run(route(paymentRouter,"/verify/:reference","get")[0],{headers:{}})).r.code,401);
});

test("rate limiter blocks repeated attempts with bounded keys, independent windows, retry header",async()=>{
 let clock=1000;
 const limit=rateLimit({windowMs:60000,max:2,maxKeys:2,now:()=>clock});
 assert.equal((await run(limit,{ip:"a"})).next,true);
 assert.equal((await run(limit,{ip:"a"})).next,true);
 const blocked=await run(limit,{ip:"a"});assert.equal(blocked.r.code,429);assert.equal(blocked.r.headers["Retry-After"],"60");
 assert.equal((await run(limit,{ip:"b"})).next,true);
 assert.equal((await run(limit,{ip:"c"})).r.code,429);
 clock+=60001;assert.equal((await run(limit,{ip:"c"})).next,true);
});

test("CORS is exact-origin allowlist; sensitive API responses are non-cacheable and non-embeddable",async()=>{
 const options=corsOptions({MIEZA_ALLOWED_ORIGINS:"http://localhost:5500"});
 for(const [origin,allowed] of [[undefined,true],["https://miezadelivery.com",true],["http://localhost:5500",true],["https://miezadelivery.com.evil.invalid",false],["null",false]]){
  options.origin(origin,(err,ok)=>{assert.ifError(err);assert.equal(ok,allowed);});
 }
 const result=await run(securityHeaders,{});
 assert.equal(result.r.headers["Cache-Control"],"no-store");assert.equal(result.r.headers["X-Frame-Options"],"DENY");
});

test("paid registration verifies transaction amount, currency, email and global claim ownership",async()=>{
 const reference="FIXTURE-TEST",email="fixture@example.invalid",amount=20000;
 const transaction={reference,status:"success",currency:"GHS",amount,customer:{email}};
 assert.equal(matchesTransaction(transaction,{reference,email,amount}),true);
 for(const change of [{amount:100},{currency:"USD"},{status:"failed"},{customer:{email:"other@example.invalid"}}]){
  assert.equal(matchesTransaction({...transaction,...change},{reference,email,amount}),false);
 }
 let claim=null;
 const deps={credentials:async()=>({configured:true,secretKey:"fixture",environment:"test"}),verify:async()=>({data:{status:true,data:transaction}}),models:[{exists:async()=>false}],claims:{
  create:async d=>{if(claim)throw Object.assign(Error(),{code:11000});claim=d;},
  findById:async()=>claim
 }};
 assert.equal(await verifyRegistrationPayment({kind:"shop",email,reference,fee:200},deps),reference);
 assert.equal(await verifyRegistrationPayment({kind:"shop",email,reference,fee:200},deps),reference);
 await assert.rejects(verifyRegistrationPayment({kind:"rider",email,reference,fee:200},deps),e=>e.status===409);
 await assert.rejects(verifyRegistrationPayment({kind:"shop",email,reference,fee:100},deps),e=>e.status===400);
 await assert.rejects(verifyRegistrationPayment({kind:"shop",email,reference,fee:200},{...deps,credentials:async()=>({configured:false})}),e=>e.status===503);
});
