const mongoose=require("mongoose");

// A receipt is account-specific; the notification and associated order remain intact.
const schema=new mongoose.Schema({
  _id:{type:String,required:true}, // adminId + ":" + notification key; unique by MongoDB _id
  adminId:{type:mongoose.Schema.Types.ObjectId,required:true},
  key:{type:String,required:true},
  dismissedAt:{type:Date,required:true}
},{versionKey:false});
schema.index({adminId:1,key:1});
module.exports=mongoose.model("AdminNotificationReceipt",schema);
