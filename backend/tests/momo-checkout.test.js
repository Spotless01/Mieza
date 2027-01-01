"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const mongoose=require("mongoose");
process.env.JWT_SECRET="local-momo-checkout-test-only";
process.env.ENABLE_PAY_ON_DELIVERY="true";
delete process.env.ADMIN_EMAIL;
const phone="+233241234567";
const momoId="a".repeat(24),bankId="b".repeat(24),productId="c".repeat(24);
const Order=require("../models/Order"),Shop=require("../models/Shop"),Admin=require("../models/Admin"),Settings=require("../models/Settings"),Verification=require("../models/CheckoutVerification"),Notification=require("../models/Notification");
const {createDeliveryQuoteToken,TERMS_VERSION,digest}=require("../utils/checkoutPolicy");
const messages=[];
for(const path of ["../config/sms","../config/brevo"]){
 const id=require.resolve(path);require(id);require.cache[id].exports=async(...args)=>{messages.push(args);};
}
const orders=require("../routes/orders");
function route(method,path){
 const layer=orders.stack.find(x=>x.route?.path===path&&x.route.methods[method]);
 assert.ok(layer,path);return layer.route;
}
function handler(method,path){return route(method,path).stack.at(-1).handle;}
async function run(fn,req){const out={code:200};await fn(req,{status(code){out.code=code;return this;},json(data){out.data=data;return this;}});return out;}
const records=[];
let tokenCounter=0;
const validTokens=new Set();
const product={_id:productId,name:"Fixture item",price:25,category:"Electronics",payOnDeliveryEnabled:true,nonReturnable:false,inStock:true};
const makeShop=(id,method)=>({_id:id,country:"GH",currency:"GHS",payoutMethod:method,momoNumber:"0550000000",momoName:"Fixture vendor",momoNetwork:"MTN",shopName:"Test shop",isApproved:true,isActive:true,latitude:6.2,longitude:-1.67,products:{id:pid=>pid===productId?product:null},phone:"0550000000",email:"vendor@example.test"});
const shops={[momoId]:makeShop(momoId,"momo"),[bankId]:makeShop(bankId,"bank")};
Verification.exists=async q=>q.phone===phone&&validTokens.has(q.tokenHash);
Shop.findById=async id=>shops[id]||null;
Settings.findOne=async()=>({vendorCommissionRate:10,riderCommissionRate:10});
Order.findOne=async q=>records.find(o=>o.checkoutId===q.checkoutId&&String(o.shopId)===q.shopId)||null;
Order.exists=async()=>false;
Order.prototype.save=async function(){await this.validate();if(!records.includes(this))records.push(this);return this;};
Order.findById=async id=>records.find(o=>String(o._id)===String(id))||null;
Order.updateOne=async(q,u)=>{const o=records.find(x=>String(x._id)===String(q._id)&&x.status===q.status&&(!q.paymentStatus||q.paymentStatus===x.paymentStatus));if(!o)return {modifiedCount:0,matchedCount:0};Object.assign(o,u.$set);return {modifiedCount:1,matchedCount:1};};
Notification.create=async()=>({});
Admin.find=()=>({select:async()=>[]});
function checkout(id=momoId,changes={}){
 const token=(++tokenCounter).toString(16).padStart(64,"0");validTokens.add(digest(token));
 return {shopId:id,customerName:"Test customer",customerPhone:phone,customerEmail:"customer@example.test",customerAddress:"Fixture location",customerLatitude:6.21,customerLongitude:-1.66,verificationToken:token,customerTermsAccepted:true,termsVersion:TERMS_VERSION,orderConfirmed:true,subtotal:25,deliveryFee:10,deliveryQuoteToken:createDeliveryQuoteToken({shopId:id,latitude:6.21,longitude:-1.66,deliveryFee:10}),items:[{productId,price:25,quantity:1}],paymentMethod:id===bankId?"vendor_direct_bank":"vendor_direct_momo",paymentInstructionReference:"MZ-AAAA-ABCD1234",...changes};
}
test("MoMo pay-now checkout accepts an explicit declaration without a transaction ID, never treats it as confirmed",async()=>{
 const body=checkout(momoId,{vendorPaymentDeclared:true,paymentStatus:"confirmed",status:"ready_for_pickup",vendorPaymentConfirmedAt:"2026-01-01",deliveryFeeCollected:true});
 const create=handler("post","/");
 const result=await run(create,{body});
 assert.equal(result.code,201);assert.equal(result.data.status,"awaiting_vendor_confirmation");
 const doc=records.at(-1);assert.equal(doc.paymentReference,"");assert.equal(doc.paymentInstructionReference,body.paymentInstructionReference);
 assert.equal(doc.paymentStatus,"awaiting_vendor_confirmation");assert.equal(doc.status,"awaiting_vendor_confirmation");assert.equal(doc.vendorPaymentConfirmedAt,null);assert.equal(doc.deliveryFeeCollected,false);
 assert.ok(doc.customerPaymentDeclaredAt instanceof Date);
 assert.ok(messages.some(m=>m.join(" ").includes("Payment awaiting confirmation")));
 assert.ok(messages.some(m=>m.join(" ").includes("MoMo checkout does not require a transaction ID")));
 const count=records.length;const again=await run(create,{body:checkout(momoId,{...body})});assert.equal(again.code,200);assert.equal(records.length,count);
 const status=handler("put","/:orderId");
 assert.equal((await run(status,{shopId:momoId,params:{orderId:doc._id},body:{status:"processing"}})).code,400);
 assert.equal((await run(status,{shopId:momoId,params:{orderId:doc._id},body:{status:"ready_for_pickup"}})).code,400);
 const confirmation=route("put","/:orderId/payment-confirmation");assert.equal(confirmation.stack.length,2);
 assert.equal((await run(confirmation.stack.at(-1).handle,{shopId:bankId,params:{orderId:doc._id},body:{action:"confirm"}})).code,403);
 assert.equal((await run(confirmation.stack.at(-1).handle,{shopId:momoId,params:{orderId:doc._id},body:{action:"confirm"}})).code,200);
 assert.equal(doc.paymentStatus,"confirmed");assert.equal(doc.status,"processing");
});
test("MoMo without a reference requires the strict existing payment declaration; older references still work",async()=>{
 const create=handler("post","/");
 for(const changes of [{},{vendorPaymentDeclared:false},{vendorPaymentDeclared:"true"},{vendorPaymentDeclared:1},{vendorPaymentDeclared:false,paymentReference:"fake"}]){
  const result=await run(create,{body:checkout(momoId,changes)});assert.equal(result.code,400);
 }
 const result=await run(create,{body:checkout(momoId,{paymentReference:"Legacy-123"})});
 assert.equal(result.code,201);assert.equal(records.at(-1).paymentReference,"Legacy-123");assert.equal(records.at(-1).paymentStatus,"awaiting_vendor_confirmation");assert.equal(records.at(-1).customerPaymentDeclaredAt,undefined);
});
test("Bank reference remains mandatory even with declaration; clients cannot change the actual vendor method",async()=>{
 const create=handler("post","/");
 for(const changes of [{vendorPaymentDeclared:true},{vendorPaymentDeclared:true,paymentReference:"   "},{vendorPaymentDeclared:true,paymentReference:"<script>"},{vendorPaymentDeclared:true,paymentReference:"x".repeat(201)}]){
  assert.equal((await run(create,{body:checkout(bankId,changes)})).code,400);
 }
 assert.equal((await run(create,{body:checkout(bankId,{vendorPaymentDeclared:true,paymentMethod:"vendor_direct_momo"})})).code,409);
 const answer=await run(create,{body:checkout(bankId,{vendorPaymentDeclared:true,paymentReference:" BANK-123 "})});assert.equal(answer.code,201);assert.equal(records.at(-1).paymentReference,"BANK-123");assert.equal(records.at(-1).paymentStatus,"awaiting_vendor_confirmation");
});
test("Pay on Delivery requires neither declaration nor transaction ID, still waits for vendor confirmation",async()=>{
 const create=handler("post","/");
 const answer=await run(create,{body:checkout(momoId,{payOnDelivery:true,podTermsAccepted:true,vendorPaymentDeclared:false})});
 assert.equal(answer.code,201);const doc=records.at(-1);assert.equal(doc.paymentReference,"");assert.equal(doc.customerPaymentDeclaredAt,undefined);assert.equal(doc.paymentStatus,"awaiting_customer_payment");assert.equal(doc.status,"processing");
 const confirm=handler("put","/:orderId/payment-confirmation");assert.equal((await run(confirm,{shopId:momoId,params:{orderId:doc._id},body:{action:"confirm"}})).code,409);
});
test("reference-free checkout still enforces phone verification, terms, product price and signed quote",async()=>{
 const create=handler("post","/");
 for(const [changes,status] of [[{verificationToken:"f".repeat(64)},403],[{customerTermsAccepted:false},400],[{deliveryQuoteToken:"invalid"},409],[{deliveryFee:1},409],[{items:[{productId,price:1,quantity:1}],subtotal:1},400],[{paymentInstructionReference:"<img>"},400]]){
  assert.equal((await run(create,{body:checkout(momoId,{vendorPaymentDeclared:true,...changes})})).code,status);
 }
});
