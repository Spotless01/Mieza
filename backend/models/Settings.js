const mongoose = require("mongoose");

const settingsSchema =
new mongoose.Schema({

  vendorCommissionRate: {
    type: Number,
    default: 10
  },

  riderCommissionRate: {
    type: Number,
    default: 10
  },

  rideDriverCommissionRate: {
    type: Number,
    default: 10
  },

  supportEmail: {
    type: String,
    default: "miezadelivery@gmail.com"
  },

  supportPhone1: {
    type: String,
    default: "+233 55 183 6194"
  },

  supportPhone2: {
    type: String,
    default: "+233 20 289 8583"
  },

  supportPhone3: {
  type: String,
  default: ""
},

supportPhone4: {
  type: String,
  default: ""
},

supportPhone5: {
  type: String,
  default: ""
},

termsAndConditions: {
  type: String,
  default: `By registering on Mieza, you agree to follow Mieza's marketplace rules, provide accurate information, deliver good service, and accept that Mieza may suspend accounts that violate platform policies.`
},

  businessLocation: {
    type: String,
    default: "Accra, Ghana"
  },

  workingHours: {
    type: String,
    default: "Monday – Sunday, 24hrs"
  },

  shopRegistrationFee: {
  type: Number,
  default: 200
},

riderRegistrationFee: {
  type: Number,
  default: 100
},

flatDeliveryFee: {
  type: Number,
  default: 10
},

perKmRate: {
  type: Number,
  default: 2
},

deliveryEstimateMinMinutes: {
  type: Number,
  default: 10,
  min: 1,
  max: 1440,
  validate: Number.isInteger
},

deliveryEstimateMaxMinutes: {
  type: Number,
  default: 20,
  min: 1,
  max: 1440,
  validate: {
    validator(value) {
      return Number.isInteger(value) && value >= this.deliveryEstimateMinMinutes;
    },
    message: "Maximum delivery time must be a whole number at least as large as the minimum."
  }
},

shopRegistrationPaymentRequired: {
  type: Boolean,
  default: true
},

riderRegistrationPaymentRequired: {
  type: Boolean,
  default: true
},

rideFlatFee: {
  type: Number,
  default: 10
},

ridePerKmRate: {
  type: Number,
  default: 2
},

rideDriverRegistrationFee: {
  type: Number,
  default: 100
},

rideDriverRegistrationPaymentRequired: {
  type: Boolean,
  default: true
},

autoPayoutEnabled: {
  type: Boolean,
  default: true
},

settlementFrequency: {
  type: String,
  enum: ["daily", "weekly", "monthly"],
  default: "daily"
},

settlementHour: {
  type: Number,
  default: 22
},

minimumSettlementAmount: {
  type: Number,
  default: 50
},

retryFailedSettlements: {
  type: Boolean,
  default: true
},

paymentMode: {
  type: String,
  enum: [
    "direct_vendor",
    "paystack_split"
  ],
  default: "direct_vendor"
},

paystackEnvironment: {
  type: String,
  enum: [
    "test",
    "live"
  ],
  default: "test"
},

paystackSplitEnabled: {
  type: Boolean,
  default: false
},

},
{
  timestamps: true
});

module.exports =
mongoose.model(
  "Settings",
  settingsSchema
);