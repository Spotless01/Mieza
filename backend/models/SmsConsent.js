const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  phone: {type: String, required: true, unique: true},
  subscribed: {type: Boolean, required: true},
  consentVersion: String,
  consentSource: String,
  consentedAt: Date,
  verifiedAt: Date,
  optedOutAt: Date,
  lastActionAt: {type: Date, required: true},
  optOutToken: {type: String, required: true, unique: true, select: false},
  lastAttemptAt: Date
}, {timestamps: true});
module.exports = mongoose.model("SmsConsent", schema);
