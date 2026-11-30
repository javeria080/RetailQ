/**
 * RETAILQ - Upload Middleware (Multer)
 * Used by the Sales Import Center to accept a single CSV/Excel file
 * per request. Memory storage is used (not disk) because import files
 * are parsed once and never need to persist on disk afterwards.
 */
const multer = require('multer');
const ApiError = require('../common/ApiError');

const ALLOWED_MIME_TYPES = [
  'text/csv',
  'application/vnd.ms-excel', // .xls / some CSV clients
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
  'text/plain', // some browsers send CSV as text/plain
  'application/octet-stream', // fallback some OS/browsers use for CSV/XLSX
];

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];

function fileFilter(req, file, cb) {
  const ext = file.originalname.slice(file.originalname.lastIndexOf('.')).toLowerCase();

  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(
      ApiError.badRequest(
        `Unsupported file type "${ext}". Please upload a .csv or .xlsx file.`
      )
    );
  }

  if (file.mimetype && !ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    // Extension already validated above; mimetype is a soft secondary
    // check since browsers are inconsistent about what they send for
    // CSV/XLSX, so we don't hard-fail on mimetype alone.
  }

  cb(null, true);
}

const uploadImportFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter,
}).single('file');

/**
 * Wraps multer's callback-style middleware so upload errors flow
 * through the existing centralized error handler as ApiError.
 */
function handleImportUpload(req, res, next) {
  uploadImportFile(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(ApiError.badRequest('File is too large. Maximum size is 15MB.'));
      }
      return next(ApiError.badRequest(`Upload error: ${err.message}`));
    }
    if (err) return next(err);

    if (!req.file) {
      return next(ApiError.badRequest('No file uploaded. Please attach a .csv or .xlsx file.'));
    }

    next();
  });
}

module.exports = handleImportUpload;
