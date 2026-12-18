const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  phone: {type:String,required:true,unique:true},
  codeHash: String,
  tokenHash: String,
  codeExpiresAt: Date,
  verifiedUntil: Date,
  attempts: {type:Number,default:0},
  sendCount: {type:Number,default:0},
  windowStart: Date,
  sentAt: Date,
  expiresAt: {type:Date,required:true,index:{expires:0}}
});
module.exports = mongoose.model("CheckoutVerification",schema);
