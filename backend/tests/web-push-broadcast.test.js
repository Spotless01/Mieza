const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const Subscription=require("../models/PushSubscription");
const push={};
const router=require("../routes/webPush");
const {normalizeDestination}=require("../utils/pushDestination");
const SEO=require("../../js/seo.js");
const A="6ae22027e9f2796456ff4e4d",B="6ae22691e9f2796456ff5744";
const product=SEO.productPath(A,B),shop=SEO.shopPath(A);
const full="https://miezadelivery.com"+product;
test("accept exact generated product, vendor, service, category, location and legacy links",()=>{
 for(const p of ["/","/index.html","/#shops-section",SEO.legacyProduct(A,B),SEO.legacyShop(A),product,shop,SEO.servicePath(A),"/catalog/","/catalog/index.html",
   "/catalog/location-obuasi-aaaaaaaaaa.html","/catalog/category-food-beverages-bbbbbbbbbb.html","/catalog/local-category-obuasi-food-cccccccccc.html","/cart.html","/sms-preferences.html"]){
   assert.equal(normalizeDestination(p),p);
   assert.equal(normalizeDestination("https://miezadelivery.com"+p),p);
   assert.equal(normalizeDestination("https://www.miezadelivery.com"+p),p);
 }
 assert.equal(normalizeDestination(full),product);
});
test("reject external, malformed, private, or arbitrary generated-looking destinations",()=>{
 for(const bad of [null,"",{}, "https://evil.example"+product,"https://miezadelivery.com.evil.example"+product,
 "https://user@miezadelivery.com"+product,"https://miezadelivery.com:444"+product,"http://miezadelivery.com"+product,
 "//miezadelivery.com"+product,"/admin-dashboard.html","/catalog/secret.html","/catalog/status.json","/catalog/product-not-an-id.html",
 "/catalog/../index.html","/catalog/%2e%2e/index.html","/\\evil.example","/index.html\n","/reset-password.html","javascript:alert(1)","/backend/server.js"]){
   assert.equal(normalizeDestination(bad),null,String(bad));
 }
});
function stub(t,obj,key,value){const before=obj[key];obj[key]=value;t.after(()=>obj[key]=before);}
const route=router.stack.find(l=>l.route?.path==="/send").route.stack;
const handler=router.createCustomerPushHandler({getPush:()=>push});
async function run(body){
 let code=200,data;
 await handler({body},{status(n){code=n;return this;},json(d){data=d;return this;}});
 return {code,data};
}
test("customer send route retains authorization, accepts new catalogue URL, rejects invalids in JSON, and counts push outcomes",async t=>{
 for(const [role,allowed] of [["owner",true],["cofounder",true],["staff",false]]){
   let next=false;
   route[1].handle({admin:{role}},{status(){return this},json(){return this}},()=>next=true);
   assert.equal(next,allowed);
 }
 for(const key of ["VAPID_SUBJECT","VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY"])stub(t,process.env,key,"test-only");
 stub(t,Subscription.db,"readyState",1);
 const sent=[],removed=[];
 stub(t,push,"setVapidDetails",()=>{});
 stub(t,Subscription,"find",q=>{
   assert.deepEqual(q,{customer:{$ne:false},$or:[{customer:true},{adminId:null}]});
   return {cursor:async function*(){for(const endpoint of ["valid","expired","reject","timeout"])yield {_id:endpoint,endpoint,keys:{}};}};
 });
 stub(t,Subscription,"deleteOne",async({ _id })=>{removed.push(_id);});
 stub(t,push,"sendNotification",async(sub,payload)=>{
   sent.push(JSON.parse(payload));
   if(sub.endpoint==="expired")throw Object.assign(Error("gone"),{statusCode:410});
   if(sub.endpoint==="reject")throw Object.assign(Error("rejected"),{statusCode:403});
   if(sub.endpoint==="timeout")throw Error("timeout");
 });
 const body={title:"New products",body:"Discover products",path:full};
 const malformed=await run({...body,path:"/admin-dashboard.html"});
 assert.equal(malformed.code,400);assert.match(malformed.data.message,/public Mieza link/);
 assert.equal((await run({...body,body:" "})).code,400);
 assert.equal(sent.length,0);
 const result=await run(body);
 assert.equal(result.code,200);assert.deepEqual(result.data,{sent:1,failed:3,failures:{expired:1,providerRejected:1,unconfirmed:1}});
 assert.equal(sent.length,4);
 assert.ok(sent.every(x=>x.path===product));assert.deepEqual(removed,["expired"]);
 // Catch configuration issues with a useful error and do not touch providers.
 push.setVapidDetails=()=>{throw Error("invalid test key");};
 assert.match((await run(body)).data.message,/configuration is invalid/);
 assert.equal(sent.length,4);
});
test("service worker opens catalogue links on Mieza, while existing admin alerts still work",async()=>{
 const listeners={},opened=[];
 const context={URL,navigator:{clearAppBadge:async()=>{}},self:{
  location:{origin:"https://miezadelivery.com"},addEventListener:(name,fn)=>listeners[name]=fn,
  clients:{openWindow:async href=>opened.push(href)}
 }};
 vm.runInNewContext(fs.readFileSync(require("node:path").join(__dirname,"../../service-worker.js"),"utf8"),context);
 for(const path of [product,shop,SEO.legacyProduct(A,B),"/admin-dashboard.html","https://evil.example/"]){
   let pending;listeners.notificationclick({notification:{data:{path},close(){}},waitUntil(p){pending=p;}});await pending;
 }
 assert.deepEqual(opened,[product,shop,SEO.legacyProduct(A,B),"/admin-dashboard.html"].map(p=>"https://miezadelivery.com"+p));
});
