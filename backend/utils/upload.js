const multer = require("multer");
const Image = require("../models/Image");

const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    TYPES.includes(file.mimetype) ? cb(null, true) : cb(new Error("Only PNG, JPEG, GIF or WebP images are allowed")),
}).array("images", 5);

exports.upload = (req, res, next) =>
  parse(req, res, (err) => (err ? res.status(400).json({ message: err.message }) : next()));

exports.saveImages = async (files = []) => {
  const docs = await Image.insertMany(files.map((f) => ({ data: f.buffer, type: f.mimetype })));
  return docs.map((d) => `/uploads/${d._id}`);
};
