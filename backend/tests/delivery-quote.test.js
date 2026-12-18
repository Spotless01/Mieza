const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "delivery-quote-test-secret";

const jwt = require("jsonwebtoken");
const {
  createDeliveryQuoteToken,
  quoteSecret,
  DELIVERY_QUOTE_TTL_SECONDS
} = require("../utils/checkoutPolicy");

test("delivery quote token binds the exact shop, coordinates and calculated fee", () => {
  const token = createDeliveryQuoteToken({
    shopId: "shop-123",
    latitude: 6.6885,
    longitude: -1.6244,
    deliveryFee: 27
  });

  const quote = jwt.verify(token, quoteSecret());
  assert.equal(quote.purpose, "delivery_quote");
  assert.equal(quote.shopId, "shop-123");
  assert.equal(quote.lat, 6.6885);
  assert.equal(quote.lng, -1.6244);
  assert.equal(quote.fee, 27);
});

test("delivery quote token expires after the defined checkout window", () => {
  const token = createDeliveryQuoteToken({
    shopId: "shop-123",
    latitude: 6.6885,
    longitude: -1.6244,
    deliveryFee: 27
  });
  const quote = jwt.decode(token);
  assert.equal(quote.exp - quote.iat, DELIVERY_QUOTE_TTL_SECONDS);
  assert.equal(DELIVERY_QUOTE_TTL_SECONDS, 20 * 60);
});

test("delivery quote token cannot be verified with the general JWT secret", () => {
  const token = createDeliveryQuoteToken({
    shopId: "shop-123",
    latitude: 6.6885,
    longitude: -1.6244,
    deliveryFee: 27
  });
  assert.throws(() => jwt.verify(token, process.env.JWT_SECRET));
});

test("delivery quote helper rejects invalid quote values", () => {
  assert.throws(() => createDeliveryQuoteToken({shopId:"shop-123",latitude:"bad",longitude:0,deliveryFee:10}), /Invalid delivery quote/);
  assert.throws(() => createDeliveryQuoteToken({shopId:"shop-123",latitude:0,longitude:0,deliveryFee:-1}), /Invalid delivery quote/);
});
