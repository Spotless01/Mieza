"use strict";
const express = require("express");
const Shop = require("../models/Shop");
const FeaturedCarousel = require("../models/FeaturedCarousel");
const adminMiddleware = require("../middleware/adminMiddleware");
const requireAdminRole = require("../middleware/requireAdminRole");
const { MAX_FEATURED, candidates, resolveSelection, validateSelection } = require("../utils/featuredProducts");

const projection = "_id shopName shopLocation currency isApproved isActive products._id products.name products.price products.description products.category products.image products.images products.inStock products.customPriceEnabled products.isActive";
const visible = { isApproved: true, isActive: true };
const homepageId = "homepage";
function createFeaturedRouter({ shops = Shop, storage = FeaturedCarousel, auth = adminMiddleware, roles = requireAdminRole("owner", "cofounder", "staff") } = {}) {
  const router = express.Router();
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const read = async () => await storage.findById(homepageId).select("revision items").lean() || { revision: 0, items: [] };
  async function catalogueFor(items) {
    if (!items.length) return new Map();
    const ids = [...new Set(items.map(ref => String(ref.shopId)))];
    return candidates(await shops.find({ ...visible, _id: { $in: ids } }).select(projection).lean());
  }

  // Public response contains only the chosen, currently eligible listing fields.
  router.get("/", async (_req, res) => {
    try {
      const state = await read();
      const items = resolveSelection(state.items, await catalogueFor(state.items));
      return res.json({ items });
    } catch (error) {
      console.error("Featured products lookup failed:", error.message);
      return res.status(503).json({ message: "Featured products unavailable." });
    }
  });

  router.get("/admin", auth, roles, async (_req, res) => {
    try {
      const [state, approvedShops] = await Promise.all([
        read(), shops.find(visible).select(projection).lean()
      ]);
      const catalogue = candidates(approvedShops);
      return res.json({
        revision: state.revision, limit: MAX_FEATURED,
        items: resolveSelection(state.items, catalogue, true),
        candidates: [...catalogue.values()].sort((a, b) => a.shopName.localeCompare(b.shopName) || a.name.localeCompare(b.name))
      });
    } catch (error) {
      console.error("Featured products admin lookup failed:", error.message);
      return res.status(503).json({ message: "Could not load featured products. Please retry." });
    }
  });

  router.put("/admin", auth, roles, async (req, res) => {
    let selection;
    try { selection = validateSelection(req.body); }
    catch (error) { return res.status(400).json({ message: error.message }); }
    try {
      const catalogue = await catalogueFor(selection.items);
      const resolved = resolveSelection(selection.items, catalogue);
      if (resolved.length !== selection.items.length) {
        return res.status(400).json({ message: "One or more products are no longer available to feature. Refresh the catalogue and remove unavailable products." });
      }
      // Compare revisions; creating the first singleton is safe because its _id is unique.
      const saved = await storage.findOneAndUpdate(
        { _id: homepageId, revision: selection.revision },
        { $set: { items: selection.items }, $inc: { revision: 1 } },
        { upsert: selection.revision === 0, new: true, runValidators: true, setDefaultsOnInsert: false }
      ).lean();
      if (!saved) return res.status(409).json({ message: "Another admin updated the carousel. Refresh and review the latest selection." });
      return res.json({ revision: saved.revision, items: resolved.map(item => ({ ...item, available: true })), message: "Featured products published." });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: "Another admin updated the carousel. Refresh and review the latest selection." });
      console.error("Featured products update failed:", error.message);
      return res.status(500).json({ message: "Could not confirm publication. Refresh the carousel before trying again." });
    }
  });
  return router;
}

module.exports = createFeaturedRouter();
module.exports.createFeaturedRouter = createFeaturedRouter;
