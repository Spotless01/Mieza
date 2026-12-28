const mongoose=require("mongoose");
// Reference is the primary key, so one Paystack transaction cannot be assigned
// to two accounts even with concurrent requests across registration endpoints.
module.exports=mongoose.model("RegistrationPayment",new mongoose.Schema({
  _id:{type:String,required:true},kind:{type:String,enum:["shop","rider"],required:true},
  email:{type:String,required:true},amount:{type:Number,required:true},environment:{type:String,required:true}
},{timestamps:true}));
