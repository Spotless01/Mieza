const {identifiers}=require("../utils/publicProduct");
const {foodCategory}=require("../utils/checkoutPolicy");
const express = require("express");
const router = express.Router();
const Shop = require("../models/Shop");
const {registration,payoutFields}=require("../utils/security");
const authMiddleware = require("../middleware/authMiddleware");
const upload =
  require("../middleware/upload");

const {
  registerShop,
  getApprovedShops
} = require("../controllers/shopController");

// ✅ TEST ROUTE
router.get("/test", (req, res) => {
  res.json({ message: "Shop routes working ✅" });
});

// Register shop
router.post(
  "/register",
  registration(),
  upload.single("thumbnail"),
  registerShop
);

// Get approved shops
router.get("/", getApprovedShops);

// =====================================
// PUBLIC VENDOR PAYMENT DETAILS
// =====================================

router.get(
  "/:shopId/payment-details",
  async (req, res) => {

    try {

      const shop =
        await Shop.findOne({
          _id: req.params.shopId,
          isApproved: true,
          isActive: true
        }).select(
          [
            "shopName",
            "ownerName",
            "payoutMethod",
            "momoNumber",
            "momoName",
            "momoNetwork",
            "bankName",
            "accountName",
            "accountNumber"
          ].join(" ")
        );

      if (!shop) {
        return res.status(404).json({
          message:
            "Vendor payment details not found"
        });
      }

      if (shop.payoutMethod === "momo") {

        if (
          !shop.momoNumber ||
          !shop.momoName ||
          !shop.momoNetwork
        ) {
          return res.status(400).json({
            message:
              "This vendor has not completed their Mobile Money payment details."
          });
        }

      } else if (shop.payoutMethod === "bank") {

        if (
          !shop.bankName ||
          !shop.accountName ||
          !shop.accountNumber
        ) {
          return res.status(400).json({
            message:
              "This vendor has not completed their bank payment details."
          });
        }

      } else {

        return res.status(400).json({
          message:
            "This vendor has no valid payment method."
        });

      }

      res.json({
        shopId: shop._id,
        shopName: shop.shopName,
        ownerName: shop.ownerName,
        payoutMethod: shop.payoutMethod,

        momoNumber:
          shop.payoutMethod === "momo"
            ? shop.momoNumber
            : "",

        momoName:
          shop.payoutMethod === "momo"
            ? shop.momoName
            : "",

        momoNetwork:
          shop.payoutMethod === "momo"
            ? shop.momoNetwork
            : "",

        bankName:
          shop.payoutMethod === "bank"
            ? shop.bankName
            : "",

        accountName:
          shop.payoutMethod === "bank"
            ? shop.accountName
            : "",

        accountNumber:
          shop.payoutMethod === "bank"
            ? shop.accountNumber
            : ""
      });

    } catch (err) {

      console.log(
        "Payment details error:",
        err
      );

      if (err.name === "CastError") {
        return res.status(400).json({
          message: "Invalid shop ID"
        });
      }

      res.status(500).json({
        message:
          "Unable to load vendor payment details"
      });

    }

  }
);

// Shop approval is exclusively handled by the role-protected /api/admin route.


// ==============================
// 🔥 PRODUCT ROUTES
// ==============================

// ➕ ADD PRODUCT
router.post(
  "/products",
  authMiddleware,
  upload.array("images", 8),
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.shopId
        );

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });

      }

      const name =
        String(
          req.body.name || ""
        ).trim();

      const description =
        String(
          req.body.description || ""
        ).trim();

      const category =
        String(req.body.category || "").trim();

      const allowedCategories = ["Food & Beverages", "Groceries", "Health & Beauty", "Pharmacy & Wellness", "Fashion & Clothing", "Electronics", "Phones & Accessories", "Home & Living", "Baby & Kids", "Automotive", "Building Materials", "Sports & Outdoors", "Other"];
      if (!allowedCategories.includes(category)) {
        return res.status(400).json({ message: "Please select a valid product category." });
      }

      const subcategory =
        String(req.body.subcategory || "").trim();

      const price =
        Number(
          req.body.price
        );

      if (!name) {

        return res.status(400).json({
          message:
            "Product name is required"
        });

      }

      if (
        !Number.isFinite(price) ||
        price <= 0
      ) {

        return res.status(400).json({
          message:
            "Enter a valid product price"
        });

      }

      const images =
        Array.isArray(req.files)
          ? req.files.map(
              file => file.path
            )
          : [];

      const image =
        images[0] || "";

      let identification;
      try { identification=identifiers(req.body); } catch(err){ return res.status(400).json({message:err.message}); }
      const product = {
        ...identification,
        customPriceEnabled: req.body.customPriceEnabled === "true",
        nonReturnable: foodCategory(category) || req.body.nonReturnable !== "false",
        payOnDeliveryEnabled: !foodCategory(category) && req.body.nonReturnable === "false" && req.body.payOnDeliveryEnabled === "true",
        name,
        price,
        description,
        category,
        subcategory,

        // First image kept for older frontend code
        image,

        // All uploaded product images
        images
      };

      shop.products.push(
        product
      );

      await shop.save();

      const savedProduct =
        shop.products[
          shop.products.length - 1
        ];

      res.status(201).json({
        message:
          "Product added successfully",

        product:
          savedProduct
      });

    } catch (err) {

      console.log(
        "Product upload error:",
        err
      );

      if (
        err.code ===
        "LIMIT_UNEXPECTED_FILE"
      ) {

        return res.status(400).json({
          message:
            "Use the images field when uploading product images"
        });

      }

      if (
        err.code ===
        "LIMIT_FILE_COUNT"
      ) {

        return res.status(400).json({
          message:
            "You can upload a maximum of 8 product images"
        });

      }

      res.status(500).json({
        message:
          "Unable to upload product"
      });

    }

  }
);

// ✏️ EDIT PRODUCT
router.put(
  "/products/:productId",
  authMiddleware,
  (req,res,next)=>{ if (!req.is("multipart/form-data")) return next(); upload.array("images",8)(req,res,err=>err?res.status(400).json({message:err.message||"Image upload failed"}):next()); },
  async (req, res) => {

    try {

      const shop = await Shop.findById(req.shopId);

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const product = shop.products.id(
        req.params.productId
      );

      if (!product) {
        return res.status(404).json({
          message: "Product not found"
        });
      }

      let identification;
      try { identification=identifiers(req.body); } catch(err){ return res.status(400).json({message:err.message}); }
      for(const [key,value] of Object.entries(identification)) product[key]=value;
      const {
  name,
  price,
  description,
  category,
  subcategory
} = req.body;

if (
  name !== undefined
) {
  if (!String(name).trim()) return res.status(400).json({message:"Product name is required"});
  product.name = String(name).trim();
}

if (
  price !== undefined
) {

  const numericPrice =
    Number(price);

  if (
    !Number.isFinite(
      numericPrice
    ) ||
    numericPrice <= 0
  ) {

    return res.status(400).json({
      message:
        "Enter a valid product price"
    });

  }

  product.price =
    numericPrice;
}

if (
  description !== undefined
) {
  product.description =
    String(
      description
    ).trim();
}

if (category !== undefined) {
  product.category = String(category).trim() || "Other";
}

if (subcategory !== undefined) {
  product.subcategory = String(subcategory).trim();
}

      if (req.is("multipart/form-data")) {
        for (const key of ["customPriceEnabled","inStock","nonReturnable","payOnDeliveryEnabled"]) {
          if (req.body[key] === "true" || req.body[key] === "false") req.body[key] = req.body[key] === "true";
        }
      }
      if (req.files?.length) {
        product.images = req.files.map(file=>file.path);
        product.image = product.images[0];
      } else if (req.body.imageUrl !== undefined) {
        let url; try { url = new URL(req.body.imageUrl); } catch { return res.status(400).json({message:"Invalid image link"}); }
        if (url.protocol !== "https:" || url.username || url.password) return res.status(400).json({message:"Use a valid HTTPS image link"});
        product.images = [url.href]; product.image = url.href;
      }
      if (req.body.customPriceEnabled !== undefined) {
        if (typeof req.body.customPriceEnabled !== "boolean") return res.status(400).json({message:"Invalid flexible price setting"});
        product.customPriceEnabled = req.body.customPriceEnabled;
      }
      if (req.body.inStock !== undefined) {
        if (typeof req.body.inStock !== "boolean") return res.status(400).json({message:"Invalid stock status"});
        product.inStock = req.body.inStock;
      }
      for(const key of ["nonReturnable","payOnDeliveryEnabled"]){if(req.body[key]!==undefined){if(typeof req.body[key]!=="boolean")return res.status(400).json({message:"Invalid payment eligibility"});product[key]=req.body[key];}}
      if(foodCategory(product.category))product.nonReturnable=true;
      if(product.nonReturnable!==false)product.payOnDeliveryEnabled=false;
      await shop.save();

      res.json(product);

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });
    }
  }
);

// ❌ DELETE PRODUCT
router.delete(
  "/products/:productId",
  authMiddleware,
  async (req, res) => {

    try {

      const shop = await Shop.findById(req.shopId);

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      shop.products = shop.products.filter(
        p => p._id.toString() !== req.params.productId
      );

      await shop.save();

      res.json({
        message: "Product deleted"
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });
    }
  }
);

router.put(
  "/payout-details",
  authMiddleware,
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(
          req.shopId
        );

      if (!shop) {

        return res.status(404).json({
          message:
            "Shop not found"
        });

      }

      let fields;
      try { fields=payoutFields(req.body); } catch(error) { return res.status(400).json({message:error.message}); }
      // Recipient codes are managed by the owner; do not let stale automated payout details persist.
      const changed=Object.keys(fields).some(k=>String(shop[k]||"")!==fields[k]);
      if(changed && (shop.paystackRegistered || shop.paystackRecipientCode || shop.paystackSubaccountCode)) return res.status(409).json({message:"Contact Mieza support to change registered payout details."});
      Object.assign(shop,fields);

      await shop.save();

      res.json({
        message:
          "Payout details updated"
      });

    } catch (err) {

      res.status(500).json({
        message:
          err.message
      });

    }

  }
);


// ✅ EXPORT LAST
// =====================================
// GET CURRENT LOGGED-IN SHOP
// =====================================

router.get(
  "/my-shop",
  authMiddleware,
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(req.shopId);

      if (!shop) {

        return res.status(404).json({
          message: "Shop not found"
        });
      }

      res.json(shop);

    } catch (err) {

      console.error("Request failed:", err.name || "Error");

      res.status(500).json({
        message: "Server error"
      });
    }
  }
);

// =====================================
// UPDATE SHOP THUMBNAIL
// =====================================

router.put(
  "/thumbnail",
  authMiddleware,
  upload.single("thumbnail"),
  async (req, res) => {

    try {

      const shop =
        await Shop.findById(req.shopId);

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const thumbnailUrl =
        req.body.thumbnailUrl || "";

      if (!req.file && !thumbnailUrl) {
        return res.status(400).json({
          message:
            "Please upload an image or paste an image URL"
        });
      }

      shop.thumbnail =
        req.file
          ? req.file.path
          : thumbnailUrl;

      await shop.save();

      res.json({
        message: "Shop thumbnail updated",
        thumbnail: shop.thumbnail
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

// =====================================
// UPDATE SHOP OPENING HOURS
// =====================================

router.put(
  "/opening-hours",
  authMiddleware,
  async (req, res) => {

    try {

      const {
        openingTime,
        closingTime
      } = req.body;

      if (!openingTime || !closingTime) {
        return res.status(400).json({
          message: "Opening and closing time are required"
        });
      }

      const shop =
        await Shop.findById(req.shopId);

      if (!shop) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const days = req.body.openingDays ?? shop.openingHours?.days ?? [0,1,2,3,4,5,6];
      if (!Array.isArray(days) || !days.length || !days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return res.status(400).json({message:"Select valid operating days"});
      shop.openingHours = {
        days,
        open: openingTime,
        close: closingTime
      };

      await shop.save();

      res.json({
        message: "Opening hours updated",
        openingHours: shop.openingHours
      });

    } catch (err) {

      res.status(500).json({
        message: "Unable to complete request."
      });

    }

  }
);

module.exports = router;