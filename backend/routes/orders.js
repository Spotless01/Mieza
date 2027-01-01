const authMiddleware =
  require("../middleware/authMiddleware");

const express = require("express");
const router = express.Router();

const Order = require("../models/Order");
const Admin = require("../models/Admin");
const Shop = require("../models/Shop");
const Notification =
require("../models/Notification");
const sendEmail =
  require("../config/brevo");

  const calculateDistance =
require("../utils/distance");

const sendSMS =
require("../config/sms");

const Rider = require("../models/Rider");

const Settings =
require("../models/Settings");

// Payment references are lookup aids supplied by the customer/browser, never
// proof that funds have been received. Treat them as bounded plain text.
function validOptionalReference(value) {
  return value===undefined || (typeof value==="string" && value.length<=200 && !/[<>\x00-\x1f\x7f]/.test(value));
}
const emailText=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function generateDeliveryPin() {
  return require("node:crypto").randomInt(100000,1000000).toString();
}

// ====================================
// 🛒 CREATE ORDER
// ====================================

const {normalizePhone,podEligible,foodCategory,TERMS_VERSION,failed,terminal}=require("../utils/checkoutPolicy");
const {verifiedCheckout}=require("./checkoutVerification");
const {requireOrderAccess,issueOrderAccess,orderLink}=require("../utils/orderAccess");
const isOperatingDay = require("../utils/availability");
router.post("/", async (req, res) => {

  try {

    const phone=normalizePhone(req.body.customerPhone);
    const checkoutId=await verifiedCheckout(phone,req.body.verificationToken);
    if(!checkoutId) return res.status(403).json({message:"Verify your phone number by SMS before placing your order."});
    if(req.body.customerTermsAccepted!==true || req.body.termsVersion!==TERMS_VERSION || req.body.orderConfirmed!==true) return res.status(400).json({message:"Accept the customer terms and confirm your order."});
    const {isId,validText}=require("../utils/security");
    if(!isId(req.body.shopId)||!validText(req.body.customerName,120)||!validText(req.body.customerAddress,500)||/[<>\x00-\x1f\x7f]/.test(req.body.customerAddress)||
      (req.body.customerEmail!==undefined&&(typeof req.body.customerEmail!=="string"||req.body.customerEmail.length>254))||
      !validOptionalReference(req.body.paymentReference)||!validOptionalReference(req.body.paymentInstructionReference)||
      (req.body.vendorPaymentDeclared!==undefined&&typeof req.body.vendorPaymentDeclared!=="boolean")||
      !Array.isArray(req.body.items)||req.body.items.length<1||req.body.items.length>100||
      req.body.items.some(item=>!item||!isId(item.productId)))return res.status(400).json({message:"Check your order information and try again."});
    if(!require("../utils/coordinates").coordinates(req.body.customerLatitude,req.body.customerLongitude))return res.status(400).json({message:"Confirm valid delivery coordinates."});
    const prior=await Order.findOne({checkoutId,shopId:req.body.shopId});
    if(prior)return res.status(200).json({_id:prior._id,message:"Order already submitted",accessToken:issueOrderAccess(prior._id)});
    const podRequested=req.body.payOnDelivery===true;
    if(podRequested && (req.body.podTermsAccepted!==true || await Order.exists({customerPhone:phone,"failureReview.restricted":true}))) return res.status(409).json({message:"Pay on Delivery is restricted or its terms have not been accepted. Choose Pay Now or contact support."});

    let subtotal = 0;

const settings =
  await Settings.findOne();

const vendorCommissionRate =
  settings?.vendorCommissionRate ?? 10;

const shop =
await Shop.findById(
  req.body.shopId
);

if (!shop) {

  return res.status(404).json({
    message: "Shop not found"
  });

}

if ((shop.country || "GH") !== "GH" || (shop.currency || "GHS") !== "GHS" || (req.body.country && req.body.country !== "GH") || (req.body.currency && req.body.currency !== "GHS")) return res.status(409).json({message:"Checkout is currently available in Ghana only."});
if (!shop.isApproved || !shop.isActive || !isOperatingDay(shop.openingHours)) return res.status(409).json({message:"This shop is unavailable today."});
if (!Array.isArray(req.body.items) || !req.body.items.length) return res.status(400).json({message:"No products selected."});
for (const item of req.body.items) {
  const product = shop.products.id(item.productId);
  if (!product || product.inStock === false) return res.status(409).json({message:"A product is no longer available. Please update your cart."});
  if(podRequested && !podEligible(product))return res.status(409).json({message:product.name+" requires advance payment. Choose Pay Now."});
  item.nonReturnable=product.nonReturnable!==false || foodCategory(product.category);
  const amount = Number(item.price), qty = Number(item.quantity), base = Number(product.price);
  const flexible = item.customPrice === true;
  if (!Number.isInteger(qty) || qty < 1 || qty > 100 || !Number.isFinite(amount) || amount <= 0 || amount > 1000000 || Math.abs(amount*100-Math.round(amount*100)) > 1e-6 || (flexible ? !product.customPriceEnabled || amount < base : amount !== base)) return res.status(400).json({message:"Invalid product amount or quantity. Refresh your cart."});
  item.name = product.name; item.price = amount; item.quantity = qty; item.customPrice = flexible; item.image = product.images?.[0] || product.image || "";
  subtotal += Math.round(amount * 100) * qty;

}
subtotal /= 100;
if (Math.abs(Number(req.body.subtotal) - subtotal) > 0.005 || !Number.isFinite(Number(req.body.subtotal))) return res.status(409).json({message:"Order subtotal changed. Refresh your cart."});
const distanceKm =
  calculateDistance(

    shop.latitude,
    shop.longitude,

    req.body.customerLatitude,
    req.body.customerLongitude
  );

let quote;
const deliveryQuoteToken = String(req.body.deliveryQuoteToken || "").trim();
try {
  if (!deliveryQuoteToken) throw new Error("missing_delivery_quote");
  quote = require("jsonwebtoken").verify(deliveryQuoteToken, require("../utils/checkoutPolicy").quoteSecret());
} catch {
  return res.status(409).json({
    code: "DELIVERY_QUOTE_INVALID",
    message: deliveryQuoteToken
      ? "Your delivery fee quote has expired. Please refresh the delivery fee and review your order total."
      : "Your delivery fee quote is missing. Please refresh the delivery fee before placing your order."
  });
}
if (quote.purpose !== "delivery_quote" || quote.shopId !== String(shop._id) || quote.lat !== Number(req.body.customerLatitude) || quote.lng !== Number(req.body.customerLongitude) || quote.fee !== Number(req.body.deliveryFee)) {
  return res.status(409).json({
    code: "DELIVERY_QUOTE_MISMATCH",
    message: "Your delivery fee quote no longer matches your selected location or order total. Please refresh the delivery fee and review your order total."
  });
}
const deliveryFee=quote.fee;
const deliveryCommission =
  Number(
    (deliveryFee * ((settings?.riderCommissionRate ?? 10)/100)).toFixed(2)
  );

const riderEarnings =
  Number(
    (deliveryFee - deliveryCommission).toFixed(2)
  );

const estimatedDeliveryMinutes =
  Math.round(distanceKm * 3);

const commissionRevenue =
  Number(
    (
      subtotal *
      (vendorCommissionRate / 100)
    ).toFixed(2)
  );

const vendorRevenue =
  Number(
    (subtotal - commissionRevenue).toFixed(2)
  );

const totalAmount =
  subtotal + deliveryFee;

const deliveryPin =
  generateDeliveryPin();

if(!Number.isFinite(deliveryFee)||deliveryFee<0||deliveryFee>1000000)return res.status(400).json({message:"Invalid delivery fee. Calculate your location again."});
const expectedMethod=shop.payoutMethod==="bank"?"vendor_direct_bank":"vendor_direct_momo";
if(req.body.paymentMethod!==expectedMethod)return res.status(409).json({message:"Vendor payment method changed. Refresh checkout."});
const pod = podRequested;
if (pod && (process.env.ENABLE_PAY_ON_DELIVERY === "false" || expectedMethod !== "vendor_direct_momo" || shop.payoutMethod !== "momo" || !shop.momoNumber || !shop.momoName || !shop.momoNetwork)) return res.status(409).json({message:"Pay on delivery is unavailable for this order."});
const paymentReference=pod?"":(req.body.paymentReference||"").trim();
const paymentInstructionReference=(req.body.paymentInstructionReference||"").trim();
// A bank-transfer reference remains mandatory. For MoMo, the existing
// customer payment checkbox now serves as an explicit declaration; no ID
// is required. Keep older clients with a supplied reference compatible.
// Neither a declaration nor a reference can confirm receipt or unlock delivery.
const vendorPaymentDeclared=!pod&&req.body.vendorPaymentDeclared===true;
if(!pod){
  if(expectedMethod==="vendor_direct_bank"&&!paymentReference)
    return res.status(400).json({message:"Enter the bank transaction ID."});
  if(req.body.vendorPaymentDeclared===false||(!vendorPaymentDeclared&&!paymentReference))
    return res.status(400).json({message:"Confirm that you have paid the vendor before placing your order."});
}
const order = new Order({

  customerName: req.body.customerName, customerPhone: phone, customerEmail: req.body.customerEmail, customerAddress: req.body.customerAddress,
  customerLatitude: req.body.customerLatitude, customerLongitude: req.body.customerLongitude, shopId: shop._id, items: req.body.items,
  paymentMethod: expectedMethod, paymentReference, paymentInstructionReference,
  customerPaymentDeclaredAt: vendorPaymentDeclared?new Date():undefined,
  checkoutId,customerPhoneVerifiedAt:new Date(), customerTermsVersion:TERMS_VERSION, customerTermsAcceptedAt:new Date(),customerOrderConfirmedAt:new Date(),podTermsAcceptedAt:pod?new Date():undefined,
  payOnDelivery: pod, paymentStatus: pod ? "awaiting_customer_payment" : "awaiting_vendor_confirmation", status: pod ? "processing" : "awaiting_vendor_confirmation",
  country: "GH",
  currency: "GHS",
  subtotal,
  totalAmount,

  commissionRevenue,

  distanceKm,

  estimatedDeliveryMinutes,

  deliveryFee,

deliveryCommission,

riderEarnings,

vendorRevenue,

deliveryPin,
deliveryPinVerified: false,

  settlementStatus:
  "pending",

  customerNotifications: [
    {
      message:
        pod ? "Order placed. Pay the vendor by MoMo when the rider arrives." : "Order placed successfully."
    }
  ]

});

    try { await order.save(); } catch(e) { if(e.code===11000){const existing=await Order.findOne({checkoutId,shopId:shop._id});if(existing)return res.json({_id:existing._id,message:"Order already submitted",accessToken:issueOrderAccess(existing._id)});}throw e;}

const trackingId =
  order._id.toString();

const customerNumber =
  order.customerPhone;

// ======================================
// SEND SMS
// ======================================

try {

  console.log(
    "Sending customer SMS..."
  );

  await sendSMS(
    customerNumber,

`MIEZA

Order Submitted ✅

${pod ? "Pay the vendor when the rider arrives." : "The vendor must confirm your product payment before preparing your order."}

Tracking ID:
${trackingId}

Delivery PIN:
${deliveryPin}

Only give this PIN to the rider AFTER receiving your complete order.

Track your order:
${orderLink("track-order",trackingId)}

Thank you for shopping with Mieza.`
  );

  console.log(
    "Customer SMS sent."
  );

} catch (err) {

  console.log(
    "Customer SMS failed:",
    err.name || "Error"
  );

}

// ======================================
// SEND EMAIL
// ======================================

try {

  console.log(
    "Sending customer email..."
  );

  await sendEmail(

    order.customerEmail,

    "Your Mieza Delivery PIN",

    `
    <h2>Mieza Order Submitted ✅</h2>

    <p>Hello ${emailText(order.customerName)},</p>

    <p>Your order has been received successfully. ${pod ? "Pay the vendor when the rider arrives." : "The vendor must confirm your product payment before preparing your order."}</p>

    <p><strong>Tracking ID:</strong>
    ${trackingId}</p>

    <div style="
      margin:20px 0;
      padding:18px;
      background:#f3f6fb;
      border-radius:12px;
      text-align:center;
    ">

      <p style="
        margin:0;
        font-size:14px;
      ">
        Your Delivery Verification PIN
      </p>

      <h1 style="
        margin:10px 0;
        letter-spacing:4px;
        color:#0b5cff;
      ">
        ${deliveryPin}
      </h1>

    </div>

    <p>
      Only give this PIN to the rider
      <strong>after receiving your complete order.</strong>
    </p>

    <p>

      Track your order:

      <br>

      <a href="${orderLink("track-order",trackingId)}">

        Track My Order

      </a>

    </p>

    <p>
      Thank you for shopping with Mieza.
    </p>
    `
  );

  console.log(
    "Customer email sent."
  );

} catch (err) {

  console.log(
    "Customer email failed:",
    err.name || "Error"
  );

}


    if (shop) {
      await Notification.create({

  shopId: shop._id,

  orderId: order._id,

  title: "New Order Received",

  message:
    `${req.body.customerName}
     placed an order worth
     GH₵ ${totalAmount}`

});

await Notification.create({

  shopId: null,
  orderId: order._id,
  title: "New Marketplace Order",

  message:
    `${shop.shopName}
     received an order
     worth GH₵ ${totalAmount}`

});


  const productsList =
    req.body.items
      .map(
        item =>
          `${item.name} x ${item.quantity}`
      )
      .join("\n");


      // =====================
// VENDOR SMS
// =====================

try {

  await sendSMS(
    shop.phone,

`MIEZA VENDOR

New order received ✅

Customer:
${req.body.customerName}

Order:
#${order._id.toString().slice(-6)}

Product amount:
GH₵${subtotal.toFixed(2)}

${order.paymentReference ? "Customer transaction ID: "+order.paymentReference+"\n" : ""}
${order.paymentInstructionReference ? "Mieza reference: "+order.paymentInstructionReference+"\n" : ""}
${pod ? "PAY ON DELIVERY: Prepare the order now. Confirm MoMo payment when the rider arrives at the customer." : "Payment awaiting confirmation. Check your account for the exact amount and ensure the receipt is not for another order before confirming and preparing this order."}`
  );

  console.log(
    `Vendor SMS sent`
  );

} catch (smsError) {

  console.log(
    "Vendor SMS failed:",
    smsError.name || "Error"
  );

}

// =====================
// VENDOR EMAIL
// =====================

try {

  await sendEmail(
    shop.email,
    "New Order Received - Mieza",

    `
      <h2>New Order Received</h2>

      <p>
        ${pod ? "A customer placed a pay-on-delivery order. Prepare it before payment." : "A customer has submitted an advance-payment order. Payment receipt has not yet been verified."}
      </p>

      <p>
        <strong>Order ID:</strong>
        ${order._id}
      </p>

      <p>
        <strong>Customer:</strong>
        ${emailText(req.body.customerName)}
      </p>

      <p>
        <strong>Phone:</strong>
        ${emailText(phone)}
      </p>

      <p>
        <strong>Address:</strong>
        ${emailText(req.body.customerAddress)}
      </p>

      <p>
        <strong>Products:</strong>
      </p>

      <pre>${emailText(productsList)}</pre>

      <p>
        <strong>${pod ? "Product amount due on delivery:" : "Product amount to verify:"}</strong>
        GH₵${subtotal.toFixed(2)}
      </p>

      ${order.paymentReference ? `<p><strong>Customer transaction ID:</strong> ${emailText(order.paymentReference)}</p>` : ""}
      ${order.paymentInstructionReference ? `<p><strong>Mieza payment reference:</strong> ${emailText(order.paymentInstructionReference)}</p>` : ""}
      ${!pod && expectedMethod==="vendor_direct_momo" && !order.paymentReference ? "<p>MoMo checkout does not require a transaction ID. Match the actual payment in your account to this order.</p>" : ""}

      <p>
        ${pod ? "Prepare the order and mark it ready for pickup. Confirm MoMo payment only when received during delivery." : "Check your MoMo or bank account for the exact amount and ensure that receipt is not already used for another order. Confirm or reject payment in your dashboard."}
      </p>

      <p>
        <a href="https://miezadelivery.com/shop-login.html">
          Open Vendor Dashboard
        </a>
      </p>
    `
  );

  console.log(
    `Vendor email sent`
  );

} catch (mailError) {

  console.log(
    "Vendor email failed:",
    mailError.name || "Error"
  );

}

  // =====================
  // FOUNDER, CO-FOUNDER & STAFF ALERTS
  // =====================

  try {
    const admins = await Admin.find({
      isActive: true,
      role: { $in: ["owner", "cofounder", "staff"] }
    }).select("name email phone role");

    const adminSubject = `New Mieza Order - ${shop.shopName}`;
    const adminText = `MIEZA NEW ORDER ALERT

Shop: ${shop.shopName}
Customer: ${req.body.customerName}
Phone: ${req.body.customerPhone}
Address: ${req.body.customerAddress}
Products:
${productsList}

Order ID: ${order._id}
Total: GH₵ ${Number(totalAmount).toFixed(2)}

Open the Mieza admin dashboard to review.`;

    const adminHtml = `
      <h2>New Mieza Order Alert</h2>
      <p>A new order has been placed on Mieza.</p>
      <p><strong>Shop:</strong> ${emailText(shop.shopName)}</p>
      <p><strong>Customer:</strong> ${emailText(req.body.customerName)}</p>
      <p><strong>Phone:</strong> ${emailText(phone)}</p>
      <p><strong>Address:</strong> ${emailText(req.body.customerAddress)}</p>
      <p><strong>Products:</strong></p>
      <pre>${emailText(productsList)}</pre>
      <p><strong>Order ID:</strong> ${order._id}</p>
      <p><strong>Total:</strong> GH₵ ${Number(totalAmount).toFixed(2)}</p>
      <p><a href="https://miezadelivery.com/admin-login.html">Open Mieza Admin Dashboard</a></p>
    `;

    const notificationTasks = [];
    const notifiedEmails = new Set();

    for (const admin of admins) {
      if (admin.email && !notifiedEmails.has(admin.email.toLowerCase())) {
        notifiedEmails.add(admin.email.toLowerCase());
        notificationTasks.push(
          sendEmail(admin.email, adminSubject, adminHtml)
            .then(() => console.log(`New order email sent to administrator`))
            .catch(error => console.error(`New order email failed:`, error.name || "Error"))
        );
      }

      if (admin.phone) {
        notificationTasks.push(
          sendSMS(admin.phone, adminText)
            .then(() => console.log(`New order SMS sent to administrator`))
            .catch(error => console.error(`New order SMS failed:`, error.name || "Error"))
        );
      }
    }

    // Preserve the legacy founder notification if ADMIN_EMAIL is not already
    // represented by an active owner account in the Admin collection.
    const legacyAdminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const ownerEmailExists = admins.some(
      admin => admin.role === "owner" &&
        String(admin.email || "").trim().toLowerCase() === legacyAdminEmail
    );
    if (legacyAdminEmail && !ownerEmailExists && !notifiedEmails.has(legacyAdminEmail)) {
      notificationTasks.push(
        sendEmail(legacyAdminEmail, adminSubject, adminHtml)
          .then(() => console.log(`Legacy founder order email sent`))
          .catch(error => console.error(`Legacy founder order email failed:`, error.name || "Error"))
      );
    }

    const notificationResults = await Promise.allSettled(notificationTasks);
    console.log(
      `Admin order alerts: ${notificationTasks.length} attempted, ` +
      `${notificationResults.filter(result => result.status === "rejected").length} rejected.`
    );
  } catch (adminNotificationError) {
    console.error("Unable to prepare admin order notifications:", adminNotificationError.name || "Error");
  }

}

    res.status(201).json({_id:order._id,status:order.status,accessToken:issueOrderAccess(order._id)});

  } catch (err) {

    console.error("Request failed:", err.name || "Error");

    res.status(500).json({
      message: "Unable to complete request."
    });
  }
});


// ====================================
// 🛍️ GET SHOP ORDERS
// ====================================

router.get(
  "/shop",
  authMiddleware,
  async (req, res) => {

    try {

      const orders = await Order.find({
        shopId: req.shopId
      }).select("-deliveryPin -checkoutId").sort({ createdAt: -1 });

      res.json(orders);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });
    }
  }
);

// ====================================
// UPDATE RIDER LOCATION
// ====================================

router.put(
  "/:orderId/location",
  authMiddleware,
  async (req, res) => {

       if (
  req.body.latitude == null ||
  req.body.longitude == null
) {
  return res.status(400).json({
    message: "Coordinates required"
  });
}

    try {

      const order =
      await Order.findById(
        req.params.orderId
      );

      if (
  order.shopId.toString() !==
  req.shopId
) {
  return res.status(403).json({
    message: "Unauthorized"
  });
}

      if (!order) {

        return res.status(404).json({
          message: "Order not found"
        });

      }

      order.riderLatitude =
      req.body.latitude;

      order.riderLongitude =
      req.body.longitude;

      order.deliveryStarted = true;

      await order.save();

      res.json({
        success: true
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// LIVE TRACKING DATA
// ====================================

router.get(
  "/tracking/live/:orderId",
  requireOrderAccess(),
  async (req, res) => {

    try {

      const order =
      await Order.findById(
        req.params.orderId
      );

      if (!order) {

        return res.status(404).json({
          message: "Order not found"
        });

      }

      if(terminal.includes(order.status)||order.status==="returning_to_vendor")return res.json({status:order.status});
      const shop =
await Shop.findById(
  order.shopId
);

      if (!shop) {

  return res.status(404).json({
    message: "Shop not found"
  });

}

if (
  shop.latitude == null ||
  shop.longitude == null
) {
  return res.status(400).json({
    message: "Shop location not set"
  });
}

      res.json({

        shopLatitude:
          shop.latitude,

        shopLongitude:
          shop.longitude,

        customerLatitude:
          order.customerLatitude,

        customerLongitude:
          order.customerLongitude,

        riderLatitude:
          order.riderLatitude,

        riderLongitude:
          order.riderLongitude,

        status:
          order.status

      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// CONFIRM OR REJECT CUSTOMER PAYMENT
// ====================================

router.put(
  "/:orderId/payment-confirmation",
  authMiddleware,
  async (req, res) => {

    try {

      const { action } = req.body;

      if (
        action !== "confirm" &&
        action !== "reject"
      ) {
        return res.status(400).json({
          message: "Action must be confirm or reject"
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
        order.shopId.toString() !==
        req.shopId
      ) {
        return res.status(403).json({
          message: "Unauthorized"
        });
      }

      if (order.paymentStatus === "confirmed") {
        return res.status(400).json({
          message: "This payment has already been confirmed"
        });
      }

      if (
        order.status === "delivered" ||
        order.status === "cancelled"
      ) {
        return res.status(400).json({
          message: "This order can no longer be updated"
        });
      }

      if (failed.includes(order.status)) return res.status(409).json({message:"This delivery is under review. Contact Mieza support."});
      if (order.payOnDelivery && (action !== "confirm" || order.status !== "out_for_delivery")) return res.status(409).json({message:"Confirm pay-on-delivery payment only when the rider is delivering the order."});
      if (action === "confirm") {

        const paidAt=new Date();
        const confirmed=await Order.updateOne({_id:order._id,status:order.status,paymentStatus:order.paymentStatus},{$set:{paymentStatus:"confirmed",vendorPaymentConfirmedAt:paidAt,...(!order.payOnDelivery?{status:"processing"}:{})}});
        if(!confirmed.modifiedCount)return res.status(409).json({message:"Order changed. Refresh before confirming payment."});
        order.paymentStatus = "confirmed";
        order.vendorPaymentConfirmedAt = paidAt;

        if (!order.payOnDelivery) order.status = "processing";
        order.unmarkModified("status");order.unmarkModified("paymentStatus");order.unmarkModified("vendorPaymentConfirmedAt");

        order.customerNotifications.push({
          message:
            order.payOnDelivery ? "The vendor confirmed your payment. You may now complete delivery with your PIN." : "The vendor confirmed your payment and is preparing your order."
        });

        await order.save();

        try {

          await sendSMS(
            order.customerPhone,
`MIEZA

Payment Confirmed ✅

${order.payOnDelivery ? "The vendor confirmed your payment. Complete delivery with your PIN." : "The vendor has confirmed your payment and is preparing your order."}

Order:
#${order._id.toString().slice(-6)}

Thank you for using Mieza.`
          );

        } catch (smsErr) {

          console.log(
            "Payment confirmation SMS failed:",
            smsErr.message
          );

        }

        try {

          await sendEmail(
            order.customerEmail,
            "Payment Confirmed - Mieza",
            `
              <h2>Payment Confirmed ✅</h2>

              <p>Hello ${emailText(order.customerName)},</p>

              <p>
                The vendor has confirmed receiving your payment.
              </p>

              <p>
                Your order is now being prepared.
              </p>

              <p>
                <strong>Order ID:</strong>
                ${order._id}
              </p>

              <p>Thank you for using Mieza.</p>
            `
          );

        } catch (mailErr) {

          console.log(
            "Payment confirmation email failed:",
            mailErr.message
          );

        }

        return res.json({
          message: "Customer payment confirmed",
          order
        });

      }

      order.paymentStatus = "rejected";
      order.status = "cancelled";

      order.customerNotifications.push({
        message:
          "The vendor could not confirm your payment. Please check the transaction details and contact the vendor or Mieza support."
      });

      await order.save();

      try {

        await sendSMS(
          order.customerPhone,
`MIEZA

Payment Could Not Be Confirmed

The vendor could not verify your payment for order #${order._id.toString().slice(-6)}.

Please check your transaction details and contact the vendor or Mieza support.`
        );

      } catch (smsErr) {

        console.log(
          "Payment rejection SMS failed:",
          smsErr.message
        );

      }

      try {

        await sendEmail(
          order.customerEmail,
          "Payment Could Not Be Confirmed - Mieza",
          `
            <h2>Payment Could Not Be Confirmed</h2>

            <p>Hello ${emailText(order.customerName)},</p>

            <p>
              The vendor could not verify the payment for your order.
            </p>

            <p>
              <strong>Order ID:</strong>
              ${order._id}
            </p>

            <p>
              Please check your transaction details and contact the vendor or Mieza support.
            </p>
          `
        );

      } catch (mailErr) {

        console.log(
          "Payment rejection email failed:",
          mailErr.message
        );

      }

      return res.json({
        message:
          "Customer payment rejected and order cancelled",
        order
      });

    } catch (err) {

      console.log(
        "Payment confirmation error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to update payment confirmation"
      });

    }

  }
);

// ====================================
// 🔄 Update Order Status
// ====================================

router.put(
  "/:orderId",
  authMiddleware,
  async (req, res) => {

    try {

      const order = await Order.findById(
        req.params.orderId
      );

      if (!order) {
        return res.status(404).json({
          message: "Order not found"
        });
      }

      // Security check
      if (
        order.shopId.toString() !==
        req.shopId
      ) {
        return res.status(403).json({
          message: "Unauthorized"
        });
      }

      if (
  !order.payOnDelivery && order.paymentStatus !== "confirmed" &&
  (
    req.body.status === "processing" ||
    req.body.status === "ready_for_pickup"
  )
) {
  return res.status(400).json({
    message:
      "Confirm the customer's payment before preparing this order."
  });
}

      const newStatus =
  req.body.status;

const allowedStatuses = [

  "processing",

  "ready_for_pickup",

  "cancelled"

];

if (
  !allowedStatuses.includes(
    newStatus
  )
) {

  return res.status(400).json({
    message:
    "Invalid status"
  });

}

if (failed.includes(order.status) || terminal.includes(order.status) || ["assigned_to_rider","out_for_delivery"].includes(order.status))return res.status(409).json({message:"This order can no longer be changed here."});
if (order.payOnDelivery && !({processing:['ready_for_pickup','cancelled'],awaiting_vendor_confirmation:['processing','cancelled'],ready_for_pickup:['cancelled']}[order.status] || []).includes(newStatus)) return res.status(409).json({message:'Invalid pay-on-delivery status transition.'});
const previousStatus = order.status;

const setStatus={status:newStatus};
if(newStatus==="ready_for_pickup"&&previousStatus!==newStatus)Object.assign(setStatus,{readyForPickupAt:new Date(),riderReminderAt:null,riderEscalatedAt:null,adminReadyAlertAt:null});
const changed=await Order.updateOne({_id:order._id,status:previousStatus},{$set:setStatus});
if(!changed.matchedCount)return res.status(409).json({message:"Order status changed. Refresh before updating."});
Object.assign(order,setStatus);
for(const key of Object.keys(setStatus))order.unmarkModified(key);

if (
  newStatus === "ready_for_pickup" &&
  previousStatus !== "ready_for_pickup"
) {

  console.log(
    `Order ${order._id} ready for pickup`
  );

  try {

    const riders =
      await Rider.find({
        isApproved: true,
        isActive: true,
        isAvailable: true
      });

    const shop =
      await Shop.findById(order.shopId);

    const riderNotificationResults =
  await Promise.allSettled(

    riders.map(async rider => {

      const notificationResults =
        await Promise.allSettled([

          sendSMS(
            rider.phone,

`MIEZA DELIVERY

New order available for pickup.

Shop:
${shop?.shopName || "Mieza vendor"}

Order:
#${order._id.toString().slice(-6)}

Delivery fee:
GH₵${Number(order.deliveryFee || 0).toFixed(2)}

Your earnings:
GH₵${Number(order.riderEarnings || 0).toFixed(2)}

Log in to your rider dashboard to accept.`
          ),

          sendEmail(
            rider.email,
            "New Delivery Available - Mieza",

            `
              <h2>New Delivery Available 🚚</h2>

              <p>Hello ${rider.fullName},</p>

              <p>
                A new order is ready for pickup.
              </p>

              <p>
                <strong>Shop:</strong>
                ${shop?.shopName || "Mieza vendor"}
              </p>

              <p>
                <strong>Order:</strong>
                #${order._id.toString().slice(-6)}
              </p>

              <p>
                <strong>Delivery fee:</strong>
                GH₵${Number(order.deliveryFee || 0).toFixed(2)}
              </p>

              <p>
                <strong>Your earnings:</strong>
                GH₵${Number(order.riderEarnings || 0).toFixed(2)}
              </p>

              <p>
                Log in to your rider dashboard to accept the delivery.
              </p>

              <p>
                <a href="https://miezadelivery.com/rider-login.html">
                  Open Rider Dashboard
                </a>
              </p>
            `
          )

        ]);

      const smsResult =
        notificationResults[0];

      const emailResult =
        notificationResults[1];

      if (smsResult.status === "rejected") {
        console.log(
          `Rider SMS failed for ${rider.fullName}:`,
          smsResult.reason?.message ||
          smsResult.reason
        );
      } else {
        console.log(
          `Rider SMS sent to ${rider.fullName}`
        );
      }

      if (emailResult.status === "rejected") {
        console.log(
          `Rider email failed for ${rider.fullName}:`,
          emailResult.reason?.message ||
          emailResult.reason
        );
      } else {
        console.log(
          `Rider email sent to ${rider.fullName}`
        );
      }

    })

  );

const failedRiderNotifications =
  riderNotificationResults.filter(
    result => result.status === "rejected"
  );

console.log(
  `Rider notifications processed for ${riders.length} riders`
);

if (failedRiderNotifications.length) {
  console.log(
    `${failedRiderNotifications.length} rider notification task(s) failed unexpectedly`
  );
}

console.log(
  `Rider SMS/email alerts sent to ${riders.length} riders`
);

  } catch (smsErr) {

    console.log(
      "Rider SMS notification failed:",
      smsErr.message
    );

  }

}

order.customerNotifications.push({

  message:
    `Your order is now ${newStatus}`

});
      await order.save();

    try {

  await sendEmail(

    order.customerEmail,

    `Order Update - ${newStatus}`,

    `
    <h2>Mieza Order Update</h2>

    <p>Hello ${emailText(order.customerName)},</p>

    <p>Your order status has changed.</p>

    <p>
      <strong>Status:</strong>
      ${newStatus}
    </p>

    <p>
      Order ID:
      ${order._id}
    </p>

    <p>
      Thank you for using Mieza.
    </p>
    `
  );

} catch (mailError) {

  console.log(
    "Customer email failed:",
    mailError
  );

}

      res.json(order);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });
    }
  }
);


// ====================================
// VENDOR SALES + COMMISSION SUMMARY
// ====================================

router.get(
  "/earnings/summary",
  authMiddleware,
  async (req, res) => {

    try {

      const orders =
        await Order.find({
          shopId: req.shopId,

          // Only successfully completed orders
          // should create final commission obligations.
          status: "delivered",

          paymentStatus: "confirmed"
        });

      const now =
        new Date();

      const startOfToday =
        new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate()
        );

      const startOfMonth =
        new Date(
          now.getFullYear(),
          now.getMonth(),
          1
        );

      const getCompletedDate = order =>
        order.deliveredAt ||
        order.updatedAt ||
        order.createdAt;

      const todayOrders =
        orders.filter(order =>
          new Date(
            getCompletedDate(order)
          ) >= startOfToday
        );

      const monthOrders =
        orders.filter(order =>
          new Date(
            getCompletedDate(order)
          ) >= startOfMonth
        );

      const sumProductSales = list =>
        list.reduce(
          (sum, order) =>
            sum +
            Number(order.subtotal || 0),
          0
        );

      const unpaidCommissionOrders =
        orders.filter(order =>
          order.vendorCommissionStatus !== "paid"
        );

      const paidCommissionOrders =
        orders.filter(order =>
          order.vendorCommissionStatus === "paid"
        );

      const commissionOwed =
        unpaidCommissionOrders.reduce(
          (sum, order) =>
            sum +
            Number(
              order.commissionRevenue || 0
            ),
          0
        );

      const commissionPaid =
        paidCommissionOrders.reduce(
          (sum, order) =>
            sum +
            Number(
              order.commissionRevenue || 0
            ),
          0
        );

      const totalCommissionAccrued =
        orders.reduce(
          (sum, order) =>
            sum +
            Number(
              order.commissionRevenue || 0
            ),
          0
        );

      res.json({

        todaySales:
          sumProductSales(todayOrders),

        monthSales:
          sumProductSales(monthOrders),

        commissionOwed,

        commissionPaid,

        totalCommissionAccrued

      });

    } catch (err) {

      console.log(
        "Vendor earnings summary error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to load vendor earnings summary"
      });

    }

  }
);


module.exports = router;