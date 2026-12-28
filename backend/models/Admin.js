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
          "staff"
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
      lastLoginAt: {
        type: Date,
        default: null
      }
    },
    {
      timestamps: true
    }
  );

module.exports =
  mongoose.model(
    "Admin",
    adminSchema
  );