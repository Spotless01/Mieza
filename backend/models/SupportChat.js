"use strict";
const mongoose=require("mongoose");
const message=new mongoose.Schema({
  id:{type:String,required:true,match:/^[a-f0-9]{32}$/},
  sender:{type:String,enum:["customer","support"],required:true},
  text:{type:String,required:true,maxlength:1200},
  at:{type:Date,required:true},
  actor:{type:mongoose.Schema.Types.ObjectId,ref:"Admin",select:false}
},{_id:false});
const chat=new mongoose.Schema({
  // SHA-256 of a high-entropy browser capability. Never store the raw token.
  _id:{type:String,match:/^[a-f0-9]{64}$/},
  state:{type:String,enum:["waiting","assigned","awaiting_customer","resolved","closed_no_reply"],default:"waiting"},
  assignedTo:{type:mongoose.Schema.Types.ObjectId,ref:"Admin",default:null},
  messages:{type:[message],required:true,validate:v=>v.length<=80},
  count:{type:Number,min:1,max:80,required:true},
  revision:{type:Number,default:0},
  events:{type:[new mongoose.Schema({action:{type:String,enum:["claim","release","resolve","close_no_reply"],required:true},actor:{type:mongoose.Schema.Types.ObjectId,required:true},at:{type:Date,required:true}},{_id:false})],select:false,default:[]},
  alert:{type:String,enum:["disabled","pending","sending","accepted","partial","unconfirmed","limited","no_numbers"],default:"pending"},
  expiresAt:{type:Date,required:true}
},{timestamps:true,strict:"throw"});
chat.index({expiresAt:1},{expireAfterSeconds:0});
chat.index({state:1,updatedAt:-1});
chat.index({assignedTo:1,updatedAt:-1});
const budget=new mongoose.Schema({
  _id:String,count:{type:Number,required:true},expiresAt:{type:Date,required:true}
},{strict:"throw"});
budget.index({expiresAt:1},{expireAfterSeconds:0});
module.exports={SupportChat:mongoose.model("SupportChat",chat),SupportBudget:mongoose.model("SupportBudget",budget)};
