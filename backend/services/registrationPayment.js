const axios=require("axios");
const Shop=require("../models/Shop");
const Rider=require("../models/Rider");
const RideDriver=require("../models/RideDriver");
const Claim=require("../models/RegistrationPayment");
const {getPaystackCredentials}=require("../config/paystackCredentials");
function error(status,message){return Object.assign(new Error(message),{status});}
function matchesTransaction(data,{reference,email,amount}){
  return data?.status==="success"&&data.reference===reference&&data.currency==="GHS"&&
    Number.isSafeInteger(amount)&&amount>0&&Number(data.amount)===amount&&
    String(data.customer?.email||"").trim().toLowerCase()===email;
}
async function verifyRegistrationPayment({kind,email,reference,fee},deps={}){
  email=String(email||"").trim().toLowerCase();reference=String(reference||"").trim();
  const amount=Math.round(Number(fee)*100);
  if(!["shop","rider"].includes(kind)||!email||!/^[-a-zA-Z0-9._=]{1,100}$/.test(reference)||!Number.isSafeInteger(amount)||amount<=0)throw error(400,"Invalid registration payment details.");
  const credentials=await (deps.credentials||getPaystackCredentials)();
  if(!credentials.configured)throw error(503,"Registration payment verification is unavailable. Contact Mieza support before paying again.");
  let result;
  try{
    result=await (deps.verify||((ref)=>axios.get("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{Authorization:"Bearer "+credentials.secretKey},timeout:15000})))(reference);
  }catch{throw error(503,"Unable to verify payment. Contact Mieza support before paying again.");}
  if(result.data?.status!==true||!matchesTransaction(result.data?.data,{reference,email,amount}))throw error(400,"Payment is not confirmed for this registration. Contact Mieza support before paying again.");
  const models=deps.models||[Shop,Rider,RideDriver];
  if((await Promise.all(models.map(model=>model.exists({paystackReference:reference})))).some(Boolean))throw error(409,"This registration payment was already used. Contact Mieza support.");
  const claims=deps.claims||Claim;
  try{await claims.create({_id:reference,kind,email,amount,environment:credentials.environment});}
  catch(e){
    if(e.code!==11000)throw error(503,"Unable to reserve payment. Contact Mieza support.");
    const previous=await claims.findById(reference);
    if(!previous||previous.kind!==kind||previous.email!==email||previous.amount!==amount||previous.environment!==credentials.environment)throw error(409,"This registration payment is already reserved.");
    // Same payer may retry a failed registration; account email and payment
    // reference unique indexes prevent duplicate records within that account type.
  }
  return reference;
}
module.exports={verifyRegistrationPayment,matchesTransaction};
