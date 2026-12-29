"use strict";
const mongoose=require("mongoose");
const testSchema=new mongoose.Schema({
  _id:String, namespace:{type:String,required:true,select:false}, slot:{type:String,required:true},
  reference:{type:String,required:true,immutable:true}, remoteOrderId:String,
  bookingState:{type:String,enum:["not_booked","booked","unknown"],default:"not_booked"},
  providerStatus:String, estimate:Number, pickupDate:String, deliveryDate:String, deferred:Boolean,
  lastAction:String, lastError:String, readAt:Date, cancelledAt:Date, lockUntil:Date, lockToken:String,
  lastActor:{type:String,select:false}
},{timestamps:true,versionKey:false});
const receiptSchema=new mongoose.Schema({
  _id:String,namespace:{type:String,required:true,select:false},event:String,
  proof:{type:String,select:false},receivedAt:{type:Date,default:Date.now},expiresAt:{type:Date,required:true}
},{versionKey:false});
receiptSchema.index({expiresAt:1},{expireAfterSeconds:0});
receiptSchema.index({namespace:1,receivedAt:-1});
receiptSchema.index({proof:1,receivedAt:-1});
module.exports={SandboxTest:mongoose.model("DeliveryPartnerSandbox",testSchema),SandboxReceipt:mongoose.model("DeliveryPartnerSandboxReceipt",receiptSchema)};
