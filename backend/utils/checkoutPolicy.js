const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const TERMS_VERSION = "2026-12-18";
const FAILURE_REASONS = ["customer_unavailable","customer_unreachable","customer_refused","payment_not_received","wrong_address","damaged_order","unsafe_location","other"];
const normalizePhone = value => {
  const phone = String(value || "").trim().replace(/[\s()-]/g,"");
  const national = phone.replace(/^(?:\+233|233|00233|0)/,"");
  return /^[235]\d{8}$/.test(national) ? "+233"+national : null;
};
const foodCategory = category => /food|beverage|restaurant|prepared meal|catering/i.test(String(category || ""));
const podEligible = product => product?.payOnDeliveryEnabled === true && product.nonReturnable === false && !foodCategory(product.category);
const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const quoteSecret = () => crypto.createHmac("sha256",process.env.JWT_SECRET).update("mieza:delivery-quote:v1").digest("hex");
const DELIVERY_QUOTE_TTL_SECONDS = 20 * 60;
function createDeliveryQuoteToken({shopId,latitude,longitude,deliveryFee}) {
  const point=require("./coordinates").coordinates(latitude,longitude);
  const lat=point?.lat,lng=point?.lng;
  const fee = Number(deliveryFee);
  if (!shopId || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(fee) || fee < 0) {
    throw new TypeError("Invalid delivery quote details");
  }
  return jwt.sign({
    purpose: "delivery_quote",
    shopId: String(shopId),
    lat,
    lng,
    fee
  }, quoteSecret(), {expiresIn: DELIVERY_QUOTE_TTL_SECONDS});
}
const codeHash = (phone,code) => crypto.createHmac("sha256",process.env.JWT_SECRET).update(phone+":"+code).digest("hex");
const failed = ["returning_to_vendor","returned_to_vendor","delivery_failed"];
const terminal = ["delivered","cancelled","returned_to_vendor","delivery_failed"];
module.exports = {TERMS_VERSION,FAILURE_REASONS,normalizePhone,foodCategory,podEligible,digest,codeHash,quoteSecret,createDeliveryQuoteToken,DELIVERY_QUOTE_TTL_SECONDS,failed,terminal};
