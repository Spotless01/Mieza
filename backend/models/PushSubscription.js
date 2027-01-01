const mongoose=require("mongoose");
const schema=new mongoose.Schema({
  endpoint:{type:String,unique:true,required:true},
  keys:{p256dh:String,auth:String},
  adminId:{type:mongoose.Schema.Types.ObjectId,ref:"Admin",default:null},
  adminSessionVersion:{type:Number,min:0,select:false},
  customer:{type:Boolean,default:true},
  // Private link to the hash of a support capability, never to a raw token.
  supportChatId:{type:String,match:/^[a-f0-9]{64}$/,select:false},
  supportExpiresAt:{type:Date,select:false},
  supportLastPushAt:{type:Date,select:false}
},{timestamps:true});
// At most one subscription for a conversation. Expiring a chat must not delete
// the ordinary marketing subscription; expiry is a query predicate, not a TTL.
schema.index({supportChatId:1},{unique:true,partialFilterExpression:{supportChatId:{$type:"string"}}});
module.exports=mongoose.model("PushSubscription",schema);
