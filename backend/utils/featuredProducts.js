"use strict";
const MAX_FEATURED = 12;
const ID = /^[a-f0-9]{24}$/i;
const MEDIA_ORIGIN = "https://mieza.onrender.com";
const own = value => value && typeof value === "object" && !Array.isArray(value);
const text = (value, max) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const validId = value => typeof value === "string" && ID.test(value);
const key = (shopId, productId) => String(shopId).toLowerCase() + ":" + String(productId).toLowerCase();

function imageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const raw = value.trim();
    if (!/^https:\/\//i.test(raw) && !/^\/?uploads\//i.test(raw)) return "";
    const u = new URL(raw, MEDIA_ORIGIN + "/");
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}
function productImage(product) {
  return [product?.image, ...(Array.isArray(product?.images) ? product.images : [])].map(imageUrl).find(Boolean) || "";
}
function publicProduct(shop, product) {
  // Only originally public, currently listed and in-stock products with a usable image.
  if (!shop || shop.isApproved !== true || shop.isActive !== true ||
      !product || product.inStock === false || product.isActive === false) return null;
  const shopId = String(shop._id), productId = String(product._id);
  const name = text(product.name, 180), shopName = text(shop.shopName, 160), image = productImage(product);
  if (!validId(shopId) || !validId(productId) || !name || !shopName || !image ||
      typeof product.price !== "number" || !Number.isFinite(product.price) || product.price < 0) return null;
  return {
    shopId: shopId.toLowerCase(), productId: productId.toLowerCase(),
    name, shopName, image, price: product.price,
    customPriceEnabled: product.customPriceEnabled === true,
    currency: shop.currency === "GHS" || !shop.currency ? "GHS" : String(shop.currency),
    description: text(product.description, 240), category: text(product.category, 100),
    shopLocation: text(shop.shopLocation, 180)
  };
}
function candidates(shops) {
  const result = new Map();
  for (const shop of shops || []) for (const product of shop.products || []) {
    const item = publicProduct(shop, product);
    if (item) result.set(key(item.shopId, item.productId), item);
  }
  return result;
}
function resolveSelection(refs, catalogue, includeUnavailable = false) {
  return (refs || []).flatMap(ref => {
    const item = catalogue.get(key(ref.shopId, ref.productId));
    if (item) return [includeUnavailable ? { ...item, available: true } : item];
    return includeUnavailable ? [{ shopId: String(ref.shopId), productId: String(ref.productId), available: false }] : [];
  });
}
function validateSelection(body) {
  if (!own(body) || !Number.isSafeInteger(body.revision) || body.revision < 0 ||
      body.revision >= Number.MAX_SAFE_INTEGER || !Array.isArray(body.items))
    throw new Error("Send a valid selection and current revision.");
  if (body.items.length > MAX_FEATURED) throw new Error("Choose at most " + MAX_FEATURED + " featured products.");
  const seen = new Set();
  const items = body.items.map(ref => {
    if (!own(ref) || !validId(ref.shopId) || !validId(ref.productId))
      throw new Error("Every slide must reference a valid vendor and product.");
    const k = key(ref.shopId, ref.productId);
    if (seen.has(k)) throw new Error("A product can only appear once.");
    seen.add(k);
    return { shopId: ref.shopId.toLowerCase(), productId: ref.productId.toLowerCase() };
  });
  return { revision: body.revision, items };
}
module.exports = { MAX_FEATURED, key, imageUrl, publicProduct, candidates, resolveSelection, validateSelection };
