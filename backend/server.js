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

const sendSMS =
require("./config/sms");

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
app.use(cors());
app.use(express.json({
  verify: (req, res, buffer) => {
    if (req.originalUrl === "/api/payment/webhook") {
      req.rawBody = Buffer.from(buffer);
    }
  }
}));

app.use("/uploads",
  express.static(
    path.join(__dirname, "uploads")
  )
);

// Routes
app.use("/api/shops", shopRoutes);
app.use("/api/marketplace", marketplaceRoutes);
app.use("/api/featured-products", require("./routes/featuredProducts"));
app.use("/api/services", serviceRoutes);
app.use("/api/checkout-verification", require("./routes/checkoutVerification").router);
app.use("/api/sms-preferences", require("./routes/smsPreferences"));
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


app.post("/api/test-sms", async (req, res) => {

  try {

    await sendSMS(
      req.body.phone,
      "Hello from Mieza. SMS setup is working."
    );

    res.json({
      message: "Test SMS sent"
    });

  } catch (err) {

    res.status(500).json({
      message: err.message
    });

  }

});

// Test route
app.get("/", (req, res) => {
  res.send("Mieza backend running ≡ƒÜÇ");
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
