const express = require("express");

const router = express.Router();

const Shop = require("../models/Shop");
const Order =
  require("../models/Order");

router.get(
  "/:orderId",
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

      const shop = order.payOnDelivery && !["returning_to_vendor","returned_to_vendor","delivery_failed","cancelled"].includes(order.status) ? await Shop.findById(order.shopId).select('momoNumber momoName momoNetwork') : null;
      res.json({
        payOnDelivery:order.payOnDelivery, paymentStatus:order.paymentStatus, subtotal:order.subtotal,
        vendorPayment:shop ? {number:shop.momoNumber,name:shop.momoName,network:shop.momoNetwork} : null,

        status:
          order.status,

        notifications:
          order.customerNotifications,

        customer:
          order.customerName,

        createdAt: order.createdAt,
        deliveryFee: order.deliveryFee,
        items: order.items.map(({name,quantity,price})=>({name,quantity,price})),
        total:
          order.totalAmount

      });

    } catch (err) {

      res.status(500).json({
        message:
          err.message
      });

    }

  }
);

module.exports = router;