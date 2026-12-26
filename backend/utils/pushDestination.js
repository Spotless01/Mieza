"use strict";

const ORIGIN = "https://miezadelivery.com";
const ORIGINS = new Set([ORIGIN, "https://www.miezadelivery.com"]);
const PUBLIC_PAGES = new Set([
  "/", "/index.html", "/product.html", "/shop.html", "/cart.html",
  "/track-order.html", "/customer-terms.html", "/shop-register.html",
  "/rider-register.html", "/ride-booking.html", "/sms-preferences.html",
  "/catalog/", "/catalog/index.html"
]);
// These patterns mirror seo/build.mjs and js/seo.js, not arbitrary .html files.
const CATALOGUE_PAGE = /^\/catalog\/(?:product-[a-f0-9]{24}-[a-f0-9]{24}|(?:vendor|service)-[a-f0-9]{24}|(?:location|category|local-category)-[a-z0-9-]{1,55}-[a-f0-9]{10})\.html$/;
function normalizeDestination(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 1024 || /[\u0000-\u001f\u007f\\]/.test(value) ||
      raw.startsWith("//") || !(raw.startsWith("/") || /^https:\/\//i.test(raw))) return null;
  // Reject ambiguous / encoded path components before URL normalisation.
  const rawPath = raw.replace(/^https:\/\/[^/?#]+/i, "").split(/[?#]/, 1)[0];
  if (/%|(?:^|\/)\.{1,2}(?:\/|$)/.test(rawPath)) return null;
  try {
    const url = new URL(raw, ORIGIN);
    if (!ORIGINS.has(url.origin) || url.username || url.password) return null;
    if (!PUBLIC_PAGES.has(url.pathname) && !CATALOGUE_PAGE.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}
module.exports = { normalizeDestination };
