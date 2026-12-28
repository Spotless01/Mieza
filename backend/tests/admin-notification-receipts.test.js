const {test}=require("node:test");
const assert=require("node:assert/strict");
const receipts=require("../services/adminNotificationReceipts");
const Receipt=require("../models/AdminNotificationReceipt");
const Notification=require("../models/Notification");
const Shop=require("../models/Shop");
const Rider=require("../models/Rider");
const Ride=require("../models/Ride");
const Order=require("../models/Order");
const router=require("../routes/admin");
const adminMiddleware=require("../middleware/adminMiddleware");
const A="a".repeat(24),B="b".repeat(24),N="c".repeat(24),S="d".repeat(24),R="e".repeat(24),Q="f".repeat(24),NEW="1".repeat(24);
const key=(kind,id)=>kind+":"+id;
const groups=()=>({order:[{_id:N},{_id:NEW}],shop:[{_id:S}],rider:[{_id:R}],ride:[{_id:Q}]});
function stub(t,obj,k,fn){const old=obj[k];obj[k]=fn;t.after(()=>{obj[k]=old;});}
function query(data){return{select(){return this;},sort(){return this;},limit(){return this;},lean:async()=>data,then(resolve,reject){return Promise.resolve(data).then(resolve,reject);}};}
function store(t){
 const db=new Map();
 stub(t,Receipt,"bulkWrite",async(ops,options)=>{
   assert.equal(options.ordered,false);
   for(const {updateOne:u} of ops){
     assert.equal(u.upsert,true);assert.deepEqual(Object.keys(u.update),["$setOnInsert"]);
     if(!db.has(u.filter._id))db.set(u.filter._id,{...u.update.$setOnInsert,_id:u.filter._id});
   }
 });
 stub(t,Receipt,"find",q=>query([...db.values()].filter(r=>r.adminId===q.adminId&&q.key.$in.includes(r.key))));
 return db;
}
function records(t){
 const make=(Model,id,scope)=>stub(t,Model,"find",q=>{
   if(q._id){
     assert.deepEqual(Object.fromEntries(Object.entries(q).filter(([k])=>k!=="_id")),scope);
     return query(q._id.$in.includes(id)?[{_id:id}]:[]);
   }
   return query([{_id:id}]);
 });
 make(Notification,N,{shopId:null,orderId:{$ne:null}});
 make(Shop,S,{isApproved:false});
 make(Rider,R,{isApproved:false});
 make(Ride,Q,{status:"searching",driverId:null});
}
function handler(method,path){return router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route.stack.at(-1).handle;}
function response(){return {code:200,data:null,status(n){this.code=n;return this;},json(d){this.data=d;return this;}};}

test("receipt input is strict, deduplicated and bounded; foreign identities cannot be supplied as keys",()=>{
 assert.deepEqual(receipts.parseKeys([key("order",N),key("order",N)]),[key("order",N)]);
 for(const input of [null,{},[],[{}],["order:invalid"],["vendor:"+S],[key("order",N)+":other"],Array(101).fill(key("order",N))])assert.equal(receipts.parseKeys(input),null);
});

test("dismissals persist per admin across sessions, repeated dismissal is idempotent, and new notifications remain unread",async t=>{
 const db=store(t);records(t);
 const keys=[key("order",N),key("shop",S),key("ride",Q),key("rider",R)];
 assert.deepEqual(await receipts.dismiss(A,keys),keys);
 assert.equal(db.size,4);
 const state=await receipts.unread(A,groups());
 assert.deepEqual(state,{order:[{_id:NEW}],shop:[],rider:[],ride:[]});
 assert.deepEqual(await receipts.unread(B,groups()),groups());
 await receipts.dismiss(A,keys);assert.equal(db.size,4);
 await receipts.dismiss(B,[key("order",N)]);assert.equal(db.size,5);
 assert.deepEqual((await receipts.unread(B,groups())).order,[{_id:NEW}]);
});

test("only actual eligible admin alerts and pending approvals are acknowledged; invalid or foreign records are not written",async t=>{
 const db=store(t);records(t);
 const keys=[key("order",N),key("order",NEW),key("shop",N),key("rider",S),key("ride",R)];
 assert.deepEqual(await receipts.dismiss(A,keys),[key("order",N)]);
 assert.equal(db.size,1);
 assert.equal([...db.values()][0].adminId,A);
 assert.equal([...db.values()][0].key,key("order",N));
});

test("GET and dismiss endpoints retain administrator middleware and derive account solely from authenticated identity",async t=>{
 for(const [method,path] of [["get","/notifications"],["post","/notifications/dismiss"]]){
  const route=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route;
  assert.equal(route.stack[0].handle,adminMiddleware);
 }
 const db=store(t);records(t);
 let res=response();
 await handler("post","/notifications/dismiss")({admin:{id:A},body:{keys:[key("order",N)],adminId:B}},res);
 assert.equal(res.code,200);assert.deepEqual(res.data.dismissed,[key("order",N)]);
 assert.equal([...db.values()][0].adminId,A);
 res=response();await handler("post","/notifications/dismiss")({admin:{id:A},body:{keys:["not-valid"]}},res);assert.equal(res.code,400);assert.equal(db.size,1);
});

test("GET shows only account-unread items, with matching count and no order or approval deletion",async t=>{
 store(t);records(t);
 await receipts.dismiss(A,[key("order",N),key("shop",S)]);
 stub(t,Notification,"find",q=>{assert.deepEqual(q,{shopId:null,orderId:{$ne:null}});return query([{_id:N,orderId:N},{_id:NEW,orderId:NEW}]);});
 stub(t,Order,"find",q=>{assert.deepEqual(q._id.$in,[NEW]);return query([{_id:NEW,status:"delivered"}]);});
 const res=response();await handler("get","/notifications")({admin:{id:A}},res);
 assert.equal(res.code,200);assert.deepEqual(res.data.orderAlerts.map(r=>r._id),[NEW]);
 assert.equal(res.data.pendingShops.length,0);assert.equal(res.data.pendingRiders.length,1);assert.equal(res.data.pendingRides.length,1);
 assert.equal(res.data.totalPending,3);
});

test("database save failure returns an explicit failure rather than pretending read status was saved",async t=>{
 records(t);
 stub(t,Receipt,"bulkWrite",async()=>{throw Error("fixture failure");});
 const res=response();await handler("post","/notifications/dismiss")({admin:{id:A},body:{keys:[key("order",N)]}},res);
 assert.equal(res.code,500);assert.match(res.data.message,/try again/i);
});
