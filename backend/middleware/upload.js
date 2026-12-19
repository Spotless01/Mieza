const multer = require("multer");
const { saveImage, removeImage, INPUT_TYPES } = require("../services/mediaStorage");

// Preserve req.file.path, filename and size throughout existing controllers.
// Buffer is bounded by Multer's limit; a truncated file is never uploaded.
const storage = {
  _handleFile(req, file, cb) {
    const chunks = [];
    let done = false, limited = false;
    const finish = (error, result) => {
      if (done) return;
      done = true;
      cb(error, result);
    };
    file.stream.on("limit", () => { limited = true; });
    file.stream.on("data", chunk => { if (!limited) chunks.push(chunk); });
    file.stream.on("error", finish);
    file.stream.on("end", async () => {
      if (done) return;
      if (limited || file.stream.truncated) return finish(new multer.MulterError("LIMIT_FILE_SIZE", file.fieldname));
      try {
        // Rider registration accepts only ordinary profile and vehicle photos.
        const folder = file.fieldname === "profilePhoto" ? "mieza/riders/profile" :
          file.fieldname === "vehiclePhotos" ? "mieza/riders/vehicles" : "mieza-products";
        finish(null, await saveImage(Buffer.concat(chunks), folder, file.mimetype));
      } catch (error) { finish(error); }
    });
  },
  _removeFile(req, file, cb) {
    removeImage(file).then(() => cb(null), cb);
  },
};

module.exports = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter(req, file, cb) {
    if (!INPUT_TYPES.has(file.mimetype)) return cb(new Error("Only JPG, JPEG, PNG and WEBP images are allowed."));
    cb(null, true);
  },
});
