const multer = require("multer");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const s3Client = require("../config/s3");
const multerS3 = require("multer-s3");

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/tiff",
];

const MAX_SIZE = 10 * 1024 * 1024;

const getStorage = () => {
  if (s3Client) {
    return multerS3({
      s3: s3Client,
      bucket: process.env.AWS_S3_BUCKET,
      key: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `uploads/${uuidv4()}${ext}`);
      },
    });
  }

  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, "..", "uploads")),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${uuidv4()}${ext}`);
    },
  });
};

const upload = multer({
  storage: getStorage(),
  limits: { fileSize: MAX_SIZE },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF and image files (JPEG, PNG, WebP, TIFF) are allowed"), false);
    }
  },
});

module.exports = upload;
