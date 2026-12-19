const { test } = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { optimizeImage, provider, validateProvider } = require("../services/mediaStorage");
const { sourceUrl, isPublicDelivery, category, walk } = require("../scripts/migrate-cloudinary-to-r2");

test("new uploads default to Cloudinary until explicitly switched; incomplete R2 fails safely", () => {
  const old = process.env.MEDIA_STORAGE_PROVIDER, oldAccount = process.env.R2_ACCOUNT_ID;
  try {
    delete process.env.MEDIA_STORAGE_PROVIDER;
    assert.equal(provider(), "cloudinary");
    process.env.MEDIA_STORAGE_PROVIDER = "r2"; delete process.env.R2_ACCOUNT_ID;
    assert.throws(validateProvider, /R2_ACCOUNT_ID/);
    process.env.MEDIA_STORAGE_PROVIDER = "bad";
    assert.throws(provider, /Invalid/);
  } finally {
    if (old === undefined) delete process.env.MEDIA_STORAGE_PROVIDER; else process.env.MEDIA_STORAGE_PROVIDER = old;
    if (oldAccount === undefined) delete process.env.R2_ACCOUNT_ID; else process.env.R2_ACCOUNT_ID = oldAccount;
  }
});
test("oversized photo is resized and compressed to WebP with correct dimensions", async () => {
  const source = await sharp({ create: { width: 2400, height: 1200, channels: 4, background: "transparent" } }).png().toBuffer();
  const result = await optimizeImage(source);
  const metadata = await sharp(result).metadata();
  assert.equal(metadata.format,"webp");
  assert.equal(metadata.width,1600); assert.equal(metadata.height,800);
  assert.equal(metadata.hasAlpha,true);
});
test("invalid non-image buffer is rejected", async () => {
  await assert.rejects(optimizeImage(Buffer.from("<script>alert(1)</script>")));
});
test("migration accepts own Cloudinary host only; never publishes signed/private or other accounts", () => {
  const own = sourceUrl("https://res.cloudinary.com/test/image/upload/v1/photo.jpg","test");
  assert.ok(own); assert.equal(isPublicDelivery(own),true);
  assert.equal(sourceUrl("https://res.cloudinary.com.evil.test/test/image/upload/abc.jpg","test"),null);
  assert.equal(sourceUrl("https://res.cloudinary.com/other/image/upload/abc.jpg","test"),null);
  assert.equal(isPublicDelivery(sourceUrl("https://res.cloudinary.com/test/image/private/v1/photo.jpg","test")),false);
  assert.equal(isPublicDelivery(sourceUrl("https://res.cloudinary.com/test/image/upload/s--abc--/v1/photo.jpg","test")),false);
});
test("migration recognizes nested marketplace media but leaves sensitive fields for review", () => {
  assert.equal(category("shops","products.3.images.0"),"marketplace");
  assert.equal(category("orders","items.0.image"),"marketplace");
  assert.equal(category("riders","profilePhoto"),"profile");
  assert.equal(category("riders","driverLicenseImage"),"review");
  assert.equal(category("shops","ownerIdCard"),"review");
  const seen = [];
  walk({products:[{images:["url"],price:15}]}, "", (v,p)=>seen.push([v,p]));
  assert.deepEqual(seen,[["url","products.0.images.0"]]);
});
test("R2 upload returns existing controller-compatible fields and cleans up by key", async () => {
  const r2 = require("../config/r2");
  const media = require("../services/mediaStorage");
  const old = process.env.MEDIA_STORAGE_PROVIDER, put = r2.putObject, remove = r2.deleteObject;
  let savedKey, removed;
  try {
    process.env.MEDIA_STORAGE_PROVIDER = "r2";
    r2.putObject = async (key, bytes, mime) => {
      savedKey = key;
      assert.equal(mime,"image/webp");
      assert.equal((await sharp(bytes).metadata()).format,"webp");
      return "https://media.example.test/" + key;
    };
    r2.deleteObject = async key => { removed = key; };
    const buffer = await sharp({create:{width:32,height:32,channels:3,background:"#086b4a"}}).png().toBuffer();
    const result = await media.saveImage(buffer,"mieza-products","image/png");
    assert.match(savedKey,/^mieza-products\/[\w-]+\.webp$/);
    assert.equal(result.path,"https://media.example.test/" + savedKey);
    assert.equal(result.filename,savedKey);
    assert.equal(result.storageProvider,"r2");
    assert.ok(result.size > 0);
    await media.removeImage(result);
    assert.equal(removed,savedKey);
  } finally {
    r2.putObject=put; r2.deleteObject=remove;
    if (old === undefined) delete process.env.MEDIA_STORAGE_PROVIDER; else process.env.MEDIA_STORAGE_PROVIDER=old;
  }
});
