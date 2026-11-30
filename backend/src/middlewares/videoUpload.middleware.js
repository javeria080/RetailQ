/**
 * RETAILQ - Video Upload Middleware (Multer)
 * Used by the Videos module to accept a CCTV video file, which is
 * then streamed through to the Python cv-service (see
 * modules/videos/cv.client.js). Unlike the CSV import upload
 * (memoryStorage - files are small and parsed once), video files can
 * be hundreds of MB, so this uses diskStorage: the file lands in a
 * temp directory and is streamed (not buffered) to the cv-service,
 * then deleted regardless of outcome (see videos.service.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const ApiError = require('../common/ApiError');

const ALLOWED_EXTENSIONS = ['.mp4', '.avi', '.mov'];
const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB - keep in sync with cv-service MAX_UPLOAD_SIZE_MB

const TEMP_DIR = path.join(os.tmpdir(), 'retailq-video-uploads');
fs.mkdirSync(TEMP_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TEMP_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(
      ApiError.badRequest(`Unsupported video format "${ext}". Allowed formats: ${ALLOWED_EXTENSIONS.join(', ')}`)
    );
  }
  cb(null, true);
}

const uploadVideoFile = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter,
}).single('file');

/**
 * Wraps multer's callback-style middleware so upload errors flow
 * through the existing centralized error handler as ApiError, and
 * cleans up the temp file if anything downstream fails (see
 * videos.service.js, which also removes it on success).
 */
function handleVideoUpload(req, res, next) {
  uploadVideoFile(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(ApiError.badRequest('Video file is too large. Maximum size is 500MB.'));
      }
      return next(ApiError.badRequest(`Upload error: ${err.message}`));
    }
    if (err) return next(err);

    if (!req.file) {
      return next(ApiError.badRequest('No file uploaded. Please attach a .mp4, .avi, or .mov file.'));
    }

    next();
  });
}

module.exports = handleVideoUpload;
