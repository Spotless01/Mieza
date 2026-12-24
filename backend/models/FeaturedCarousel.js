"use strict";
const mongoose = require("mongoose");
const { MAX_FEATURED } = require("../utils/featuredProducts");
const refSchema = new mongoose.Schema({
  shopId: { type: String, required: true, match: /^[a-f0-9]{24}$/ },
  productId: { type: String, required: true, match: /^[a-f0-9]{24}$/ }
}, { _id: false });
const schema = new mongoose.Schema({
  _id: { type: String, required: true, enum: ["homepage"] },
  revision: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  items: { type: [refSchema], default: [], validate: [
    { validator: items => items.length <= MAX_FEATURED, message: "Too many featured products" },
    { validator: items => new Set(items.map(x => x.shopId + ":" + x.productId)).size === items.length, message: "Duplicate featured product" }
  ] }
}, { timestamps: true, versionKey: false });
module.exports = mongoose.model("FeaturedCarousel", schema);
