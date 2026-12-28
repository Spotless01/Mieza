const express = require("express");

const router = express.Router();

router.get("/payment-options", (req,res)=>res.json({payOnDelivery:process.env.ENABLE_PAY_ON_DELIVERY !== "false"}));
router.get("/mapbox", (req, res) => {

  res.json({
    token: process.env.MAPBOX_TOKEN
  });

});

const Settings =
require("../models/Settings");

const { validateDeliveryEstimate } = require("../utils/deliveryEstimate");

// Public, non-cached estimate only; no other admin settings are exposed here.
router.get("/delivery-estimate", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const settings = await Settings.findOne().select("deliveryEstimateMinMinutes deliveryEstimateMaxMinutes");
    const minMinutes = settings?.deliveryEstimateMinMinutes ?? 10;
    const maxMinutes = settings?.deliveryEstimateMaxMinutes ?? 20;
    if (!validateDeliveryEstimate(minMinutes, maxMinutes)) {
      return res.status(503).json({ message: "Delivery estimate is not currently available." });
    }
    return res.json({ minMinutes, maxMinutes });
  } catch (err) {
    console.error("Delivery estimate lookup failed:", err.message);
    return res.status(503).json({ message: "Delivery estimate is not currently available." });
  }
});

router.get("/settings", async (req, res) => {

  try {

    let settings =
      await Settings.findOne();

    if (!settings) {

      settings =
        await Settings.create({});

    }

    const allowed=["supportEmail","supportPhone1","supportPhone2","supportPhone3","supportPhone4","supportPhone5","termsAndConditions","businessLocation","workingHours","shopRegistrationFee","riderRegistrationFee","rideDriverRegistrationFee","shopRegistrationPaymentRequired","riderRegistrationPaymentRequired","rideDriverRegistrationPaymentRequired","paymentProvider"];
    res.json(Object.fromEntries(allowed.filter(k=>settings[k]!==undefined).map(k=>[k,settings[k]])));

  } catch (err) {

    res.status(500).json({
      message: err.message
    });

  }

});

module.exports = router;