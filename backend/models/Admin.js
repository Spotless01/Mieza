const mongoose =
  require("mongoose");

const adminSchema =
  new mongoose.Schema(
    {
      name: {
        type: String,
        required: true,
        trim: true
      },

      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
      },

      phone: {
  type: String,
  default: "",
  trim: true
},

      password: {
        type: String,
        required: true,
        select: false
      },

      role: {
        type: String,
        enum: [
          "owner",
          "cofounder",
          "staff",
          "support"
        ],
        default: "cofounder"
      },

      isActive: {
        type: Boolean,
        default: true
      },

      mustChangePassword: {
  type: Boolean,
  default: false
},

      createdBy: {
        type:
          mongoose.Schema.Types.ObjectId,
        ref: "Admin",
        default: null
      },

      sessionVersion: {type:Number,default:0},
      mfaEnabled: {type:Boolean,default:false},
      mfaSecret: {type:String,select:false},
      mfaLastStep: {type:Number,select:false,default:-1},
      mfaRecoveryHashes: {type:[String],select:false,default:[]},
      mfaPendingSecret: {type:String,select:false},
      mfaPendingExpiresAt: {type:Date,select:false},
      mfaPendingVersion: {type:Number,select:false},
      mfaPendingAttempts: {type:Number,select:false},
      lastLoginAt: {
        type: Date,
        default: null
      }
    },
    {
      timestamps: true,
      toJSON:{transform(doc,ret){for(const field of ["password","mfaSecret","mfaLastStep","mfaRecoveryHashes","mfaPendingSecret","mfaPendingExpiresAt","mfaPendingVersion","mfaPendingAttempts"])delete ret[field];return ret;}}
    }
  );

module.exports =
  mongoose.model(
    "Admin",
    adminSchema
  );