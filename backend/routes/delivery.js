const express = require("express");
const router = express.Router();

const Shop = require("../models/Shop");
const Rider = require("../models/Rider");

const calculateDistance =
require("../utils/distance");

const Settings =
require("../models/Settings");
const jwt = require("jsonwebtoken");
const {coordinates}=require("../utils/coordinates");
const {createDeliveryQuoteToken} = require("../utils/checkoutPolicy");

// ====================================
// CALCULATE DELIVERY
// ====================================

router.post("/calculate", async (req, res) => {

  try {

    const {
      shopId,
      customerLatitude,
      customerLongitude,
      weatherCondition
    } = req.body;

    if(!coordinates(customerLatitude,customerLongitude))return res.status(400).json({message:"Invalid delivery coordinates"});
    const shop =
      await Shop.findById(shopId);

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

    if (
      customerLatitude == null ||
      customerLongitude == null
    ) {

      return res.status(400).json({
        message: "Customer location required"
      });

    }

    if(!coordinates(shop.latitude,shop.longitude))return res.status(400).json({message:"Shop location not set"});
    const distanceKm =
      calculateDistance(

        shop.latitude,
        shop.longitude,

        customerLatitude,
        customerLongitude
      );

    // ===============================
    // BOLT-STYLE DYNAMIC PRICING
    // ===============================

    const settings =
  await Settings.findOne();

const BASE_FEE =
  settings?.flatDeliveryFee ?? 10;

const PER_KM_RATE =
  settings?.perKmRate ?? 2;

    const distanceFee =
      distanceKm * PER_KM_RATE;

    const availableRiders =
      await Rider.countDocuments({
        isAvailable: true
      });

    let demandFee = 0;

    if (availableRiders === 0) {
      demandFee = 10;
    } else if (availableRiders <= 2) {
      demandFee = 5;
    }

    let weatherFee = 0;

    const condition =
      weatherCondition || "normal";

    if (condition === "rain") {
      weatherFee = 5;
    }

    if (condition === "heavy_rain") {
      weatherFee = 10;
    }

    const deliveryFee =
      Math.round(
        BASE_FEE +
        distanceFee +
        demandFee +
        weatherFee
      );

    // Orders require a signed quote to prevent client-side fee manipulation.
    // Return the token from the same endpoint that calculates the fee.
    const quoteToken = createDeliveryQuoteToken({
      shopId: shop._id,
      latitude: customerLatitude,
      longitude: customerLongitude,
      deliveryFee
    });
    const quotePayload = jwt.decode(quoteToken);
    const quoteExpiresAt = Number(quotePayload?.exp || 0) * 1000;

      const riderCommissionRate =
  settings?.riderCommissionRate || 10;

    const deliveryCommission =
  Number(
    (
      deliveryFee *
      (riderCommissionRate / 100)
    ).toFixed(2)
  );

    const riderEarnings =
      Number((deliveryFee - deliveryCommission).toFixed(2));

    res.json({

      distanceKm:
        Number(distanceKm.toFixed(2)),

      baseFee:
        BASE_FEE,

      perKmRate:
        PER_KM_RATE,

      distanceFee:
        Number(distanceFee.toFixed(2)),

      availableRiders,

      demandFee,

      weatherCondition:
        condition,

      weatherFee,

      deliveryFee,

      deliveryCommission,

      riderEarnings,
      quoteToken,
      quoteExpiresAt

    });

  } catch (err) {

    console.error("Request failed:", err.name || "Error");

    res.status(500).json({
      message: "Unable to complete request."
    });

  }

});

module.exports = router;