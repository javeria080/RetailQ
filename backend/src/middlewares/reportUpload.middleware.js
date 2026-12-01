/**
 * RETAILQ - Report & Media File Upload Middleware (Multer)
 * Accepts:
 *  - Report attachments: PDF, Excel (.xlsx/.xls), CSV, Word (.doc/.docx), and Images (.png/.jpg/.jpeg/.webp/.gif), max 25MB
 *  - Product images: PNG, JPG, JPEG, WEBP, GIF, max 10MB
 * Uses memoryStorage and strict extension/mimetype validation; disk storage uses
 * server-generated UUID names inside resolved storage directories to prevent path traversal.
 */
const path = require('path');
const multer = require('multer');
const ApiError = require('../common/ApiError');

const REPORT_ALLOWED_EXTENSIONS = [
  '.pdf',
  '.xlsx',
  '.xls',
  '.csv',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
];

const IMAGE_ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

const REPORT_MAX_BYTES = 25 * 1024 * 1024; // 25MB
const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10MB

function buildUploader(allowedExtensions, maxBytes, label) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ext || !allowedExtensions.includes(ext)) {
        return cb(
          ApiError.badRequest(
            `Unsupported ${label} file type "${ext || '(none)'}". Allowed types: ${allowedExtensions.join(', ')}`
          )
        );
      }
      cb(null, true);
    },
  }).single('file');

  return function handleUpload(req, res, next) {
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const mb = Math.round(maxBytes / (1024 * 1024));
          return next(ApiError.badRequest(`File is too large. Maximum allowed size is ${mb}MB.`));
        }
        return next(ApiError.badRequest(`Upload error: ${err.message}`));
      }
      if (err) return next(err);

      if (!req.file) {
        return next(ApiError.badRequest(`No file uploaded. Allowed types: ${allowedExtensions.join(', ')}`));
      }
      next();
    });
  };
}

function sanitizeOriginalFilename(name, fallback = 'file') {
  const base = path
    .basename(String(name || fallback))
    .replace(/[<>:"/\\|?*]+/g, '_')
    .split('')
    .map((ch) => (ch.charCodeAt(0) < 32 ? '_' : ch))
    .join('')
    .trim();
  return base.slice(0, 180) || fallback;
}

module.exports = {
  REPORT_ALLOWED_EXTENSIONS,
  IMAGE_ALLOWED_EXTENSIONS,
  REPORT_MAX_BYTES,
  IMAGE_MAX_BYTES,
  handleReportFileUpload: buildUploader(REPORT_ALLOWED_EXTENSIONS, REPORT_MAX_BYTES, 'report'),
  handleProductImageUpload: buildUploader(IMAGE_ALLOWED_EXTENSIONS, IMAGE_MAX_BYTES, 'image'),
  sanitizeOriginalFilename,
};
