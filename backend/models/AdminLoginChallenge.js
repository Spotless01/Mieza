const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  _id:{type:String,required:true},
  adminId:{type:mongoose.Schema.Types.ObjectId,required:true},
  sessionVersion:{type:Number,required:true},
  transport:{type:String,enum:["cookie","bearer"],required:true},
  attempts:{type:Number,default:0},
  expiresAt:{type:Date,required:true,index:{expires:0}}
},{versionKey:false});
module.exports=mongoose.model("AdminLoginChallenge",schema);
