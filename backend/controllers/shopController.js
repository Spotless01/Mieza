const Shop = require("../models/Shop");
const {publicShop}=require("../utils/publicProduct");
const Notification =
require("../models/Notification");
const Admin = require("../models/Admin");

const sendEmail =
  require("../config/brevo");

  const sendSMS =
  require("../config/sms");

const {coordinates}=require("../utils/coordinates");
const Settings =
require("../models/Settings");

// REGISTER SHOP (Paystack verified)
exports.registerShop = async (req, res) => {
  try {
    if ((req.body.country && req.body.country !== "GH") || (req.body.currency && req.body.currency !== "GHS")) return res.status(400).json({message:"Registration is currently available in Ghana only."});
    const {
shopName,
ownerName,
email,
phone,
password,
shopLocation,
  latitude,
  longitude,
  openingDays,
  openingTime,
closingTime,
paymentReference,

payoutMethod,

momoNumber,
momoName,
momoNetwork,
momoBankCode,
bankName,
bankCode,
accountName,
accountNumber

} = req.body;

const location=coordinates(latitude,longitude);
if(!location||typeof shopLocation!=="string"||!shopLocation.trim()||shopLocation.length>500||/[<>\x00-\x1f\x7f]/.test(shopLocation))return res.status(400).json({message:"Confirm a valid shop location before registering."});
let days;
try { days = openingDays === undefined ? [0,1,2,3,4,5,6] : JSON.parse(openingDays); } catch { return res.status(400).json({message:"Invalid operating days"}); }
if (!Array.isArray(days) || !days.length || !days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return res.status(400).json({message:"Select valid operating days"});
const thumbnail =
  req.file
    ? req.file.path
    : req.body.thumbnailUrl || "";


    // ✅ Validate correctly
    if (!shopName || !ownerName || !email || !phone || !password) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const existing = await Shop.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: "Shop already exists" });
    }

    const settings =
  await Settings.findOne();

const shopRegistrationFee =
  settings?.shopRegistrationFee ?? 200;

const shopPaymentRequired =
  settings?.shopRegistrationPaymentRequired ?? true;

if (
  shopPaymentRequired &&
  !paymentReference
) {

  return res.status(400).json({
    message:
      "Registration payment is required"
  });

}

  const shop = new Shop({

shopName,
ownerName,

email:
email.trim().toLowerCase(),

phone,
shopLocation:shopLocation.trim(),

latitude:location.lat,

longitude:location.lng,

thumbnail,

openingHours: {
  days,
  open: openingTime || "08:00",
  close: closingTime || "22:00"
},

password,

paystackReference:
paymentReference || `FREE_SHOP_${Date.now()}_${Math.floor(Math.random() * 100000)}`,

registrationFee:
  shopPaymentRequired
    ? shopRegistrationFee
    : 0,

isApproved: false,

payoutMethod,

momoNumber,
momoName,
momoNetwork,
momoBankCode,
bankName,
bankCode,
accountName,
accountNumber

});


    if(shopPaymentRequired){
      try{shop.paystackReference=await require("../services/registrationPayment").verifyRegistrationPayment({kind:"shop",email,reference:paymentReference,fee:shopRegistrationFee});}
      catch(err){return res.status(err.status||503).json({message:err.status?err.message:"Unable to verify registration payment."});}
    }else{shop.paystackReference="FREE_SHOP_"+require("node:crypto").randomUUID();}
    await shop.save();

    await Notification.create({

  shopId: null,

  title: "New Vendor Registration",

  message:
    `${shop.shopName}
     is awaiting approval`

});

// =====================================
// EMAIL ALL ADMINS
// =====================================

try {

  const admins =
  await Admin.find({

    isActive: true,

    role: {
      $in: [
        "owner",
        "cofounder"
      ]
    }

  }).select(
    "name email role"
  );

  await Promise.allSettled(

    admins.map(admin =>

      sendEmail(

        admin.email,

        "New Vendor Waiting For Approval - Mieza",

        `
        <h2>New Vendor Registration</h2>

        <p>Hello ${admin.name},</p>

        <p>
          A new vendor has registered on Mieza
          and is waiting for approval.
        </p>

        <hr>

        <p><strong>Shop:</strong>
        ${shop.shopName}</p>

        <p><strong>Owner:</strong>
        ${shop.ownerName}</p>

        <p><strong>Email:</strong>
        ${shop.email}</p>

        <p><strong>Phone:</strong>
        ${shop.phone}</p>

        <p><strong>Location:</strong>
        ${String(shop.shopLocation).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}</p>

        <br>

        <a
          href="https://miezadelivery.com/admin-login.html"
          style="
            display:inline-block;
            padding:12px 20px;
            background:#0b5cff;
            color:white;
            text-decoration:none;
            border-radius:8px;
          "
        >
          Open Admin Dashboard
        </a>

        <br><br>

        <small>
          This notification was sent automatically by Mieza.
        </small>
        `

      )

    )

  );

} catch (err) {

  console.log(
    "Admin email notification failed:",
    err
  );

}

// =====================================
// SMS ACTIVE OWNERS AND CO-FOUNDERS
// =====================================

try {

  const adminsWithPhone =
    await Admin.find({
      isActive: true,

      role: {
        $in: [
          "owner",
          "cofounder"
        ]
      },

      phone: {
        $exists: true,
        $ne: ""
      }
    }).select(
      "name phone role"
    );

  const smsResults =
    await Promise.allSettled(

      adminsWithPhone.map(admin => {

        console.log(
          "Sending vendor registration SMS to:",
          admin.phone
        );

        return sendSMS(
          admin.phone,

`MIEZA ADMIN

New vendor awaiting approval.

Shop:
${shop.shopName}

Owner:
${shop.ownerName}

Phone:
${shop.phone}

Log in to the Admin Dashboard to review the registration.

miezadelivery.com/admin-login.html`
        );

      })

    );

  smsResults.forEach(
    (result, index) => {

      const admin =
        adminsWithPhone[index];

      if (
        result.status ===
        "rejected"
      ) {

        console.log(
          `Vendor alert SMS failed for ${admin.phone}:`,
          result.reason?.message ||
          result.reason
        );

      } else {

        console.log(
          `Vendor alert SMS sent to ${admin.phone}`
        );

      }

    }
  );

} catch (smsError) {

  console.log(
    "Admin vendor SMS notification failed:",
    smsError.message
  );

}

res.status(201).json(shop);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET APPROVED SHOPS
exports.getApprovedShops = async (req, res) => {
  try {
    const shops = await Shop.find({
      isApproved: true,
      isActive: true
    }).select("shopName thumbnail shopLocation openingHours products latitude longitude country currency").sort({ createdAt: -1 });

    res.set("Cache-Control","no-store");
    res.json(shops.map(publicShop));
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
