const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  _id: {type:String, required:true}, // SHA-256 of random JWT ID
  adminId: {type:mongoose.Schema.Types.ObjectId, required:true, index:true},
  sessionVersion: {type:Number, required:true},
  lastSeenAt: {type:Date, required:true},
  expiresAt: {type:Date, required:true, index:{expires:0}}
},{versionKey:false});
module.exports = mongoose.model("AdminSession",schema);
