const riderAuthMiddleware =
require("../middleware/riderAuthMiddleware");

const express =
require("express");

const Order =
require("../models/Order");

const Rider =
require("../models/Rider");

const sendSMS =
require("../config/sms");

const sendEmail =
  require("../config/brevo");

const {FAILURE_REASONS}=require("../utils/checkoutPolicy");
const Notification=require("../models/Notification");
const {notifyAdmins}=require("../services/orderAlertService");
const router =
express.Router();


// ===================================
// AVAILABLE ORDERS
// ===================================

router.get(
"/available",
riderAuthMiddleware,

async (req, res) => {

try {

if(!await Rider.exists({_id:req.riderId,isApproved:true,isActive:true}))return res.status(403).json({message:"Active rider account required"});
const orders =
await Order.find({
  status: "ready_for_pickup",
  acceptedByRider: false
}).select("shopId status createdAt readyForPickupAt distanceKm deliveryFee deliveryCommission riderEarnings")
.populate(
  "shopId",
  "shopName phone shopLocation latitude longitude"
)
.sort({
  createdAt: -1
});

res.json(orders);

}

catch(err) {

console.error("Request failed:", err.name || "Error");

res.status(500).json({
message:
"Server error"
});

}

}
);

// ===================================
// ACCEPT ORDER
// ===================================

router.put(
  "/accept/:orderId",
  riderAuthMiddleware,
  async (req, res) => {

    try {

      const order =
        await Order.findById(req.params.orderId);

      if (!order) {
        return res.status(404).json({
          message: "Order not found"
        });
      }

      if (
        order.acceptedByRider ||
        order.riderId
      ) {
        return res.status(400).json({
          message:
            "This order has already been accepted by another rider"
        });
      }

      if (order.status !== "ready_for_pickup") {
        return res.status(400).json({
          message:
            "Order is not available for pickup"
        });
      }

      const rider =
        await Rider.findById(req.riderId);

      if (!rider || !rider.isApproved || !rider.isActive || !rider.isAvailable) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      order.acceptedByRider = true;
      order.riderId = rider._id;
      order.riderName = rider.fullName;
      order.riderPhone = rider.phone;
      order.status = "assigned_to_rider";

      order.customerNotifications.push({
        message:
          `Your order has been assigned to rider ${rider.fullName}.`
      });

      const accepted=await Order.updateOne({_id:order._id,status:"ready_for_pickup",acceptedByRider:false,riderId:null},{$set:{acceptedByRider:true,riderId:rider._id,riderName:rider.fullName,riderPhone:rider.phone,status:"assigned_to_rider"},$push:{customerNotifications:{message:"Your order has been assigned to a delivery rider."}}});
      if(!accepted.modifiedCount)return res.status(409).json({message:"Another rider has accepted this order."});
      res.json({message:"Order accepted"});

    } catch (err) {

      console.error("Request failed:", err.name || "Error");

      res.status(500).json({
        message: "Server error"
      });

    }

  }
);


// ===================================
// START DELIVERY
// ===================================

router.get('/journey/:orderId', riderAuthMiddleware, async (req,res)=>{
 try { const o=await Order.findById(req.params.orderId).populate('shopId','shopName phone shopLocation latitude longitude');
 if(!o || String(o.riderId)!==String(req.riderId)) return res.status(404).json({message:'Delivery not found'});
 res.json({status:o.status, vendor:o.shopId, customerName:o.customerName,customerPhone:o.customerPhone,customerAddress:o.customerAddress,customerLatitude:o.customerLatitude,customerLongitude:o.customerLongitude,deliveryFee:o.deliveryFee,payOnDelivery:o.payOnDelivery,paymentStatus:o.paymentStatus,subtotal:o.subtotal,failedDelivery:o.failedDelivery,paymentCollection:o.paymentCollection});
 } catch(e){res.status(500).json({message:'Unable to load delivery'});}
});

router.put(
"/start/:orderId",
riderAuthMiddleware,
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

if (!order.riderId || String(order.riderId)!==req.riderId) return res.status(403).json({message:'Unauthorized rider'});
if (order.status==='out_for_delivery') return res.json({message:'Delivery already started'});
if(order.status!=='assigned_to_rider') return res.status(409).json({message:'Order is not assigned for delivery'});
const started=await Order.updateOne({_id:order._id,riderId:req.riderId,status:"assigned_to_rider"},{$set:{status:"out_for_delivery"},$push:{customerNotifications:{message:"Your order is now out for delivery."}}});
if(!started.modifiedCount)return res.status(409).json({message:"Order status changed. Refresh delivery."});

res.json({
message:
"Delivery started"
});

}

catch(err) {

console.error("Request failed:", err.name || "Error");

res.status(500).json({
message:
"Server error"
});

}

}
);


// ===================================
// COMPLETE DELIVERY WITH PIN
// ===================================

router.put(
  "/complete/:orderId",
  riderAuthMiddleware,
  require("../utils/security").rateLimit({windowMs:900000,max:10,key:req=>req.riderId+":"+req.params.orderId}),
  async (req, res) => {

    try {

      const { deliveryPin } = req.body;

      if (!deliveryPin) {
        return res.status(400).json({
          message: "Delivery PIN is required"
        });
      }

      const order =
        await Order.findById(req.params.orderId);

      if (!order) {
        return res.status(404).json({
          message: "Order not found"
        });
      }

      if (
        !order.riderId ||
        order.riderId.toString() !== req.riderId
      ) {
        return res.status(403).json({
          message: "Unauthorized rider"
        });
      }

      if (order.status === "delivered") {
        return res.status(400).json({
          message: "Order already delivered"
        });
      }

      if (!/^\d{6}$/.test(String(deliveryPin).trim()) || !order.deliveryPin || String(order.deliveryPin) !== String(deliveryPin).trim()) {
        return res.status(400).json({
          message: "Incorrect delivery PIN"
        });
      }

      if (order.status !== "out_for_delivery") return res.status(409).json({message:"Start delivery first."});
      if (order.paymentStatus !== "confirmed") return res.status(409).json({message:"Vendor must confirm product payment before completing delivery."});
      const fee=Number(req.body.deliveryFeeAmount);
      if(req.body.deliveryFeeCollected!==true || !Number.isFinite(fee) || Math.round(fee*100)!==Math.round(order.deliveryFee*100))return res.status(400).json({message:"Confirm receipt of the full delivery fee before completing."});
      const now=new Date();
      const record={deliveryFeeAmount:fee,deliveryFeeMethod:"cash",productPaidToVendor:true,recordedAt:now,riderId:String(req.riderId)};
      const done=await Order.updateOne({_id:order._id,riderId:req.riderId,status:"out_for_delivery",paymentStatus:"confirmed"},{$set:{status:"delivered",deliveryFeeCollected:true,paymentCollection:record,deliveryPinVerified:true,deliveryPinVerifiedAt:now,deliveredAt:now,deliveryStarted:false},$push:{customerNotifications:{message:"Your order has been delivered successfully."}}});
      if(!done.modifiedCount)return res.status(409).json({message:"The order status changed. Refresh and try again."});
      /* The database update above is atomic; never save a stale order after failure. */
      order.deliveryPinVerified = true;
      order.deliveryPinVerifiedAt = new Date();
      order.deliveredAt = new Date();

      order.status = "delivered";

      order.customerNotifications.push({
        message: "Your order has been delivered successfully."
      });

      order.deliveryFeeCollected=true;
      order.paymentCollection=record;

        const reviewUrl =
  require("../utils/orderAccess").orderLink("review",order._id);

  // Send review SMS independently

try {

  await sendSMS(
    order.customerPhone,

`MIEZA

Delivery Completed ✅

Thank you for shopping with Mieza.

Please rate the vendor and rider:

${reviewUrl}`
  );

  console.log(
    "Customer review SMS sent."
  );

} catch (smsError) {

  console.log(
    "Customer review SMS failed:",
    smsError.message
  );

}

// Send review email independently

try {

  await sendEmail(
    order.customerEmail,

    "Rate Your Mieza Order",

    `
      <div style="
        max-width:600px;
        margin:0 auto;
        padding:24px;
        font-family:Arial,sans-serif;
        color:#1f2937;
      ">

        <h2 style="color:#0b5cff;">
          Your order has been delivered ✅
        </h2>

        <p>
          Hello ${order.customerName},
        </p>

        <p>
          We hope you received your complete order successfully.
        </p>

        <p>
          Please take a moment to rate the vendor and rider.
          Your feedback helps other customers and helps Mieza improve.
        </p>

        <p style="margin:28px 0;">

          <a
            href="${reviewUrl}"
            style="
              display:inline-block;
              padding:14px 22px;
              border-radius:10px;
              background:#0b5cff;
              color:#ffffff;
              text-decoration:none;
              font-weight:700;
            "
          >
            Rate Your Order
          </a>

        </p>

        <p style="
          color:#6b7280;
          font-size:14px;
        ">
          Order ID: ${order._id}
        </p>

      </div>
    `
  );

  console.log(
    "Customer review email sent."
  );

} catch (emailError) {

  console.log(
    "Customer review email failed:",
    emailError.message
  );

}

res.json({
  message: "Delivery completed successfully"
});

    } catch (err) {

      console.error("Request failed:", err.name || "Error");

      res.status(500).json({
        message: "Server error"
      });

    }

  }
);


// ===================================
// MY ASSIGNED ORDERS
// ===================================

router.get(
"/my-orders/:riderId",
riderAuthMiddleware,

async (req, res) => {

try {

if(String(req.riderId)!==String(req.params.riderId))return res.status(403).json({message:"Unauthorized rider"});
const orders =
await Order.find({
  riderId:
  req.riderId
}).select("-deliveryPin -checkoutId -customerEmail")
.populate(
  "shopId",
  "shopName phone shopLocation latitude longitude"
)
.sort({
  createdAt: -1
});

res.json(orders);

}

catch(err) {

console.error("Request failed:", err.name || "Error");

res.status(500).json({
message:
"Server error"
});

}

}
);


// ===================================
// UPDATE RIDER LIVE LOCATION
// ===================================

router.put(
"/location/:orderId",
riderAuthMiddleware,

async (req, res) => {

try {

const {
latitude,
longitude
} = req.body;

if (
latitude == null ||
longitude == null
) {

return res.status(400).json({
message:
"Coordinates required"
});

}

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

if (
!order.riderId ||
order.riderId.toString() !==
req.riderId
) {

return res.status(403).json({
message:
"Unauthorized rider"
});

}

if (!["assigned_to_rider","out_for_delivery","returning_to_vendor"].includes(order.status)) return res.status(409).json({message:"Delivery is not active"});
order.riderLatitude =
latitude;

order.riderLongitude =
longitude;

if(order.status === "out_for_delivery") order.deliveryStarted = true;

await order.save();

res.json({
success: true,
message:
"Rider location updated"
});

}

catch(err) {

console.error("Request failed:", err.name || "Error");

res.status(500).json({
message:
"Server error"
});

}

}
);

// ===================================
// RIDER EARNINGS SUMMARY
// ===================================

router.get(
"/earnings/:riderId",
riderAuthMiddleware,
async (req, res) => {
if(String(req.riderId)!==String(req.params.riderId))return res.status(403).json({message:"Unauthorized rider"});

try {

const orders =
await Order.find({
  riderId: req.riderId,
  status: "delivered"
});

const now =
new Date();

const startOfToday =
new Date(
  now.getFullYear(),
  now.getMonth(),
  now.getDate()
);

const startOfWeek =
new Date(startOfToday);

startOfWeek.setDate(
  startOfToday.getDate() - startOfToday.getDay()
);

const startOfMonth =
new Date(
  now.getFullYear(),
  now.getMonth(),
  1
);

const sumRiderEarnings = list =>
  list.reduce(
    (sum, order) =>
      sum + (order.riderEarnings || 0),
    0
  );

const sumDeliveryFees = list =>
  list.reduce(
    (sum, order) =>
      sum + (order.deliveryFee || 0),
    0
  );

const sumMiezaCommission = list =>
  list.reduce(
    (sum, order) =>
      sum + (order.deliveryCommission || 0),
    0
  );

const todayOrders =
orders.filter(order =>
  new Date(order.updatedAt) >= startOfToday
);

const weekOrders =
orders.filter(order =>
  new Date(order.updatedAt) >= startOfWeek
);

const monthOrders =
orders.filter(order =>
  new Date(order.updatedAt) >= startOfMonth
);

const unpaidCommissionOrders =
  orders.filter(order =>
    order.riderCommissionStatus !== "paid"
  );

const paidCommissionOrders =
  orders.filter(order =>
    order.riderCommissionStatus === "paid"
  );

const commissionOwed =
  unpaidCommissionOrders.reduce(
    (sum, order) =>
      sum +
      Number(order.deliveryCommission || 0),
    0
  );

const commissionPaid =
  paidCommissionOrders.reduce(
    (sum, order) =>
      sum +
      Number(order.deliveryCommission || 0),
    0
  );

const totalCommissionAccrued =
  orders.reduce(
    (sum, order) =>
      sum +
      Number(order.deliveryCommission || 0),
    0
  );

res.json({

  todayEarnings:
    sumRiderEarnings(todayOrders),

  weekEarnings:
    sumRiderEarnings(weekOrders),

  monthEarnings:
    sumRiderEarnings(monthOrders),

  commissionOwed,

  commissionPaid,

  totalDeliveryFees:
    sumDeliveryFees(orders),

  totalCommissionAccrued

});

}

catch(err) {

console.error("Request failed:", err.name || "Error");

res.status(500).json({
  message: "Server error"
});

}

}
);

module.exports =
router;