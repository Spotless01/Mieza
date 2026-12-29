"use strict";
const mongoose=require("mongoose");
const audit=new mongoose.Schema({actor:String,action:String,revision:Number,at:Date},{_id:false,strict:"throw"});
const vault=new mongoose.Schema({
  _id:String,revision:{type:Number,required:true},generation:{type:String,required:true,select:false},
  sealed:{type:String,required:true,select:false},enabled:{type:Boolean,default:false},pausedAt:Date,
  audit:{type:[audit],default:[],select:false}
},{timestamps:true,versionKey:false,strict:"throw"});
const checklist=new mongoose.Schema({
  _id:String,revision:{type:Number,required:true},coverage:Boolean,commercialTerms:Boolean,
  dataProtection:Boolean,exceptions:Boolean,settlement:Boolean,providerSandbox:Boolean,
  audit:{type:[audit],default:[],select:false}
},{timestamps:true,versionKey:false,strict:"throw"});
const health=new mongoose.Schema({
  _id:String,ok:{type:Boolean,required:true},checkedAt:{type:Date,required:true},expiresAt:{type:Date,required:true}
},{versionKey:false,strict:"throw"});
health.index({expiresAt:1},{expireAfterSeconds:0});
module.exports={
  Vault:mongoose.model("DeliveryIntegrationVault",vault),
  Checklist:mongoose.model("DeliveryIntegrationChecklist",checklist),
  Health:mongoose.model("DeliveryIntegrationHealth",health)
};
