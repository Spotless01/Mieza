const express = require("express");

const router = express.Router();
const {createLocationLookup,searchPublicShops}=require("../services/locationLookup");
const Shop=require("../models/Shop");
const {findPublicPlaces}=require("../services/localPlaceDirectory");
const placeLookup=createLocationLookup({directorySearch:findPublicPlaces,localSearch:query=>searchPublicShops(Shop,query)});
const {rateLimit}=require("../utils/security");
const placeBudget=rateLimit({windowMs:60000,max:15});
router.post("/location-search",placeBudget,placeLookup.search);
router.post("/location-label",placeBudget,placeLookup.reverse);

router.get("/payment-options", (req,res)=>res.json({payOnDelivery:process.env.ENABLE_PAY_ON_DELIVERY !== "false"}));
router.get("/mapbox", (req, res) => {
  // Public Mapbox tokens are meant for browsers; secret tokens never are.
  const token = process.env.MAPBOX_PUBLIC_TOKEN || process.env.MAPBOX_TOKEN || "";
  if (!/^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 2048) {
    return res.status(503).json({ message: "Map service is not currently available." });
  }
  return res.json({ token });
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
    console.error("Delivery estimate lookup failed:", err.name || "Error");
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
      message: "Unable to complete request."
    });

  }

});

module.exports = router;