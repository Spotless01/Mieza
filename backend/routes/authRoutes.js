const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const Shop = require("../models/Shop");

const router = express.Router();
const {loginIp,loginAccount}=require("../utils/security");

// ===============================
// REGISTER SHOP OWNER
// ===============================
// Registration uses the validated shop registration workflow.
router.post("/register", (_req,res)=>res.status(410).json({message:"Use the Mieza shop registration page."}));

// ===============================
// LOGIN SHOP OWNER
// ===============================
router.post("/login", loginIp(), loginAccount(), async (req, res) => {

  try {

    const email =
      String(req.body.email || "")
        .trim()
        .toLowerCase();

    const password =
      String(req.body.password || "");



    // FIND SHOP
    const shop =
      await Shop.findOne({ email }).select("+password");



    if (!shop) {

      return res.status(400).json({
        message:
          "Invalid email or password"
      });

    }



    // CHECK PASSWORD
    const isMatch =
      await bcrypt.compare(
        password,
        shop.password
      );



    if (!isMatch) {

      return res.status(400).json({
        message:
          "Invalid email or password"
      });

    }

    if (!shop.isApproved) {

  return res.status(403).json({

    message:
      "Your shop is awaiting approval."

  });

}

if (!shop.isActive) {

  return res.status(403).json({

    message:
      "Your shop has been suspended."

  });

}

    // TOKEN
    const token = jwt.sign(

      {
        shopId: shop._id, sessionVersion:Number(shop.sessionVersion||0)
      },

      process.env.JWT_SECRET,

      {
        expiresIn: "7d"
      }

    );

    res.json({

      token,

      shop: {

        id: shop._id,

        shopName:
          shop.shopName,

        email:
          shop.email

      }

    });

  } catch (err) {

    console.error("Request failed:", err.name || "Error");

    res.status(500).json({
      message: "Server error"
    });

  }

});

module.exports = router;