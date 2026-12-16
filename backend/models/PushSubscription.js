const mongoose=require("mongoose");
module.exports=mongoose.model("PushSubscription",new mongoose.Schema({endpoint:{type:String,unique:true,required:true},keys:{p256dh:String,auth:String}},{timestamps:true}));
