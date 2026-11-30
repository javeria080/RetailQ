/**
 * RETAILQ - Video Routes
 * Base path: /api/v1/videos
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('videos:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 *
 * buildCrudRoutes() wires the standard 5 REST endpoints (GET list,
 * GET :id, POST, PATCH :id, DELETE :id) onto `/`. The CCTV upload/
 * status/result/sync-analytics routes below are added on the same
 * router afterwards - none of their paths collide with the generic
 * ones (different HTTP methods and/or path segment counts), so
 * ordering here doesn't matter for correctness.
 */
const fs = require('fs');
const buildCrudRoutes = require('../../common/BaseRoutes');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const handleVideoUpload = require('../../middlewares/videoUpload.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./videos.controller');
const validation = require('./videos.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'videos',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

// Cleanup multer temp file if validation or downstream middleware rejects.
function cleanupTempUploadOnError(err, req, res, next) {
  if (req.file?.path) {
    fs.unlink(req.file.path, () => {});
  }
  next(err);
}

// ---- CCTV pipeline: upload + processing status/result/analytics sync ----
router.post(
  '/upload',
  checkPermission('videos:create'),
  handleVideoUpload,
  validate(validation.uploadSchema),
  cleanupTempUploadOnError,
  controller.upload
);
router.post('/:id/refresh-status', checkPermission('videos:read'), validate(validation.idParamSchema), controller.refreshStatus);
router.get('/:id/result', checkPermission('videos:read'), validate(validation.idParamSchema), controller.getResult);
router.get('/:id/preview-frame', checkPermission('videos:read'), validate(validation.idParamSchema), controller.getPreviewFrame);
router.post(
  '/:id/sync-analytics',
  checkPermission('videos:update'),
  validate(validation.idParamSchema),
  controller.syncAnalytics
);

module.exports = router;
