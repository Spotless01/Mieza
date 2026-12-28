const express = require("express");

const router = express.Router();
const {requireOrderAccess,issueOrderAccess,samePhone}=require("../utils/orderAccess");
const {verifiedCheckout}=require("./checkoutVerification");
const {isId,rateLimit}=require("../utils/security");
const {normalizePhone}=require("../utils/checkoutPolicy");
router.post("/:orderId/access",rateLimit({windowMs:600000,max:20}),async(req,res)=>{
  try{
    const id=req.params.orderId, phone=normalizePhone(req.body?.phone);
    if(!isId(id)||!await verifiedCheckout(phone,req.body?.verificationToken))return res.status(403).json({message:"Verify the phone used for this order."});
    const order=await Order.findById(id).select("customerPhone");
    if(!order||!samePhone(order.customerPhone,phone))return res.status(403).json({message:"Unable to verify this order. Check the order reference and phone used."});
    return res.json({accessToken:issueOrderAccess(id)});
  }catch{return res.status(503).json({message:"Unable to verify this order. Please try again."});}
});

const Shop = require("../models/Shop");
const Order =
  require("../models/Order");

router.get(
  "/:orderId",
  requireOrderAccess(),
  async (req, res) => {

    try {

      const order =
        await Order.findById(
          req.params.orderId
        );

      if (!order) {

        return res.status(404).json({
          message:
            "Order not found"
        });

      }

      const shop = order.payOnDelivery && !["returning_to_vendor","returned_to_vendor","delivery_failed","cancelled"].includes(order.status) ? await Shop.findById(order.shopId).select('momoNumber momoName momoNetwork') : null;
      res.json({
        payOnDelivery:order.payOnDelivery, paymentStatus:order.paymentStatus, subtotal:order.subtotal,
        vendorPayment:shop ? {number:shop.momoNumber,name:shop.momoName,network:shop.momoNetwork} : null,

        status:
          order.status,

        notifications:
          order.customerNotifications,

        customer:
          order.customerName,

        createdAt: order.createdAt,
        deliveryFee: order.deliveryFee,
        items: order.items.map(({name,quantity,price})=>({name,quantity,price})),
        total:
          order.totalAmount

      });

    } catch (err) {

      res.status(500).json({
        message:
          err.message
      });

    }

  }
);

module.exports = router;