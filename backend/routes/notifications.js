const express = require("express");
const router = express.Router();

const Notification =
  require("../models/Notification");

const Order = require("../models/Order");

const authMiddleware =
  require("../middleware/authMiddleware");


// ====================================
// VENDOR NOTIFICATIONS
// ====================================

router.get(
  "/shop",
  authMiddleware,
  async (req, res) => {

    try {

      const notifications =
        await Notification.find({

          shopId: req.shopId

        })
        .sort({ createdAt: -1 });

      const ids = notifications.map(n => n.orderId).filter(Boolean);
      const orders = await Order.find({ _id: { $in: ids }, shopId: req.shopId })
        .select("customerName items.name items.quantity subtotal payOnDelivery createdAt").lean();
      const byId = new Map(orders.map(order => [String(order._id), order]));
      res.json(notifications.map(n => ({ ...n.toObject(), orderSummary: byId.get(String(n.orderId)) || null })));

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);


// ====================================
// MARK NOTIFICATION AS READ
// ====================================

router.put(
  "/:notificationId/read",
  authMiddleware,
  async (req, res) => {

    try {

      await Notification.findOneAndDelete({ _id: req.params.notificationId, shopId: req.shopId });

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
// ADMIN NOTIFICATIONS
// ====================================

router.get(
  "/admin",
  require("../middleware/adminMiddleware"),
  async (req, res) => {

    try {

      const notifications =
        await Notification.find({
          shopId: null
        })
        .sort({ createdAt: -1 });

      res.json(notifications);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

module.exports = router;