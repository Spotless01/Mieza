const express = require("express");
const multer = require("multer");
const { saveImage, removeImage, INPUT_TYPES } = require("../services/mediaStorage");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 6 },
  fileFilter(req, file, cb) {
    if (!INPUT_TYPES.has(file.mimetype)) return cb(new Error("Only JPG, PNG and WebP photos are allowed."));
    cb(null, true);
  },
});

// These fields are existing public profile/vehicle photos, NOT ID or license scans.
router.post("/", require("../utils/security").registration(), upload.fields([
  { name: "profilePhoto", maxCount: 1 },
  { name: "vehiclePhotos", maxCount: 5 },
]), async (req, res) => {
  const uploaded = [];
  try {
    async function uploadPhoto(file, folder) {
      const result = await saveImage(file.buffer, folder, file.mimetype);
      uploaded.push(result);
      return result.path;
    }
    const profile = req.files?.profilePhoto?.[0];
    const profilePhoto = profile ? await uploadPhoto(profile, "mieza/riders/profile") : "";
    const vehiclePhotos = [];
    for (const file of req.files?.vehiclePhotos || []) {
      vehiclePhotos.push(await uploadPhoto(file, "mieza/riders/vehicles"));
    }
    return res.status(200).json({ message: "Rider images uploaded successfully.", profilePhoto, vehiclePhotos });
  } catch (err) {
    await Promise.allSettled(uploaded.map(removeImage));
    console.error("RIDER IMAGE UPLOAD ERROR:", err.name || "Error");
    return res.status(400).json({ message: "Unable to upload rider images. Use JPG, PNG or WebP." });
  }
});

module.exports = router;
