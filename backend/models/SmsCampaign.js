const mongoose = require("mongoose");
const recipient = new mongoose.Schema({
  consentId: {type: mongoose.Schema.Types.ObjectId, required: true},
  consentedAt: {type: Date, required: true},
  firstName: {type: String, required: true},
  segments: Number,
  status: {type: String, enum: ["pending","sending","accepted","failed","unknown","skipped"], default: "pending"},
  reason: String,
  providerId: String
});
const schema = new mongoose.Schema({
  createdBy: {type:String,required:true},
  template: {type:String,required:true},
  filters: {location:String,minOrders:Number,lastOrderWithinDays:Number},
  state: {type:String,enum:["draft","queued","sending","finished"],default:"draft",index:true},
  audience: {matched:Number,eligible:Number,noConsent:Number,recentlyContacted:Number},
  units: Number,
  rate: Number,
  recipients: [recipient],
  expiresAt: {type:Date,index:{expires:0}},
  queuedAt: Date,
  finishedAt: Date,
  leaseUntil: Date,
  leaseId: String
}, {timestamps:true});
module.exports = mongoose.model("SmsCampaign", schema);
