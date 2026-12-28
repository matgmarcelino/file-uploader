import { randomUUID } from "node:crypto";
import multer from "multer";

const allowedTypes = [
  "image/png",
  "image/jpeg",
  "application/pdf",
  "text/plain",
];

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (req, file, cb) => cb(null, allowedTypes.includes(file.mimetype)),
}).single("file");

export default function uploadFile(req, res, next) {
  upload(req, res, (err) => {
    if (err?.code === "LIMIT_FILE_SIZE") {
      req.uploadError = "That file is too big. The limit is 5MB.";
      return next();
    }
    if (err) return next(err);

    if (!req.file) {
      req.uploadError = "Choose a PNG, JPEG, PDF or text file.";
      return next();
    }

    req.file.filename = randomUUID();
    next();
  });
}
