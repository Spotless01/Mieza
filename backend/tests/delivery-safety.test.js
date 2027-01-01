const test=require("node:test");
const assert=require("node:assert/strict");
const mongoose=require("mongoose");
process.env.JWT_SECRET="local-test-secret";
process.env.ARKESEL_API_KEY="local-test-placeholder";
const Order=require("../models/Order"),Shop=require("../models/Shop"),Rider=require("../models/Rider"),Verification=require("../models/CheckoutVerification");
const Notification=require("../models/Notification");
const smsPath=require.resolve("../config/sms");
let sentCode;
require(smsPath);require.cache[smsPath].exports=async(_phone,message)=>{sentCode=message.match(/\b\d{6}\b/)?.[0];};
const alertPath=require.resolve("../services/orderAlertService");
require(alertPath);require.cache[alertPath].exports.notifyAdmins=async()=>{};
const verification=require("../routes/checkoutVerification");
const failures=require("../routes/deliveryFailures");
const orders=require("../routes/orders"),riders=require("../routes/riderOrders");
function handler(router,method,path){const layer=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]);assert.ok(layer,path);return layer.route.stack.at(-1).handle;}
async function run(fn,req){const reply={code:200,data:null};const res={status(code){reply.code=code;return this;},json(data){reply.data=data;return this;}};await fn(req,res);return reply;}
test("SMS verifies a phone, never returns the code, and enforces one-use code and cooldown",async()=>{
 let doc;
 Verification.findOne=async()=>doc;
 Verification.create=async value=>{doc={...value,_id:"challenge"};return doc;};
 Verification.findOneAndUpdate=async(query,update)=>{if(doc.phone!==query.phone||!doc.codeHash||doc.attempts>=5)return null;doc.attempts+=update.$inc.attempts;return {...doc};};
 Verification.updateOne=async(query,update)=>{if(query.codeHash!==undefined&&doc.codeHash!==query.codeHash)return {modifiedCount:0};Object.assign(doc,update.$set);return{modifiedCount:1};};
 Verification.exists=async q=>doc?.phone===q.phone&&doc.tokenHash===q.tokenHash&&doc.verifiedUntil>new Date();
 Order.exists=async()=>false;
 const send=handler(verification.router,"post","/send-code"),verify=handler(verification.router,"post","/verify-code");
 const req={body:{phone:"0241234567"}};
 const a=await run(send,req);assert.equal(a.code,200);assert.ok(sentCode);assert.equal(JSON.stringify(a.data).includes(sentCode),false);
 assert.equal((await run(send,req)).code,429);
 assert.equal((await run(verify,{body:{...req.body,code:sentCode==="000000"?"111111":"000000"}})).code,400);
 const b=await run(verify,{body:{...req.body,code:sentCode}});assert.equal(b.code,200);assert.ok(b.data.token);
 assert.ok(await verification.verifiedCheckout("+233241234567",b.data.token));assert.equal(await verification.verifiedCheckout("+233501234567",b.data.token),null);
 assert.equal((await run(verify,{body:{...req.body,code:sentCode}})).code,400);
});
test("order route refuses an unverified phone or unaccepted terms",async()=>{
 const create=handler(orders,"post","/");
 Verification.exists=async()=>false;
 const base={customerPhone:"0241234567",verificationToken:"a".repeat(64)};
 assert.equal((await run(create,{body:base})).code,403);
 Verification.exists=async()=>true;
 assert.equal((await run(create,{body:base})).code,400);
 Order.findOne=async()=>null;Order.exists=async()=>true;
 const restricted=await run(create,{body:{...base,shopId:"aaaaaaaaaaaaaaaaaaaaaaaa",customerName:"Fixture customer",customerAddress:"Fixture address",customerLatitude:6.2,customerLongitude:-1.67,items:[{productId:"bbbbbbbbbbbbbbbbbbbbbbbb",price:10,quantity:1}],customerTermsAccepted:true,termsVersion:"2026-12-18",orderConfirmed:true,payOnDelivery:true,podTermsAccepted:true}});
 assert.equal(restricted.code,409);
});
test("failed delivery requires appropriate reason, wait and payment evidence; terminal orders cannot complete",async()=>{
 const report=handler(failures,"put","/report/:id");
 Rider.exists=async()=>true;
 const request={riderId:"rider",params:{id:"order"},body:{reason:"customer_unavailable",note:"Called customer",contactAttempts:1,waitedMinutes:4,deliveryFeeAmount:0}};
 assert.equal((await run(report,request)).code,400);
 const doc={_id:"order",riderId:"rider",status:"out_for_delivery",paymentStatus:"awaiting_customer_payment",deliveryFee:12,customerPhone:"+233241234567",shopId:"shop"};
 Order.findOne=async()=>doc;
 request.body.contactAttempts=2;request.body.waitedMinutes=15;request.body.deliveryFeeAmount=13;
 assert.equal((await run(report,request)).code,400);
 request.body.deliveryFeeAmount=0;
 Order.findOneAndUpdate=async(q,u)=>{assert.equal(q.status,"out_for_delivery");Object.assign(doc,u.$set);return doc;};
 Shop.findById=()=>({select:async()=>({phone:"0241234567"})});Notification.create=async()=>{};
 const result=await run(report,request);assert.equal(result.code,200);assert.equal(doc.status,"returning_to_vendor");assert.equal(doc.deliveryFeeCollected,false);assert.equal(doc.paymentCollection.deliveryFeeAmount,0);
 Order.findById=async()=>({...doc,deliveryPin:"123456",riderId:"rider"});
 const complete=handler(riders,"put","/complete/:orderId");
 assert.equal((await run(complete,{params:{orderId:"order"},riderId:"rider",body:{deliveryPin:"123456",deliveryFeeAmount:12,deliveryFeeCollected:true}})).code,409);
});
test("order schemas accept incident statuses and use safe default product settings",async()=>{
 const shop=new Shop({products:[{name:"Food",price:20}]});assert.equal(shop.products[0].nonReturnable,true);assert.equal(shop.products[0].payOnDeliveryEnabled,false);
 const o=new Order({customerName:"Test",customerPhone:"+233241234567",customerEmail:"test@example.com",customerAddress:"Example",shopId:new mongoose.Types.ObjectId(),totalAmount:20,status:"returned_to_vendor"});
 await o.validate();
});
test("vendor return requires rider arrival and admin review controls the restriction",async()=>{
 const o={_id:"order",shopId:"shop",customerPhone:"0241234567",customerPhoneVerifiedAt:new Date(),payOnDelivery:true,status:"returning_to_vendor",failedDelivery:{reason:"customer_unavailable"}};
 Order.findOneAndUpdate=async(q,u)=>{
  assert.equal(q.status,"returning_to_vendor");
  if(q["failedDelivery.returnArrivedAt"]&& !o.failedDelivery.returnArrivedAt)return null;
  Object.assign(o,u.$set);return o;
 };
 const confirmReturn=handler(failures,"put","/confirm-return/:id");
 assert.equal((await run(confirmReturn,{shopId:"shop",params:{id:"order"}})).code,409);
 o.failedDelivery.returnArrivedAt=new Date();
 assert.equal((await run(confirmReturn,{shopId:"shop",params:{id:"order"}})).code,200);assert.equal(o.status,"returned_to_vendor");
 Order.findOne=async()=>o;
 Order.updateOne=async(q,u)=>{assert.equal(q.status,"returned_to_vendor");Object.assign(o,u.$set);return{modifiedCount:1};};
 const review=handler(failures,"put","/review/:id");
 assert.equal((await run(review,{params:{id:"order"},admin:{id:"admin"},body:{decision:"customer_fault",note:"Verified calls and customer confirmed absence"}})).code,200);
 assert.equal(o.failureReview.restricted,true);assert.equal(o.customerPhone,"+233241234567");
 Order.findById=()=>({select:async()=>o});
 Order.updateMany=async(q,u)=>{assert.equal(q.customerPhone,"+233241234567");o.failureReview.restricted=u.$set["failureReview.restricted"];return{modifiedCount:1};};
 const lift=handler(failures,"put","/lift-restriction/:id");
 assert.equal((await run(lift,{params:{id:"order"},admin:{id:"admin"}})).code,200);assert.equal(o.failureReview.restricted,false);
});
