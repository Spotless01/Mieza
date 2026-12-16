const multer = require("multer");
const cloudinary = require("../config/cloudinary");

const storage = {
  _handleFile(req, file, cb) {
    let completed = false;

    const finish = (error, result) => {
      if (completed) return;
      completed = true;
      cb(error, result);
    };

    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "mieza-products",
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
      },
      (error, result) => {
        if (error) {
          return finish(error);
        }

        if (!result) {
          return finish(new Error("Image upload failed."));
        }

        finish(null, {
          path: result.secure_url,
          filename: result.public_id,
          size: result.bytes,
        });
      }
    );

    stream.on("error", finish);

    file.stream.on("error", (error) => {
      stream.destroy();
      finish(error);
    });

    file.stream.pipe(stream);
  },

  _removeFile(req, file, cb) {
    if (!file.filename) {
      return cb(null);
    }

    cloudinary.uploader.destroy(
      file.filename,
      { resource_type: "image" },
      (error) => cb(error || null)
    );
  },
};

const allowedTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const upload = multer({
  storage,

  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },

  fileFilter(req, file, cb) {
    if (!allowedTypes.has(file.mimetype)) {
      return cb(
        new Error("Only JPG, JPEG, PNG and WEBP images are allowed.")
      );
    }

    cb(null, true);
  },
});

module.exports = upload;