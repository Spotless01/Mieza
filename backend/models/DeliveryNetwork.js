"use strict";
const mongoose=require("mongoose");
const route=new mongoose.Schema({origin:String,destination:String,service:{type:String,enum:["food","parcel","intercity"]},feePesewas:{type:Number,default:null},etaMin:{type:Number,default:null},etaMax:{type:Number,default:null}},{_id:false,strict:"throw"});
const change=new mongoose.Schema({revision:Number,actor:String,action:String,at:Date},{_id:false,strict:"throw"});
const provider=new mongoose.Schema({
  _id:String,name:{type:String,required:true,immutable:true},mode:{type:String,required:true,enum:["manual","api_pending","dawurobo_sandbox","internal"]},
  planningEnabled:{type:Boolean,required:true,default:false},routes:{type:[route],default:[]},revision:{type:Number,required:true},
  audit:{type:[change],default:[],select:false}
},{timestamps:true,versionKey:false,strict:"throw"});
const query=new mongoose.Schema({origin:String,destination:String,service:String,preference:String},{_id:false,strict:"throw"});
const attempt=new mongoose.Schema({
  partnerId:String,name:String,mode:String,profileRevision:Number,feePesewas:Number,etaMin:Number,etaMax:Number,
  outcome:{type:String,enum:["pending","success","failed","cancelled"]},startedAt:Date,endedAt:{type:Date,default:null}
},{_id:false,strict:"throw"});
const trial=new mongoose.Schema({
  _id:String,fingerprint:{type:String,required:true,immutable:true,select:false},route:{type:query,required:true,immutable:true},
  state:{type:String,enum:["pending","success","failed","cancelled"],required:true},revision:{type:Number,required:true},
  attempts:{type:[attempt],required:true},audit:{type:[change],default:[],select:false}
},{timestamps:true,versionKey:false,strict:"throw"});
trial.index({createdAt:-1,_id:1});
module.exports={PartnerProfile:mongoose.model("DeliveryPartnerProfile",provider),RoutingTrial:mongoose.model("DeliveryRoutingTrial",trial)};
