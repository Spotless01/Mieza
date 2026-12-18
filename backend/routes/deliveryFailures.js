const express=require("express");
const Order=require("../models/Order");
const Notification=require("../models/Notification");
const Rider=require("../models/Rider");
const Shop=require("../models/Shop");
const riderAuth=require("../middleware/riderAuthMiddleware");
const vendorAuth=require("../middleware/authMiddleware");
const adminAuth=require("../middleware/adminMiddleware");
const role=require("../middleware/requireAdminRole");
const {FAILURE_REASONS,normalizePhone}=require("../utils/checkoutPolicy");
const {notifyAdmins}=require("../services/orderAlertService");
const sms=require("../config/sms");
const router=express.Router();
const clean=(v,n=500)=>String(v||"").trim().slice(0,n);
const fail=(res,e)=>{console.error("Delivery incident:",e.message);return res.status(500).json({message:"Unable to update delivery. Please try again."});};
async function alertIncident(o,title,message){
  const shop=await Shop.findById(o.shopId).select("phone");
  await Promise.allSettled([
    Notification.create({shopId:o.shopId,orderId:o._id,title,message}),
    notifyAdmins(o,title,message,true),
    shop?.phone?sms(shop.phone,message):Promise.resolve(),
    sms(o.customerPhone,"Mieza: Delivery could not be completed. Check your order tracking page and contact support for assistance.")
  ]);
}
router.put("/report/:id",riderAuth,async(req,res)=>{
 try{
  const rider=await Rider.exists({_id:req.riderId,isApproved:true,isActive:true});
  if(!rider)return res.status(403).json({message:"Rider is unavailable."});
  const reason=req.body.reason,note=clean(req.body.note),attempts=Number(req.body.contactAttempts),wait=Number(req.body.waitedMinutes),fee=Number(req.body.deliveryFeeAmount);
  if(!FAILURE_REASONS.includes(reason)||!note||!Number.isInteger(attempts)||attempts<0||attempts>100||!Number.isInteger(wait)||wait<0||wait>1440||!Number.isFinite(fee)||fee<0||Math.abs(fee*100-Math.round(fee*100))>1e-6)return res.status(400).json({message:"Choose a reason and enter accurate contact, waiting, payment and incident details."});
  if(["customer_unavailable","customer_unreachable"].includes(reason)&&(attempts<2||wait<15))return res.status(400).json({message:"Make at least two contact attempts and wait 15 minutes if safe. For safety issues, report unsafe location."});
  const o=await Order.findOne({_id:req.params.id,riderId:req.riderId,status:"out_for_delivery"});
  if(!o)return res.status(409).json({message:"Only an active delivery may be reported."});
  if(fee>o.deliveryFee)return res.status(400).json({message:"Collected delivery fee cannot exceed the quoted fee."});
  const now=new Date();
  const updated=await Order.findOneAndUpdate({_id:o._id,riderId:req.riderId,status:"out_for_delivery",paymentStatus:o.paymentStatus},{$set:{status:"returning_to_vendor",deliveryStarted:false,deliveryFeeCollected:fee===o.deliveryFee,paymentCollection:{deliveryFeeAmount:fee,deliveryFeeMethod:"cash",productPaidToVendor:o.paymentStatus==="confirmed",recordedAt:now,riderId:String(req.riderId)},failedDelivery:{reason,note,contactAttempts:attempts,waitedMinutes:wait,reportedAt:now}},$push:{customerNotifications:{message:"Delivery could not be completed. The rider is arranging a return to the vendor. Mieza will review this incident."}}},{new:true});
  if(!updated)return res.status(409).json({message:"Delivery status changed."});
  await alertIncident(updated,"Unsuccessful delivery","Order #"+String(o._id).slice(-6)+" reported unsuccessful: "+reason.replaceAll("_"," ")+". Coordinate return and review in the dashboard.");
  res.json({message:"Incident recorded. Return to vendor or contact Mieza if return is unsafe or impossible."});
 }catch(e){return fail(res,e);}
});
router.put("/return-arrived/:id",riderAuth,async(req,res)=>{
 try{
  const o=await Order.findOneAndUpdate({_id:req.params.id,riderId:req.riderId,status:"returning_to_vendor","failedDelivery.returnArrivedAt":null},{$set:{"failedDelivery.returnArrivedAt":new Date(),deliveryStarted:false},$push:{customerNotifications:{message:"Rider arrived at the vendor for return. Awaiting vendor confirmation."}}},{new:true});
  if(!o)return res.status(409).json({message:"Return already reported or not assigned to you."});
  await Notification.create({shopId:o.shopId,orderId:o._id,title:"Confirm returned order",message:"Rider arrived with order #"+String(o._id).slice(-6)+". Confirm receipt only after physically receiving it."}).catch(console.error);
  res.json({message:"Arrival recorded. Ask the vendor to confirm receipt."});
 }catch(e){return fail(res,e);}
});
router.put("/confirm-return/:id",vendorAuth,async(req,res)=>{
 try{
  const o=await Order.findOneAndUpdate({_id:req.params.id,shopId:req.shopId,status:"returning_to_vendor","failedDelivery.returnArrivedAt":{$type:"date"}},{$set:{status:"returned_to_vendor","failedDelivery.returnedAt":new Date(),"failedDelivery.disposition":"Vendor confirmed physical receipt",deliveryStarted:false},$push:{customerNotifications:{message:"The vendor confirmed the returned order. Contact Mieza support about any payment or refund."}}},{new:true});
  if(!o)return res.status(409).json({message:"Rider must report return arrival first."});
  res.json({message:"Return confirmed."});
 }catch(e){return fail(res,e);}
});
router.put("/review/:id",adminAuth,role("owner","cofounder"),async(req,res)=>{
 try{
  const decision=req.body.decision,note=clean(req.body.note),disposition=clean(req.body.disposition);
  if(!["customer_fault","no_customer_fault","inconclusive"].includes(decision)||!note)return res.status(400).json({message:"Select a review decision and record findings."});
  const o=await Order.findOne({_id:req.params.id,status:{$in:["returning_to_vendor","returned_to_vendor","delivery_failed"]}});
  if(!o)return res.status(404).json({message:"Incident not found."});
  if(o.status==="returning_to_vendor"&&!disposition)return res.status(400).json({message:"Record what happened to the goods before closing an outstanding return."});
  const phone=normalizePhone(o.customerPhone);
  const restrict=decision==="customer_fault"&&o.payOnDelivery===true&&!!phone&&!!o.customerPhoneVerifiedAt;
  const set={failureReview:{decision,note,reviewedBy:req.admin.id,reviewedAt:new Date(),restricted:restrict}};
  if(phone)set.customerPhone=phone;
  if(o.status==="returning_to_vendor"){set.status="delivery_failed";set["failedDelivery.disposition"]=disposition;set.deliveryStarted=false;}
  const updated=await Order.updateOne({_id:o._id,status:o.status},{$set:set,$push:{customerNotifications:{message:"Mieza reviewed the failed delivery. Contact support about the outcome, payments or future Pay on Delivery access."}}});
  if(!updated.modifiedCount)return res.status(409).json({message:"Return status changed. Refresh before reviewing."});
  res.json({message:restrict?"Reviewed. Pay on Delivery restricted for this phone.":"Incident reviewed."});
 }catch(e){return fail(res,e);}
});
router.put("/lift-restriction/:id",adminAuth,role("owner","cofounder"),async(req,res)=>{
 try{
  const o=await Order.findById(req.params.id).select("customerPhone");
  const phone=normalizePhone(o?.customerPhone);
  if(!phone)return res.status(404).json({message:"Verified phone not found."});
  await Order.updateMany({customerPhone:phone,"failureReview.restricted":true},{$set:{"failureReview.restricted":false,"failureReview.restrictionLiftedAt":new Date(),"failureReview.restrictionLiftedBy":req.admin.id}});
  res.json({message:"Pay on Delivery restriction lifted for this phone."});
 }catch(e){return fail(res,e);}
});
module.exports=router;
