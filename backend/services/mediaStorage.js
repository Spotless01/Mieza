const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const r2 = require("../config/r2");

const INPUT_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
function provider() {
  const value = (process.env.MEDIA_STORAGE_PROVIDER || "cloudinary").trim().toLowerCase();
  if (!["cloudinary", "r2"].includes(value)) throw new Error("Invalid MEDIA_STORAGE_PROVIDER.");
  return value;
}
function validateProvider() {
  if (provider() === "r2") r2.getR2Config();
}
async function optimizeImage(buffer) {
  const image = sharp(buffer, { limitInputPixels: 40_000_000, failOn: "error" });
  const meta = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format)) throw new Error("Only valid JPEG, PNG and WebP images are supported.");
  if ((meta.pages || 1) > 1) throw new Error("Animated uploads are not supported.");
  // Auto-orient, preserve aspect ratio and remove original metadata (including GPS).
  return image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 }).toBuffer();
}
async function saveImage(buffer, folder, mime) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || !INPUT_TYPES.has(mime)) {
    throw new Error("Select a valid JPG, PNG or WebP image.");
  }
  const storageProvider = provider();
  if (storageProvider === "r2") {
    const optimized = await optimizeImage(buffer);
    const key = `${folder}/${randomUUID()}.webp`;
    const path = await r2.putObject(key, optimized, "image/webp");
    return { path, filename: key, size: optimized.length, storageProvider };
  }
  const cloudinary = require("../config/cloudinary");
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder, resource_type: "image", allowed_formats: ["jpg", "jpeg", "png", "webp"],
    }, (error, result) => {
      if (error || !result) return reject(error || new Error("Image upload failed."));
      resolve({ path: result.secure_url, filename: result.public_id, size: result.bytes, storageProvider });
    });
    stream.on("error", reject);
    stream.end(buffer);
  });
}
async function removeImage(file) {
  if (!file?.filename) return;
  if (file.storageProvider === "r2") return r2.deleteObject(file.filename);
  if (file.storageProvider === "cloudinary") {
    await require("../config/cloudinary").uploader.destroy(file.filename, { resource_type: "image" });
  }
}
module.exports = { provider, validateProvider, optimizeImage, saveImage, removeImage, INPUT_TYPES };
