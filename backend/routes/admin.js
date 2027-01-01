const express = require("express");
const router = express.Router();

const Shop = require("../models/Shop");
const Order = require("../models/Order");

const Rider = require("../models/Rider");
const RideDriver = require("../models/RideDriver");
const Ride = require("../models/Ride");
const adminMiddleware =
require("../middleware/adminMiddleware");

const requireAdminRole =
  require(
    "../middleware/requireAdminRole"
  );

  const bcrypt =
  require("bcryptjs");

const Admin =
  require("../models/Admin");

const Settlement =
require("../models/Settlement");

const Settings = require("../models/Settings");
const { validateDeliveryEstimate } = require("../utils/deliveryEstimate");
const { getPaystackCredentials } = require("../config/paystackCredentials");



router.get(
  "/shops",
  adminMiddleware,
  async (req, res) => {

    try {

      let query = {};


      const shops =
        await Shop.find(query)
          .select(
            [
              "_id",
              "shopName",
              "ownerName",
              "email",
              "phone",
              "shopLocation",
              "isApproved",
              "isActive",
              "createdAt"
            ].join(" ")
          )
          .sort({
            createdAt: -1
          });

      res.json(shops);

    } catch (err) {

      res.status(500).json({
        message:
          "Unable to load shops"
      });

    }

  }
);

router.put(
  "/shops/:id/approve",
  adminMiddleware,
  requireAdminRole(
    "owner",
    "cofounder"
  , "staff"),
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.params.id
        );

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });

      }

      shop.isApproved = true;
shop.isActive = true;

await shop.save();

res.json({
  message: "Shop approved",
  shop
});

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


router.put(
  "/shops/:id/suspend",
  adminMiddleware,

  requireAdminRole("owner", "cofounder"),

  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.params.id
        );

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });

      }

      shop.isActive = false;
      shop.sessionVersion=Number(shop.sessionVersion||0)+1;

      await shop.save();

      res.json(shop);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

router.put(
  "/shops/:id/activate",
  adminMiddleware,

  requireAdminRole("owner", "cofounder"),

  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.params.id
        );

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });

      }

      shop.isActive = true;

      await shop.save();

      res.json(shop);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

router.get(
  "/orders",
  adminMiddleware,
  async (req, res) => {

  try {

    const orders =
await Order.find()
.populate(
  "shopId",
  "shopName ownerName phone email shopLocation latitude longitude"
)
.sort({ createdAt: -1 });

  res.json(

  orders.map(order => ({

    ...order.toObject({transform:(doc,ret)=>{delete ret.deliveryPin;delete ret.checkoutId;return ret;}}),

    vendorName:
  order.shopId?.shopName,

vendorOwner:
  order.shopId?.ownerName,

vendorPhone:
  order.shopId?.phone,

vendorEmail:
  order.shopId?.email,

    vendorLocation:
      order.shopId?.shopLocation,

    vendorLatitude:
      order.shopId?.latitude,

    vendorLongitude:
      order.shopId?.longitude

  }))

);

  } catch (err) {

    res.status(500).json({
      message: "Unable to complete request."
    });

  }

});

router.get(
  "/stats",
  adminMiddleware,
  requireAdminRole("owner", "cofounder"),
  async (req, res) => {

    try {

      const orders =
        await Order.find();
      const completedOrders=orders.filter(o=>o.status==="delivered"&&o.paymentStatus==="confirmed");

      const shops =
        await Shop.find();

        const totalVendors =
  shops.length;

const activeVendors =
  shops.filter(
    shop =>
      shop.isApproved &&
      shop.isActive
  ).length;

const pendingVendors =
  shops.filter(
    shop =>
      !shop.isApproved
  ).length;

const suspendedVendors =
  shops.filter(
    shop =>
      shop.isApproved &&
      !shop.isActive
  ).length;

        const riders =
  await Rider.find();
      const rideDrivers = await RideDriver.find().select("isApproved isActive");
      const rideRecords = await Ride.find().select("status rideFare driverCommission");
      const completedRideRecords = rideRecords.filter(ride => ride.status === "completed");
      const rideRevenue = completedRideRecords.reduce((sum, ride) => sum + Number(ride.rideFare || 0), 0);
      const rideCommissionRevenue = completedRideRecords.reduce((sum, ride) => sum + Number(ride.driverCommission || 0), 0);

      const productRevenue =
        completedOrders.reduce(
          (sum, order) =>
            sum + (order.subtotal || 0),
          0
        );

      const deliveryRevenue =
        completedOrders.reduce(
          (sum, order) =>
            sum + (order.deliveryFee || 0),
          0
        );

        const deliveryCommission =
  completedOrders.reduce(
    (sum, order) =>
      sum + (order.deliveryCommission || 0),
    0
  );

const riderEarnings =
  completedOrders.reduce(
    (sum, order) =>
      sum + (order.riderEarnings || 0),
    0
  );

const riderCommissionOwed =
  orders
    .filter(order =>
      order.status === "delivered" &&
      order.riderCommissionStatus !== "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.deliveryCommission || 0),
      0
    );

const riderCommissionPaid =
  orders
    .filter(order =>
      order.riderCommissionStatus === "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.deliveryCommission || 0),
      0
    );

const vendorCommissionOwed =
  orders
    .filter(order =>
      order.status === "delivered" &&
      order.vendorCommissionStatus !== "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.commissionRevenue || 0),
      0
    );

const vendorCommissionPaid =
  orders
    .filter(order =>
      order.vendorCommissionStatus === "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.commissionRevenue || 0),
      0
    );

      const marketplaceRevenue =
        productRevenue +
        deliveryRevenue;

      const commissionRevenue =
  completedOrders.reduce(
    (sum, order) =>
      sum +
      (order.commissionRevenue || 0),
    0
  );

      const vendorRevenue =
  completedOrders.reduce(
    (sum, order) =>
      sum +
      (order.vendorRevenue || 0),
    0
  );

      const registrationRevenue =
        shops.reduce(
          (sum, shop) =>
            sum +
            (shop.registrationFee || 0),
          0
        );

      const miezaRevenue =
  commissionRevenue +
  deliveryCommission +
  rideCommissionRevenue +
  registrationRevenue;

      res.json({

        totalOrders:
          orders.length,

        totalRiders:
          riders.length,
        activeRiders: riders.filter(rider => rider.isApproved && rider.isActive).length,
        pendingRiders: riders.filter(rider => !rider.isApproved).length,
        suspendedRiders: riders.filter(rider => rider.isApproved && !rider.isActive).length,

        totalRideDrivers: rideDrivers.length,
        activeRideDrivers: rideDrivers.filter(driver => driver.isApproved && driver.isActive).length,
        pendingRideDrivers: rideDrivers.filter(driver => !driver.isApproved).length,
        totalRides: rideRecords.length,
        completedRides: completedRideRecords.length,
        rideRevenue,
        rideCommissionRevenue,

          totalVendors,

activeVendors,

pendingVendors,

suspendedVendors,

        productRevenue,

        deliveryRevenue,

        deliveryCommission,

        riderEarnings,

        riderCommissionOwed,

riderCommissionPaid,
vendorCommissionOwed,
vendorCommissionPaid,

        totalMarketplaceRevenue:
          marketplaceRevenue,

        commissionRevenue,

        vendorRevenue,

        registrationRevenue,

        miezaRevenue

      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// SHOP REVENUE DETAILS
// ====================================

router.get(
  "/shops/:id/details",
  adminMiddleware,
  requireAdminRole("owner", "cofounder"),
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.params.id
        );

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });

      }

const orders =
        await Order.find({
          shopId: shop._id
        });

      const totalOrders =
        orders.length;
      const completedOrders=orders.filter(o=>o.status==="delivered"&&o.paymentStatus==="confirmed");

      const productRevenue =
        completedOrders.reduce(
          (sum, order) =>
            sum +
            (order.subtotal || 0),
          0
        );

      const commissionRevenue =
        completedOrders.reduce(
          (sum, order) =>
            sum +
            (order.commissionRevenue || 0),
          0
        );

      const vendorRevenue =
        completedOrders.reduce(
          (sum, order) =>
            sum +
            (order.vendorRevenue || 0),
          0
        );

      const commissionOwed =
  completedOrders
    .filter(order =>
      order.vendorCommissionStatus !== "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.commissionRevenue || 0),
      0
    );

const commissionPaid =
  completedOrders
    .filter(order =>
      order.vendorCommissionStatus === "paid"
    )
    .reduce(
      (sum, order) =>
        sum + (order.commissionRevenue || 0),
      0
    );

      res.json({

        shopName:
          shop.shopName,

        ownerName:
          shop.ownerName,

        email:
          shop.email,

        phone:
          shop.phone,

          shopLocation:
    shop.shopLocation,

  latitude:
    shop.latitude,

  longitude:
    shop.longitude,

          ...(["owner", "cofounder"].includes(req.admin.role)
  ? {
      payoutMethod:
        shop.payoutMethod,

      momoNumber:
        shop.momoNumber,

      momoName:
        shop.momoName,

      momoNetwork:
        shop.momoNetwork,

      bankName:
        shop.bankName,

      accountName:
        shop.accountName,

      accountNumber:
        shop.accountNumber
    }
  : {}),

        totalOrders,

        productRevenue,

        commissionRevenue,

        vendorRevenue,

        commissionOwed,
commissionPaid,

        orders

      });
    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// MARK VENDOR COMMISSION AS PAID
// ====================================

router.post(
  "/shops/:id/commission-paid",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.params.id
        );

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const eligibleOrders =
        await Order.find({
          shopId: shop._id,
          status: "delivered",
          paymentStatus: "confirmed",
          vendorCommissionStatus: {
            $ne: "paid"
          }
        });

      const amountPaid =
        eligibleOrders.reduce(
          (sum, order) =>
            sum +
            Number(
              order.commissionRevenue || 0
            ),
          0
        );

      if (amountPaid <= 0) {
        return res.status(400).json({
          message:
            "No unpaid vendor commission found"
        });
      }

      const paymentReference =
        String(
          req.body.paymentReference || ""
        ).trim();

      if (!paymentReference) {
        return res.status(400).json({
          message:
            "Commission payment reference is required"
        });
      }

      const settlement =
        await Settlement.create({

          settlementType:
            "vendor_commission",

          shopId:
            shop._id,

          amountPaid,

          payoutMethod:
            "momo_to_mieza",

          status:
            "completed",

          paystackTransferReference:
            paymentReference,

          orders:
            eligibleOrders.map(
              order => order._id
            )

        });

      await Order.updateMany(
        {
          _id: {
            $in:
              eligibleOrders.map(
                order => order._id
              )
          }
        },
        {
          $set: {
            vendorCommissionStatus:
              "paid",

            vendorCommissionPaidAt:
              new Date()
          }
        }
      );

      res.json({
        message:
          "Vendor commission marked as paid",
        amountPaid,
        settlement
      });

    } catch (err) {

      console.log(
        "Vendor commission confirmation error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to confirm vendor commission payment"
      });

    }

  }
);


// ====================================
// SHOP SETTLEMENT HISTORY
// ====================================

router.get(
  "/shops/:id/settlements",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      const settlements =
        await Settlement.find({

          shopId:
            req.params.id

        }).sort({
          createdAt: -1
        });

      res.json(
        settlements
      );

    } catch (err) {

      res.status(500).json({
        message:
          err.message
      });

    }

  }
);

// ====================================
// ALL UNPAID VENDOR COMMISSIONS
// ====================================

router.get(
  "/settlements",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {
      const shops =
        await Shop.find();

      const commissions = [];

      for (const shop of shops) {
        const orders =
          await Order.find({
            shopId: shop._id,
            status: "delivered",
            paymentStatus: "confirmed",
            vendorCommissionStatus: {
              $ne: "paid"
            }
          });

        const commissionOwed =
          orders.reduce(
            (sum, order) =>
              sum +
              Number(
                order.commissionRevenue || 0
              ),
            0
          );

        if (commissionOwed > 0) {
          commissions.push({
            shopId: shop._id,
            shopName: shop.shopName,
            ownerName: shop.ownerName,
            phone: shop.phone,
            email: shop.email,
            commissionOwed,
            unpaidOrderCount:
              orders.length
          });
        }
      }

      res.json(commissions);

    } catch (err) {
      console.log(
        "Vendor commission list error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to load vendor commissions"
      });
    }

  }
);

// ====================================
// ALL RIDERS
// ====================================

router.get(
  "/riders",
  adminMiddleware,
  async (req, res) => {

    try {

      let riderQuery = {};

      if (
        req.admin.role ===
        "cofounder"
      ) {
        riderQuery = {
          $or: [
            {
              isApproved: false
            },
            {
              isApproved: true,
              isActive: true
            }
          ]
        };
      }

      const riders =
        await Rider.find(riderQuery)
          .sort({
            createdAt: -1
          });

      const riderData = [];

      for (const rider of riders) {

        const deliveredOrders =
          await Order.find({
            riderId: rider._id,
            status: "delivered"
          });

        const totalEarnings =
          deliveredOrders.reduce(
            (sum, order) =>
              sum +
              Number(
                order.riderEarnings || 0
              ),
            0
          );

        const commissionOwed =
          deliveredOrders
            .filter(order =>
              order.riderCommissionStatus !==
              "paid"
            )
            .reduce(
              (sum, order) =>
                sum +
                Number(
                  order.deliveryCommission || 0
                ),
              0
            );

        riderData.push({

         // =========================
// BASIC INFORMATION
// =========================

_id:
  rider._id,

fullName:
  rider.fullName,

phone:
  rider.phone,

email:
  rider.email,

profilePhoto:
  rider.profilePhoto,

nationalIdNumber:
  rider.nationalIdNumber,


          // =========================
          // LOCATION
          // =========================

          currentLocation:
            rider.currentLocation,

          currentLatitude:
            rider.currentLatitude,

          currentLongitude:
            rider.currentLongitude,


          // =========================
          // VEHICLE
          // =========================

          vehicleType:
            rider.vehicleType,

          vehicleBrand:
            rider.vehicleBrand,

          vehicleModel:
            rider.vehicleModel,

          vehicleColor:
            rider.vehicleColor,

          plateNumber:
            rider.plateNumber,

          driverLicenseNumber:
            rider.driverLicenseNumber,

          vehiclePhotos:
            rider.vehiclePhotos,


          // =========================
          // PAYOUT
          // =========================

          payoutMethod:
            rider.payoutMethod,

          momoNumber:
            rider.momoNumber,

          momoName:
            rider.momoName,

          momoNetwork:
            rider.momoNetwork,

          momoBankCode:
            rider.momoBankCode,

          bankName:
            rider.bankName,

          bankCode:
            rider.bankCode,

          accountName:
            rider.accountName,

          accountNumber:
            rider.accountNumber,

          paystackRecipientCode:
            rider.paystackRecipientCode,

          autoPayoutEnabled:
            rider.autoPayoutEnabled,


          // =========================
          // STATUS
          // =========================

          isAvailable:
            rider.isAvailable,

          isApproved:
            rider.isApproved,

          isActive:
            rider.isActive,


          // =========================
          // FINANCIAL
          // =========================

          totalEarnings,

          commissionOwed,


          // =========================
          // REGISTRATION
          // =========================

          registrationFee:
            rider.registrationFee,

          paystackReference:
            rider.paystackReference,

          createdAt:
            rider.createdAt

        });

      }

      res.json(riderData);

    } catch (err) {

      console.log(
        "Admin riders error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to load riders"
      });

    }

  }
);

// ====================================
// ALL UNPAID RIDER COMMISSIONS
// ====================================

router.get(
  "/rider-settlements",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {
      const riders =
        await Rider.find();

      const commissions = [];

      for (const rider of riders) {
        const orders =
          await Order.find({
            riderId: rider._id,
            status: "delivered",
            riderCommissionStatus: {
              $ne: "paid"
            }
          });

        const commissionOwed =
          orders.reduce(
            (sum, order) =>
              sum +
              Number(
                order.deliveryCommission || 0
              ),
            0
          );

        if (commissionOwed > 0) {
          commissions.push({
            riderId: rider._id,
            fullName: rider.fullName,
            phone: rider.phone,
            email: rider.email,
            vehicleType:
              rider.vehicleType,
            commissionOwed,
            unpaidOrderCount:
              orders.length
          });
        }
      }

      res.json(commissions);

    } catch (err) {
      console.log(
        "Rider commission list error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to load rider commissions"
      });
    }

  }
);


// ====================================
// MARK RIDER COMMISSION AS PAID
// ====================================

router.post(
  "/riders/:id/commission-paid",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      const rider =
        await Rider.findById(
          req.params.id
        );

      if (!rider) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      const eligibleOrders =
        await Order.find({
          riderId: rider._id,
          status: "delivered",
          riderCommissionStatus: {
            $ne: "paid"
          }
        });

      const amountPaid =
        eligibleOrders.reduce(
          (sum, order) =>
            sum +
            Number(
              order.deliveryCommission || 0
            ),
          0
        );

      if (amountPaid <= 0) {
        return res.status(400).json({
          message:
            "No unpaid rider commission found"
        });
      }

      const paymentReference =
        String(
          req.body.paymentReference || ""
        ).trim();

      if (!paymentReference) {
        return res.status(400).json({
          message:
            "Commission payment reference is required"
        });
      }

      const settlement =
        await Settlement.create({

          settlementType:
            "rider_commission",

          riderId:
            rider._id,

          amountPaid,

          payoutMethod:
            "momo_to_mieza",

          status:
            "completed",

          paystackTransferReference:
            paymentReference,

          orders:
            eligibleOrders.map(
              order => order._id
            )

        });

      await Order.updateMany(
        {
          _id: {
            $in:
              eligibleOrders.map(
                order => order._id
              )
          }
        },
        {
          $set: {
            riderCommissionStatus:
              "paid",

            riderCommissionPaidAt:
              new Date()
          }
        }
      );

      res.json({
        message:
          "Rider commission marked as paid",
        amountPaid,
        settlement
      });

    } catch (err) {

      console.log(
        "Rider commission confirmation error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to confirm rider commission payment"
      });

    }

  }
);

// ====================================
// GET ADMIN SETTINGS
// ====================================

router.get(
  "/settings",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      let settings =
        await Settings.findOne();

      if (!settings) {

        settings =
          await Settings.create({});

      }

      res.json(settings);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// PAYSTACK READINESS CHECK
// ====================================

router.get(
  "/paystack-readiness",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      let settings =
        await Settings.findOne();

      if (!settings) {

        settings =
          await Settings.create({});

      }

      const credentials = await getPaystackCredentials();
      const environment = credentials.environment;
      const secretKeyConfigured = credentials.configured;
      // Paystack signs webhook payloads with the active API secret key.
      const webhookConfigured = credentials.configured;

      const activeShops =
        await Shop.find({
          isApproved: true,
          isActive: true
        }).select(
          [
            "_id",
            "shopName",
            "payoutMethod",
            "bankName",
            "bankCode",
            "accountName",
            "accountNumber",
            "momoNumber",
            "momoNetwork",
            "paystackSubaccountCode",
            "paystackRegistered"
          ].join(" ")
        );

      const readyVendors = [];

      const missingSubaccount = [];

      const missingBankDetails = [];

      const momoOnlyVendors = [];

      activeShops.forEach(shop => {

        const hasSubaccount =
          Boolean(
            shop.paystackSubaccountCode
          ) &&
          shop.paystackRegistered === true;

        const hasBankDetails =
          Boolean(
            shop.bankCode &&
            shop.accountNumber &&
            shop.accountName
          );

        if (hasSubaccount) {

          readyVendors.push({
            shopId:
              shop._id,

            shopName:
              shop.shopName,

            subaccountCode:
              shop.paystackSubaccountCode
          });

          return;

        }

        if (
          shop.payoutMethod === "momo" &&
          !hasBankDetails
        ) {

          momoOnlyVendors.push({
            shopId:
              shop._id,

            shopName:
              shop.shopName,

            reason:
              "Only Mobile Money details are saved"
          });

          return;

        }

        if (!hasBankDetails) {

          missingBankDetails.push({
            shopId:
              shop._id,

            shopName:
              shop.shopName,

            missing: {
              bankCode:
                !shop.bankCode,

              accountName:
                !shop.accountName,

              accountNumber:
                !shop.accountNumber
            }
          });

          return;

        }

        missingSubaccount.push({
          shopId:
            shop._id,

          shopName:
            shop.shopName,

          bankName:
            shop.bankName,

          accountName:
            shop.accountName,

          accountNumberLastFour:
            String(
              shop.accountNumber
            ).slice(-4)
        });

      });

      const totalActiveVendors =
        activeShops.length;

      const vendorsReady =
        readyVendors.length;

      const allVendorsReady =
        totalActiveVendors > 0 &&
        vendorsReady ===
          totalActiveVendors;

      const testModeReady =
        environment === "test" &&
        secretKeyConfigured &&
        webhookConfigured &&
        allVendorsReady;

      const liveModeReady =
        environment === "live" &&
        secretKeyConfigured &&
        webhookConfigured &&
        allVendorsReady;

      const canEnable =
  environment === "live"
    ? liveModeReady
    : testModeReady;

      res.json({

        paymentMode:
          settings.paymentMode,

        environment,

        splitEnabled:
          settings.paystackSplitEnabled ===
          true,

        secretKeyConfigured,

        webhookConfigured,

        totalActiveVendors,

        vendorsReady,

        vendorsNotReady:
          totalActiveVendors -
          vendorsReady,

        allVendorsReady,

        canEnable,

        readyVendors,

        missingSubaccount,

        missingBankDetails,

        momoOnlyVendors,

        warnings: [

          ...(
            environment === "live"
              ? []
              : [
                  "Paystack is currently configured for test mode."
                ]
          ),

          ...(
            momoOnlyVendors.length
              ? [
                  `${momoOnlyVendors.length} vendor(s) have only Mobile Money payout details.`
                ]
              : []
          ),

          ...(
            !secretKeyConfigured
              ? [
                  `The ${environment} Paystack secret key is not configured.`
                ]
              : []
          ),

          ...(
            !webhookConfigured
              ? [
                  "The Paystack webhook secret is not configured."
                ]
              : []
          )

        ]

      });

    } catch (err) {

      console.log(
        "Paystack readiness error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to check Paystack readiness"
      });

    }

  }
);


// ====================================
// UPDATE ADMIN SETTINGS
// ====================================

router.put(
  "/settings",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      let settings =
        await Settings.findOne();

      if (!settings) {

        settings =
          await Settings.create({});

      }

      for(const field of ["supportPhone1","supportPhone2","supportPhone3","supportPhone4","supportPhone5"]){
        const value=req.body[field];
        if(value!==undefined && (typeof value!=="string" || value.length>40 || (value.trim()&&!require("../utils/checkoutPolicy").normalizePhone(value))))return res.status(400).json({message:"Support lines must be valid Ghanaian telephone numbers or blank."});
        if(value!==undefined && require("../utils/checkoutPolicy").normalizePhone(value)!==require("../utils/checkoutPolicy").normalizePhone(settings[field]) && (req.admin.transport!=="cookie"||req.admin.mfa!==true))return res.status(403).json({message:"Use the secure owner portal with two-factor authentication to change support lines."});
      }
      const hasEstimateChange = req.body.deliveryEstimateMinMinutes !== undefined || req.body.deliveryEstimateMaxMinutes !== undefined;
      if (hasEstimateChange) {
        const min = req.body.deliveryEstimateMinMinutes === undefined ? (settings.deliveryEstimateMinMinutes ?? 10) : req.body.deliveryEstimateMinMinutes;
        const max = req.body.deliveryEstimateMaxMinutes === undefined ? (settings.deliveryEstimateMaxMinutes ?? 20) : req.body.deliveryEstimateMaxMinutes;
        if (!validateDeliveryEstimate(min, max)) {
          return res.status(400).json({ message: "Delivery estimate must contain whole minutes from 1 to 1440, with the minimum no greater than the maximum." });
        }
        settings.deliveryEstimateMinMinutes = min;
        settings.deliveryEstimateMaxMinutes = max;
      }

      const commissionInputs = [
        ["Vendor", req.body.vendorCommissionRate],
        ["Delivery rider", req.body.riderCommissionRate],
        ["Ride-hailing driver", req.body.rideDriverCommissionRate]
      ];
      for (const [label, value] of commissionInputs) {
        if (value !== undefined) {
          const rate = Number(value);
          if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
            return res.status(400).json({
              message: `${label} commission rate must be between 0 and 100 percent.`
            });
          }
        }
      }

      settings.vendorCommissionRate =
        Number(
          req.body.vendorCommissionRate ??
          settings.vendorCommissionRate
        );

      settings.riderCommissionRate =
        Number(
          req.body.riderCommissionRate ??
          settings.riderCommissionRate
        );

      settings.rideDriverCommissionRate =
        Number(
          req.body.rideDriverCommissionRate ??
          settings.rideDriverCommissionRate ??
          settings.riderCommissionRate
        );

      settings.supportEmail =
        req.body.supportEmail ??
        settings.supportEmail;

      settings.supportPhone1 =
        req.body.supportPhone1 ??
        settings.supportPhone1;

      settings.supportPhone2 =
        req.body.supportPhone2 ??
        settings.supportPhone2;

        settings.supportPhone3 =
        req.body.supportPhone3 ??
        settings.supportPhone3;

      settings.supportPhone4 =
        req.body.supportPhone4 ??
        settings.supportPhone4;

      settings.supportPhone5 =
        req.body.supportPhone5 ??
        settings.supportPhone5;

      settings.businessLocation =
        req.body.businessLocation ??
        settings.businessLocation;

      settings.workingHours =
        req.body.workingHours ??
        settings.workingHours;

      settings.shopRegistrationFee =
      Number(
        req.body.shopRegistrationFee ??
        settings.shopRegistrationFee
      );

      settings.riderRegistrationFee =
        Number(
          req.body.riderRegistrationFee ??
          settings.riderRegistrationFee
        );

      settings.flatDeliveryFee =
        Number(
          req.body.flatDeliveryFee ??
          settings.flatDeliveryFee
        );

      settings.perKmRate =
        Number(
          req.body.perKmRate ??
          settings.perKmRate
        );

      if (
          req.body.shopRegistrationPaymentRequired !== undefined
        ) {
          settings.shopRegistrationPaymentRequired =
            req.body.shopRegistrationPaymentRequired === true ||
            req.body.shopRegistrationPaymentRequired === "true";
        }

        if (
            req.body.riderRegistrationPaymentRequired !== undefined
          ) {
            settings.riderRegistrationPaymentRequired =
              req.body.riderRegistrationPaymentRequired === true ||
              req.body.riderRegistrationPaymentRequired === "true";
          }

        settings.rideFlatFee =
        Number(
        req.body.rideFlatFee ??
        settings.rideFlatFee
        );

        settings.ridePerKmRate =
        Number(
        req.body.ridePerKmRate ??
        settings.ridePerKmRate
        );

        settings.rideDriverRegistrationFee =
        Number(
        req.body.rideDriverRegistrationFee ??
        settings.rideDriverRegistrationFee
        );

        if (
          req.body.rideDriverRegistrationPaymentRequired !== undefined
        ) {
          settings.rideDriverRegistrationPaymentRequired =
            req.body.rideDriverRegistrationPaymentRequired === true ||
            req.body.rideDriverRegistrationPaymentRequired === "true";
        }

        settings.autoPayoutEnabled =
        req.body.autoPayoutEnabled ??
        settings.autoPayoutEnabled;

      settings.settlementFrequency =
        req.body.settlementFrequency ??
        settings.settlementFrequency;

      settings.settlementHour =
        Number(
          req.body.settlementHour ??
          settings.settlementHour
        );

      settings.minimumSettlementAmount =
        Number(
          req.body.minimumSettlementAmount ??
          settings.minimumSettlementAmount
        );

      settings.retryFailedSettlements =
        req.body.retryFailedSettlements ??
        settings.retryFailedSettlements;

        const allowedPaymentModes = [
  "direct_vendor",
  "paystack_split"
];

const allowedEnvironments = [
  "test",
  "live"
];

if (
  req.body.paymentMode !== undefined &&
  !allowedPaymentModes.includes(
    req.body.paymentMode
  )
) {
  return res.status(400).json({
    message:
      "Invalid payment mode"
  });
}

if (
  req.body.paystackEnvironment !== undefined &&
  !allowedEnvironments.includes(
    req.body.paystackEnvironment
  )
) {
  return res.status(400).json({
    message:
      "Invalid Paystack environment"
  });
}

if (
  req.body.paystackSplitEnabled !== undefined &&
  typeof req.body.paystackSplitEnabled !== "boolean"
) {
  return res.status(400).json({
    message:
      "Paystack split status must be true or false"
  });
}

        settings.paymentMode =
  req.body.paymentMode ??
  settings.paymentMode;

settings.paystackEnvironment =
  req.body.paystackEnvironment ??
  settings.paystackEnvironment;

settings.paystackSplitEnabled =
  req.body.paystackSplitEnabled ??
  settings.paystackSplitEnabled;

        settings.termsAndConditions =
  req.body.termsAndConditions ??
  settings.termsAndConditions;

      await settings.save();

      res.json({
        message: "Settings updated",
        settings
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// APPROVE RIDER
// ====================================

router.put(
  "/riders/:id/approve",
  adminMiddleware,
  requireAdminRole(
    "owner",
    "cofounder"
  , "staff"),
  async (req, res) => {

    try {

      const rider =
        await Rider.findById(
          req.params.id
        );

      if (!rider) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      rider.isApproved = true;
rider.isActive = true;

await rider.save();

res.json({
  message: "Rider approved",
  rider
});

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


// ====================================
// SUSPEND RIDER
// ====================================

router.put(
  "/riders/:id/suspend",
  adminMiddleware,

  requireAdminRole("owner", "cofounder"),

  async (req, res) => {

    try {

      const rider =
        await Rider.findById(
          req.params.id
        );

      if (!rider) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      rider.isActive = false;
      rider.sessionVersion=Number(rider.sessionVersion||0)+1;

      await rider.save();

      res.json({
        message: "Rider suspended",
        rider
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


// ====================================
// ACTIVATE RIDER
// ====================================

router.put(
  "/riders/:id/activate",
  adminMiddleware,

  requireAdminRole("owner", "cofounder"),

  async (req, res) => {

    try {

      const rider =
        await Rider.findById(
          req.params.id
        );

      if (!rider) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      rider.isActive = true;

      await rider.save();

      res.json({
        message: "Rider activated",
        rider
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// DELETE SHOP
// ====================================

router.delete(
  "/shops/:id",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      const shop =
        await Shop.findById(req.params.id);

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const pendingOrders =
  await Order.find({
    shopId: shop._id,
    status: "delivered",
    paymentStatus: "confirmed",
    vendorCommissionStatus: {
      $ne: "paid"
    }
  });

      if (pendingOrders.length > 0) {
        return res.status(400).json({
          message:
            "Cannot delete shop with unpaid commission owed to Mieza."
        });
      }

      await Shop.findByIdAndDelete(req.params.id);

      res.json({
        message: "Shop deleted successfully"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


// ====================================
// DELETE RIDER
// ====================================

router.delete(
  "/riders/:id",
  adminMiddleware,

  requireAdminRole(
    "owner"
  ),

  async (req, res) => {

    try {

      const rider =
        await Rider.findById(req.params.id);

      if (!rider) {
        return res.status(404).json({
          message: "Rider not found"
        });
      }

      const pendingOrders =
  await Order.find({
    riderId: rider._id,
    status: "delivered",
    riderCommissionStatus: {
      $ne: "paid"
    }
  });

      if (pendingOrders.length > 0) {
        return res.status(400).json({
          message:
            "Cannot delete rider with unpaid commission owed to Mieza."
        });
      }

      await Rider.findByIdAndDelete(req.params.id);

      res.json({
        message: "Rider deleted successfully"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// ADMIN NOTIFICATIONS
// ====================================

router.get(
  "/notifications",
  adminMiddleware,
  async (req, res) => {

    try {

      const pendingShops =
        await Shop.find({
          isApproved: false
        }).sort({
          createdAt: -1
        });

      const pendingRiders =
        await Rider.find({
          isApproved: false
        }).sort({
          createdAt: -1
        });

      const pendingRideQuery = { status: "searching", driverId: null };
      const pendingRides = await Ride.find(pendingRideQuery).sort({ createdAt: -1 }).limit(20)
        .select("_id pickupLocation destinationLocation vehicleType rideFare createdAt");

      const orderAlerts = await require("../models/Notification").find({shopId:null,orderId:{$ne:null}}).sort({createdAt:-1}).limit(100).lean();
      const unread = await require("../services/adminNotificationReceipts").unread(req.admin.id,{order:orderAlerts,shop:pendingShops,rider:pendingRiders,ride:pendingRides});
      const alertOrders = await Order.find({_id:{$in:unread.order.map(n=>n.orderId)}}).select("shopId customerName items.name items.quantity status createdAt").lean();
      const alertMap = new Map(alertOrders.map(o=>[String(o._id),o]));
      res.json({
        orderAlerts:unread.order.map(n=>({...n,order:alertMap.get(String(n.orderId))})),
        pendingShops:
          unread.shop.map(shop => ({
            type: "shop",
            id: shop._id,
            name: shop.shopName,
            phone: shop.phone,
            email: shop.email,
            createdAt: shop.createdAt
          })),

        pendingRiders:
          unread.rider.map(rider => ({
            type: "rider",
            id: rider._id,
            name: rider.fullName,
            phone: rider.phone,
            email: rider.email,
            vehicleType: rider.vehicleType,
            createdAt: rider.createdAt
          })),

        pendingRides: unread.ride.map(ride => ({
          _id: ride._id,
          pickupLocation: typeof ride.pickupLocation === "string" ? ride.pickupLocation : ride.pickupLocation?.address || "Pickup unavailable",
          destinationLocation: typeof ride.destinationLocation === "string" ? ride.destinationLocation : ride.destinationLocation?.address || "Destination unavailable",
          vehicleType: ride.vehicleType,
          rideFare: ride.rideFare,
          createdAt: ride.createdAt
        })),

        totalPending:
          unread.shop.length + unread.rider.length + unread.ride.length + unread.order.length

      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to load administrator notifications."
      });

    }

  }
);


router.post(
  "/notifications/dismiss",
  adminMiddleware,
  require("../utils/security").rateLimit({windowMs:60000,max:30,key:req=>req.admin.id}),
  async (req,res)=>{
    const receipts=require("../services/adminNotificationReceipts");
    const keys=receipts.parseKeys(req.body?.keys);
    if(!keys)return res.status(400).json({message:"Choose between 1 and 100 valid notifications."});
    try{
      const dismissed=await receipts.dismiss(req.admin.id,keys);
      return res.json({dismissed});
    }catch(error){
      console.warn("Admin notification receipt failed:",error.name);
      return res.status(500).json({message:"Unable to save read status. Please try again."});
    }
  }
);


// ====================================
// CREATE CO-FOUNDER ADMIN
// ====================================

router.post(
  "/admin-users",

  adminMiddleware,

  requireAdminRole("owner"),

  async (req, res) => {

    try {

      const name =
        String(
          req.body.name || ""
        ).trim();

      const email =
        String(
          req.body.email || ""
        )
          .trim()
          .toLowerCase();

          const phone =
  String(
    req.body.phone || ""
  ).trim();

      const password =
        String(
          req.body.password || ""
        );
      const requestedRole = String(req.body.role || "cofounder").toLowerCase();
      if (!["cofounder", "staff", "support"].includes(requestedRole)) {
        return res.status(400).json({ message: "Choose co-founder, staff or customer support access." });
      }

      if (
  !name ||
  !email ||
  !phone ||
  !password
) {
  return res.status(400).json({
    message:
      "Name, email, phone and password are required"
  });
}

      if(requestedRole==="support"){
        if(req.admin.transport!=="cookie"||req.admin.mfa!==true)return res.status(403).json({message:"Owner MFA is required to create support accounts."});
        const numbers=await require("../services/supportChat").store.contacts();
        if(!numbers.includes(require("../utils/checkoutPolicy").normalizePhone(phone)))return res.status(400).json({message:"Add this support line in Settings first."});
      }
      const emailPattern =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

if (!emailPattern.test(email)) {
  return res.status(400).json({
    message:
      "Enter a valid email address"
  });
}


      if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {

        return res.status(400).json({
          message:
            "Password must be at least 12 characters and at most 72 UTF-8 bytes"
        });

      }

      const existing =
        await Admin.findOne({
          email
        });

      if (existing) {

        return res.status(409).json({
          message:
            "An admin with this email already exists"
        });

      }

      const hashedPassword =
        await bcrypt.hash(
          password,
          12
        );

      const admin =
        await Admin.create({
          name,
          email,
          phone,
          password:
            hashedPassword,

          role:
            requestedRole,

          isActive:
            true,

            mustChangePassword: true,

          createdBy:
            req.admin.id
        });

      res.status(201).json({
        message:
          requestedRole === "support" ? "Support account created" : requestedRole === "staff" ? "Staff account created" : "Co-founder account created",

        admin: {
          id:
            admin._id,

          name:
            admin.name,

          email:
            admin.email,

            phone:
              admin.phone,

          role:
            admin.role,

          isActive:
            admin.isActive
        }
      });

    } catch (err) {

      console.log(
        "Create admin error:",
        err
      );

      res.status(500).json({
        message:
          "Unable to create admin account"
      });

    }

  }
);



// ====================================
// LIST ADMIN ACCOUNTS
// ====================================

router.get(
  "/admin-users",

  adminMiddleware,

  requireAdminRole("owner"),

  async (req, res) => {

    try {

      const admins =
        await Admin.find()
          .select(
  "_id name email phone role isActive lastLoginAt createdAt"
)
          .sort({
            createdAt: -1
          });

      res.json(admins);

    } catch (err) {

      res.status(500).json({
        message:
          "Unable to load admin accounts"
      });

    }

  }
);



// ====================================
// ENABLE OR DISABLE ADMIN ACCOUNT
// ====================================

router.put(
  "/admin-users/:id/status",

  adminMiddleware,

  requireAdminRole("owner"),

  async (req, res) => {

    try {

      const admin =
        await Admin.findById(
          req.params.id
        );

      if (!admin) {

        return res.status(404).json({
          message:
            "Admin account not found"
        });

      }

      if (
        admin.role === "owner"
      ) {

        return res.status(400).json({
          message:
            "The owner account cannot be disabled here"
        });

      }

      if (
  typeof req.body.isActive !==
  "boolean"
) {
  return res.status(400).json({
    message:
      "isActive must be true or false"
  });
}

admin.isActive =
  req.body.isActive;
admin.sessionVersion=Number(admin.sessionVersion||0)+1;

      await admin.save();

      res.json({
        message:
          admin.isActive
            ? "Admin account activated"
            : "Admin account disabled"
      });

    } catch (err) {

      res.status(500).json({
        message:
          "Unable to update admin account"
      });

    }

  }
);


router.get(
  "/ride-drivers",
  adminMiddleware,
  async (req, res) => {
    try {

      // Every dashboard admin can read all driver registrations.
      const drivers =
        await RideDriver.find({})
          .select("-password -__v")
          .sort({ createdAt: -1 });

      res.json(drivers);

    } catch (err) {

      res.status(500).json({
        message: "Unable to load ride drivers"
      });

    }
  }
);


router.put(
  "/ride-drivers/:id/approve",
  adminMiddleware,
  requireAdminRole("owner", "cofounder", "staff"),
  async (req, res) => {

    try {

      const driver =
        await RideDriver.findById(req.params.id);

      if (!driver) {
        return res.status(404).json({
          message: "Ride driver not found"
        });
      }

      driver.isApproved = true;
      driver.isActive = true;

      await driver.save();

      res.json({
        message: "Ride driver approved",
        driver
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


router.put(
  "/ride-drivers/:id/suspend",
  adminMiddleware,
  requireAdminRole("owner", "cofounder"),
  async (req, res) => {

    try {

      const driver =
        await RideDriver.findById(req.params.id);

      if (!driver) {
        return res.status(404).json({
          message: "Ride driver not found"
        });
      }

      driver.isActive = false;

      await driver.save();

      res.json({
        message: "Ride driver suspended"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


router.put(
  "/ride-drivers/:id/activate",
  adminMiddleware,
  requireAdminRole("owner", "cofounder"),
  async (req, res) => {

    try {

      const driver =
        await RideDriver.findById(req.params.id);

      if (!driver) {
        return res.status(404).json({
          message: "Ride driver not found"
        });
      }

      driver.isActive = true;

      await driver.save();

      res.json({
        message: "Ride driver activated"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


router.delete(
  "/ride-drivers/:id",
  adminMiddleware,
  requireAdminRole("owner"),
  async (req, res) => {

    try {

      const driver =
        await RideDriver.findById(req.params.id);

      if (!driver) {
        return res.status(404).json({
          message: "Ride driver not found"
        });
      }

      await RideDriver.findByIdAndDelete(
        req.params.id
      );

      res.json({
        message:
          "Ride driver deleted successfully"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// ====================================
// RIDE ACTIVITY (READ-ONLY DASHBOARD)
// ====================================
// Owner and co-founder may view activity; this endpoint never mutates rides.
router.get(
  "/ride-activity",
  adminMiddleware,
  async (req, res) => {
    try {
      const allowedStatuses = new Set([
        "searching", "accepted", "arrived", "ongoing",
        "completed", "cancelled", "expired"
      ]);
      const status = String(req.query.status || "").trim().toLowerCase();
      const query = {};
      if (status && status !== "all") {
        if (!allowedStatuses.has(status)) {
          return res.status(400).json({ message: "Invalid ride status filter." });
        }
        query.status = status;
      }

      const requestedLimit = Number.parseInt(req.query.limit, 10);
      const limit = Number.isFinite(requestedLimit)
        ? Math.min(Math.max(requestedLimit, 1), 500)
        : 250;

      const rides = await Ride.find(query)
        .sort({ createdAt: -1 })
        .limit(limit)
        .select("_id customerId driverId pickupLocation destinationLocation vehicleType estimatedDistance estimatedDuration rideFare driverCommission driverEarnings status paymentMethod paid offeredTo createdAt updatedAt")
        .populate("customerId", "fullName name email phone")
        .populate("driverId", "fullName email phone vehicleType vehicleBrand vehicleModel vehicleColor plateNumber");

      res.json({
        rides: rides.map((ride) => {
          const item = ride.toObject();
          return {
            ...item,
            customer: item.customerId || null,
            driver: item.driverId || null
          };
        }),
        count: rides.length,
        limit,
        status: status || "all"
      });
    } catch (err) {
      console.error("Admin ride activity error:", err.name || "Error");
      res.status(500).json({ message: "Unable to load ride activity." });
    }
  }
);

router.get("/operating-countries", adminMiddleware, async (req,res) => {
  try {
    const rows = await Shop.aggregate([
      {$group:{_id:{$ifNull:["$country","GH"]},registered:{$sum:1},active:{$sum:{$cond:[{$and:[{$eq:["$isApproved",true]},{$eq:["$isActive",true]}]},1,0]}}}},
      {$sort:{_id:1}}
    ]);
    res.json(rows);
  } catch(err) { res.status(500).json({message:"Unable to load countries"}); }
});
// Operational announcements to registered vendors, independent of web push.
let vendorBroadcastRunning = false;
router.post('/vendor-broadcast', adminMiddleware, requireAdminRole('owner'), async (req,res) => {
  const {title,message,channels} = req.body || {};
  if(typeof title !== 'string' || !title.trim() || title.length > 100 || typeof message !== 'string' || !message.trim() || message.length > 1000 || !Array.isArray(channels) || !channels.length || channels.some(c=>!['sms','email'].includes(c))) return res.status(400).json({message:'Invalid broadcast details.'});
  if(vendorBroadcastRunning) return res.status(409).json({message:'A vendor broadcast is already running.'});
  vendorBroadcastRunning=true;
  try {
    const shops=await Shop.find({isApproved:true,isActive:true}).select('email phone').lean();
    const sms=require('../config/sms'), email=require('../config/brevo');
    const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const results={vendors:shops.length,sms:{accepted:0,failed:0,missing:0},email:{accepted:0,failed:0,missing:0}};
    const seen={sms:new Set(),email:new Set()};
    for(const shop of shops){
      for(const channel of new Set(channels)){
        const address=String((channel==='sms'?shop.phone:shop.email)||'').trim();
        if(!address){results[channel].missing++;continue;}
        const key=address.toLowerCase();if(seen[channel].has(key))continue;seen[channel].add(key);
        try {if(channel==='sms')await sms(address,`Mieza: ${title.trim()}\n${message.trim()}`);else await email(address,title.trim(),`<p>${escape(message.trim()).replace(/\n/g,'<br>')}</p>`);results[channel].accepted++;}catch(err){results[channel].failed++;}
      }
    }
    res.json(results);
  }catch(err){res.status(500).json({message:'Broadcast could not be completed. Check provider logs before retrying.'});}finally{vendorBroadcastRunning=false;}
});

module.exports = router;