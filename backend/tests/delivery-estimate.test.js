const { test } = require("node:test");
const assert = require("node:assert/strict");
const Settings = require("../models/Settings");
const { validateDeliveryEstimate } = require("../utils/deliveryEstimate");
const adminRouter = require("../routes/admin");
const configRouter = require("../routes/config");

function handler(router, method, path) {
  const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, path);
  return layer.route.stack.at(-1).handle;
}

async function run(fn, req = {}) {
  const reply = { code: 200, headers: {}, data: null };
  await fn(req, {
    status(code) { reply.code = code; return this; },
    set(key, value) { reply.headers[key] = value; return this; },
    json(data) { reply.data = data; return this; }
  });
  return reply;
}

test("whole minute range validation", () => {
  for (const range of [[1,1],[10,20],[30,60],[1,1440]]) assert.equal(validateDeliveryEstimate(...range), true);
  for (const range of [[0,20],[20,10],[10,1441],[1.5,20],["10",20],[null,20],[NaN,20]]) assert.equal(validateDeliveryEstimate(...range), false);
});
test("settings defaults are backward compatible", async () => {
  const settings = new Settings();
  assert.equal(settings.deliveryEstimateMinMinutes, 10);
  assert.equal(settings.deliveryEstimateMaxMinutes, 20);
  await settings.validate();
  settings.deliveryEstimateMinMinutes = 30;
  await assert.rejects(settings.validate());
});
test("owner settings write validates and persists range; public read returns only estimate", async () => {
  const originalFind = Settings.findOne;
  const settings = new Settings();
  let saved = 0;
  settings.save = async () => { await settings.validate(); saved++; return settings; };
  try {
    Settings.findOne = async () => settings;
    const update = handler(adminRouter, "put", "/settings");
    const invalid = await run(update, { body: { deliveryEstimateMinMinutes: 60, deliveryEstimateMaxMinutes: 30 } });
    assert.equal(invalid.code, 400);
    assert.equal(saved, 0);
    assert.equal(settings.deliveryEstimateMinMinutes, 10);
    const valid = await run(update, { body: { deliveryEstimateMinMinutes: 25, deliveryEstimateMaxMinutes: 50 } });
    assert.equal(valid.code, 200);
    assert.equal(saved, 1);
    assert.equal(settings.deliveryEstimateMinMinutes, 25);
    Settings.findOne = () => ({ select: async () => settings });
    const publicRead = handler(configRouter, "get", "/delivery-estimate");
    const reply = await run(publicRead);
    assert.deepEqual(reply.data, { minMinutes: 25, maxMinutes: 50 });
    assert.equal(reply.headers["Cache-Control"], "no-store");
    Settings.findOne = () => ({ select: async () => null });
    assert.deepEqual((await run(publicRead)).data, { minMinutes: 10, maxMinutes: 20 });
    Settings.findOne = () => ({ select: async () => ({ deliveryEstimateMinMinutes: 50, deliveryEstimateMaxMinutes: 25 }) });
    assert.equal((await run(publicRead)).code, 503);
  } finally {
    Settings.findOne = originalFind;
  }
});

test("product page loads current estimate and shows safe fallback on failure", async () => {
  const vm = require("node:vm");
  const fs = require("node:fs");
  const path = require("node:path");
  const source = fs.readFileSync(path.resolve(__dirname, "../../js/product-page.js"), "utf8").replace(/loadProduct\(\);\s*$/, "");
  const label = { textContent: "" };
  let successful = true;
  let payload = { minMinutes: 25, maxMinutes: 45 };
  const context = vm.createContext({
    document: { body: { dataset: {} }, getElementById: () => label },
    window: { location: { search: "" } },
    URLSearchParams, AbortController, setTimeout, clearTimeout, console,
    fetch: async (url, options) => {
      assert.ok(url.endsWith("/config/delivery-estimate"));
      assert.equal(options.cache, "no-store");
      return { ok: successful, json: async () => payload };
    }
  });
  vm.runInContext(source, context);
  await vm.runInContext("loadDeliveryEstimate()", context);
  assert.equal(label.textContent, "Est. delivery: 25–45 min");
  payload = { minMinutes: 60, maxMinutes: 60 };
  await vm.runInContext("loadDeliveryEstimate()", context);
  assert.equal(label.textContent, "Est. delivery: 60 min");
  payload = { minMinutes: 80, maxMinutes: 20 };
  await vm.runInContext("loadDeliveryEstimate()", context);
  assert.equal(label.textContent, "Delivery time varies");
  successful = false;
  await vm.runInContext("loadDeliveryEstimate()", context);
  assert.equal(label.textContent, "Delivery time varies");
});

test("admin form previews a range and blocks invalid estimates before submission", async () => {
  const vm = require("node:vm");
  const fs = require("node:fs");
  const path = require("node:path");
  const source = fs.readFileSync(path.resolve(__dirname, "../../js/admin-settings.js"), "utf8");
  const fields = new Map();
  const section = { open: false };
  let alerted = false, request = null;
  const field = id => {
    if (!fields.has(id)) fields.set(id, {
      value: "10", valueAsNumber: 10, textContent: "", validity: { valid: true },
      addEventListener() {}, closest: () => section, focus() {}
    });
    return fields.get(id);
  };
  const context = vm.createContext({
    document: { getElementById: field, addEventListener() {} },
    sessionStorage: { getItem: () => "test-token" },
    localStorage: { getItem: () => "test-token" },
    verifyAdminAccess: async () => null,
    alert: () => { alerted = true; },
    console,
    fetch: async (url, options) => {
      request = JSON.parse(options.body);
      return { ok: true, json: async () => ({ message: "Settings updated" }) };
    }
  });
  vm.runInContext(source, context);
  vm.runInContext("loadSettings = async () => {}", context);
  field("deliveryEstimateMinMinutes").valueAsNumber = 50;
  field("deliveryEstimateMaxMinutes").valueAsNumber = 25;
  await vm.runInContext("saveSettings()", context);
  assert.ok(alerted);
  assert.ok(section.open);
  assert.equal(request, null);
  field("deliveryEstimateMinMinutes").valueAsNumber = 25;
  field("deliveryEstimateMaxMinutes").valueAsNumber = 45;
  vm.runInContext("updateDeliveryEstimatePreview()", context);
  assert.match(field("deliveryEstimatePreview").textContent, /25–45/);
  await vm.runInContext("saveSettings()", context);
  assert.equal(request.deliveryEstimateMinMinutes, 25);
  assert.equal(request.deliveryEstimateMaxMinutes, 45);
});
