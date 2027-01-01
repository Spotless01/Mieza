require("dotenv").config();
require("./services/mediaStorage").validateProvider();

const express = require("express");
const cors = require("cors");

const connectDB = require("./config/db");

const shopRoutes = require("./routes/shops");
const marketplaceRoutes = require("./routes/marketplace");
const serviceRoutes = require("./routes/services");
const orderRoutes = require("./routes/orders");
const authRoutes = require("./routes/authRoutes");
const passwordResetRoutes = require("./routes/passwordReset");

const riderAuthRoutes =
require("./routes/riderAuth");

const riderOrdersRoutes =
require("./routes/riderOrders");

const riderUploadsRoutes =
  require("./routes/riderUploads");

const notificationRoutes =
  require("./routes/notifications");

  const trackingRoutes =
  require("./routes/tracking");

const app = express();
const {securityHeaders,corsOptions,rateLimit}=require("./utils/security");
app.disable("x-powered-by");
// Render is behind one trusted reverse proxy; override only for a verified topology.
app.set("trust proxy", process.env.MIEZA_TRUST_PROXY_HOPS ? Number(process.env.MIEZA_TRUST_PROXY_HOPS) : (process.env.RENDER==="true" ? 1 : false));

const path = require("path");

const paymentRoutes =
  require("./routes/payment");

  const adminAuthRoutes =
require("./routes/adminAuth");

const adminRoutes =
require("./routes/admin");

const analyticsRoutes = require("./routes/analytics");

const deliveryRoutes =
require("./routes/delivery");

const configRoutes =
require("./routes/config");



const { runAutoPayouts } =
  require("./services/autoPayoutService");

const { expireOldRides } = require("./services/rideExpiryService");

  const reviewRoutes =
require("./routes/reviews");

const appWaitlistRoutes =
  require("./routes/appWaitlist");

 const rideDriverRoutes = require("./routes/rideDrivers");
 const rideRoutes = require("./routes/rides");

 const customerAuthRoutes = require("./routes/customerAuth");

const Settings =
  require("./models/Settings");

// Middleware
app.use(cors(corsOptions()));
app.use(securityHeaders);
const {adminPortal,catalogueStatus}=require("./utils/adminPortal");
app.use(adminPortal);
app.get("/catalog/status.json",catalogueStatus);
app.use("/api",rateLimit({windowMs:60000,max:600}));
// Sandbox webhook must verify the original bytes, before the JSON parser.
const deliveryPartners = require("./routes/deliveryPartners");
const deliveryIntegration = require("./routes/deliveryIntegration");
const deliveryAdapterOptions = deliveryIntegration.adapters();
app.post("/api/delivery-partners/dawurobo/webhook", rateLimit({windowMs:60000,max:60}), express.raw({type:"application/json",limit:"64kb",inflate:false}), deliveryPartners.makeWebhook(deliveryAdapterOptions));
app.use(express.json({
  limit:"128kb",
  verify: (req, res, buffer) => {
    if (req.originalUrl === "/api/payment/webhook") {
      req.rawBody = Buffer.from(buffer);
    }
  }
}));

// Never echo malformed support payloads or parsing details.
app.use((err,req,res,next)=>{
  if(/^\/api\/config\/location-(?:search|label)\/?$/.test(req.path)){
    res.set("Cache-Control","no-store");
    return res.status(err.status===413?413:400).json({message:"Invalid location lookup."});
  }
  if(!/^\/api\/(?:support(?:\/|$)|admin\/support(?:\/|$))/.test(req.path))return next(err);
  res.set("Cache-Control","no-store");
  return res.status(err.status===413?413:400).json({message:"Invalid support request."});
});

// Only legacy public raster media belongs in this route. No directories, dotfiles,
 // executable documents, arbitrary file extensions, or directory redirects.
app.use("/uploads", (req,res,next)=>{
  if (!["GET","HEAD"].includes(req.method) || !/^\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|gif)$/i.test(req.path)) return res.sendStatus(404);
  next();
}, express.static(path.join(__dirname,"uploads"),{dotfiles:"deny",index:false,redirect:false}),
(req,res)=>res.sendStatus(404));

// Routes
app.use("/api/shops", shopRoutes);
app.use("/api/marketplace", marketplaceRoutes);
const supportChat=require("./routes/supportChat");
app.use("/api/support", supportChat.publicRouter());
app.use("/api/admin/support", supportChat.adminRouter());
app.use("/api/featured-products", require("./routes/featuredProducts"));
app.use("/api/services", serviceRoutes);
app.use("/api/checkout-verification", require("./routes/checkoutVerification").router);
app.use("/api/sms-preferences", require("./routes/smsPreferences"));
app.use("/api/admin/delivery-partners", deliveryPartners.makeRouter(deliveryAdapterOptions));
app.use("/api/admin/delivery-integration", deliveryIntegration.makeRouter());
app.use("/api/admin/delivery-network", require("./routes/deliveryNetwork").makeRouter());
app.use("/api/admin/customer-sms", require("./routes/smsBroadcast"));
app.use("/api/delivery-failures", require("./routes/deliveryFailures"));
app.use("/api/orders", orderRoutes);
app.use("/api/web-push", require("./routes/webPush"));
app.use("/api/auth", authRoutes);
app.use("/api/password-reset", passwordResetRoutes);
app.use("/api/customers", (req,res)=>res.status(503).json({message:"Ride hailing is temporarily unavailable."}));
app.use(
"/api/riders",
riderAuthRoutes
);

app.use(
"/api/rider-orders",
riderOrdersRoutes
);

app.use(
  "/api/riders/upload",
  riderUploadsRoutes
);

app.use("/api/payment", paymentRoutes);

app.use(
  "/api/notifications",
  notificationRoutes
);

app.use(
  "/api/tracking",
  trackingRoutes
);

app.use(
  "/api/admin-auth",
  adminAuthRoutes
);

app.use(
  "/api/admin",
  adminRoutes
);

app.use("/api/analytics", analyticsRoutes);

app.use(
  "/api/delivery",
  deliveryRoutes
);

app.use(
  "/api/config",
  configRoutes
);

app.use(
  "/api/app-waitlist",
  appWaitlistRoutes
);

app.use(
"/api/ride-drivers",
(req,res)=>res.status(503).json({message:"Ride hailing is temporarily unavailable."})
);

app.use("/api/rides", (req,res)=>res.status(503).json({message:"Ride hailing is temporarily unavailable."}));

app.use(
"/api/reviews",
reviewRoutes
);


// Test route
app.get("/", (req, res) => {
  res.send("Mieza backend running ≡ƒÜÇ");
});

// Avoid leaking parser errors, stack traces or upstream bodies to API callers.
app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  const code=err.status===413?413:err.status===400||err.name==="MulterError"?400:500;
  console.error("Request failed:",err.name||"Error");
  res.status(code).json({message:code===413?"Request is too large.":code===400?"Invalid request.":"Unable to complete request."});
});

// Start server AFTER DB connects
const startServer = async () => {

  await connectDB();
  const customerSmsBroadcast = require("./services/customerSmsBroadcast");
  setInterval(() => customerSmsBroadcast.tick(), 10000);
  const orderAlerts = require("./services/orderAlertService");
  setInterval(()=>orderAlerts.tick().catch(console.error),60000);

  const PORT = process.env.PORT || 5000;

  app.listen(PORT, () => {
    console.log(`≡ƒÜÇ Server running on port ${PORT}`);
  });


  // ==============================
  // AUTOMATIC RIDE EXPIRY SCHEDULER
  // ==============================
    console.log("ΓÅ░ Ride expiry scheduler started.");

  setInterval(async () => {
    try {
      await expireOldRides();
    } catch (err) {
      console.error(
        "Ride expiry scheduler error:",
        err.message
      );
    }
  }, 60 * 1000);


    // ==============================
  // AUTO PAYOUT SCHEDULER
  // ==============================

  setInterval(async () => {

    try {

      const settings =
        await Settings.findOne();

      if (!settings?.autoPayoutEnabled) {
        return;
      }

      const now =
        new Date();

      const currentHour =
        now.getHours();

      const settlementHour =
        settings.settlementHour ?? 22;

      if (currentHour === settlementHour) {

        console.log(
          "Running Mieza automatic payouts..."
        );

        await runAutoPayouts();

      }

    } catch (err) {

      console.log(
        "Auto payout scheduler error:",
        err.message
      );

    }

  }, 60 * 60 * 1000);

};

startServer();
