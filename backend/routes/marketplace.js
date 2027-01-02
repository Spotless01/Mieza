const express = require("express");
const router = express.Router();
const {publicProduct}=require("../utils/publicProduct");
const mongoose = require("mongoose");
const Shop = require("../models/Shop");

const PUBLIC_SHOP_FILTER = {
  isApproved: true,
  isActive: true
};

// Flatten approved vendors' products into one marketplace catalogue.
router.get("/products", async (req, res) => {
  try {
    const shops = await Shop.find(PUBLIC_SHOP_FILTER)
      .select("shopName thumbnail shopLocation openingHours products latitude longitude country currency")
      .lean();

    const products = [];
    for (const shop of shops) {
      for (const product of (shop.products || [])) {
        products.push({
          ...publicProduct(product),
          _id: String(product._id),
          shopId: String(shop._id),
          shopName: shop.shopName,
          shopThumbnail: shop.thumbnail || "",
          shopLocation: shop.shopLocation || "",
          latitude: shop.latitude, longitude: shop.longitude, country: shop.country || "GH", currency: shop.currency || "GHS",
          openingHours: shop.openingHours || null
        });
      }
    }

    res.set("Cache-Control", "no-store");
    products.sort((a,b)=>String(a.name||"").trim().localeCompare(String(b.name||"").trim(),"en-GH",{sensitivity:"base",numeric:true})||a.shopId.localeCompare(b.shopId)||a._id.localeCompare(b._id));
    res.json(products);
  } catch (err) {
    console.error("Marketplace products error:", err);
    res.status(500).json({ message: "Unable to load marketplace products" });
  }
});

// Product detail resolves the embedded product through its vendor first when
// shopId is supplied. This avoids ambiguous scans and supports older links.
router.get("/products/:productId", async (req, res) => {
  try {
    const { productId } = req.params;
    const { shopId } = req.query;
    const validId = value => typeof value==="string" && /^[a-f0-9]{24}$/i.test(value) && mongoose.Types.ObjectId.isValid(value);
    if (!validId(productId) || (shopId !== undefined && !validId(shopId))) {
      return res.status(400).json({ message: "Invalid product or shop ID" });
    }

    const projection = "shopName thumbnail shopLocation openingHours products latitude longitude country currency";
    const filter = {...PUBLIC_SHOP_FILTER,"products._id":productId,...(shopId?{_id:shopId}:{})};
    // An explicit shop ID must never resolve a product belonging to another shop.
    // Ambiguous legacy product-only IDs must not be guessed.
    const candidates = await Shop.find(filter).select(projection).limit(2).lean();
    if(candidates.length>1) return res.status(409).json({message:"Ambiguous product ID; select the vendor."});
    const shop=candidates[0];
    if (!shop) {
      return res.status(404).json({ message: "Product not found", productId, shopId: shopId || null });
    }

    const product = (shop.products || []).find(p => String(p._id).toLowerCase() === productId.toLowerCase());
    if (!product) return res.status(404).json({ message: "Product not found", productId });

    const shopProducts = (shop.products || [])
      .filter(p => String(p._id) !== String(productId))
      .map(p => ({ ...publicProduct(p), _id: String(p._id), shopId: String(shop._id), shopName: shop.shopName, shopThumbnail: shop.thumbnail || "" }));

    res.set("Cache-Control", "no-store");
    res.json({
      product: { ...publicProduct(product), _id: String(product._id), shopId: String(shop._id), shopName: shop.shopName, shopThumbnail: shop.thumbnail || "", shopLocation: shop.shopLocation || "" },
      shop: { country: shop.country || "GH", currency: shop.currency || "GHS", _id: String(shop._id), shopName: shop.shopName, thumbnail: shop.thumbnail || "", shopLocation: shop.shopLocation || "", openingHours: shop.openingHours || null },
      shopProducts
    });
  } catch (err) {
    console.error("Marketplace product detail error:", err);
    res.status(500).json({ message: "Unable to load product details" });
  }
});

module.exports = router;
