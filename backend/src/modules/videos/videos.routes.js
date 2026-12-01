/**
 * RETAILQ - Video Routes
 * Base path: /api/v1/videos
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('videos:<action>') for granular access.
 *
 * NOTE: Static sub-paths (/cameras, /stream/*, /webcam-capture, /upload)
 * are mounted BEFORE buildCrudRoutes' /:id routes so Express never
 * mistakes "cameras" or "stream" for a video UUID param.
 */
const fs = require('fs');
const express = require('express');
const buildCrudRoutes = require('../../common/BaseRoutes');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const handleVideoUpload = require('../../middlewares/videoUpload.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./videos.controller');
const validation = require('./videos.validation');

const router = express.Router();

// Cleanup multer temp file if validation or downstream middleware rejects.
function cleanupTempUploadOnError(err, req, res, next) {
  if (req.file?.path) {
    fs.unlink(req.file.path, () => {});
  }
  next(err);
}

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

// ---- Saved CCTV / IP Camera configs & connection testing ----
router.get('/cameras', checkPermission('videos:read'), controller.listCameras);
router.post('/cameras', checkPermission('videos:create'), validate(validation.createCameraSchema), controller.createCamera);
router.post('/cameras/test', checkPermission('videos:create'), validate(validation.testCameraSchema), controller.testCamera);
router.patch(
  '/cameras/:cameraId',
  checkPermission('videos:update'),
  validate(validation.updateCameraSchema),
  controller.updateCamera
);
router.delete(
  '/cameras/:cameraId',
  checkPermission('videos:delete'),
  validate(validation.cameraIdParamSchema),
  controller.deleteCamera
);

// ---- Live stream controls (RTSP / HTTP / server webcam) + browser webcam burst ----
router.get('/stream/status', checkPermission('videos:read'), controller.streamStatus);
router.post('/stream/test', checkPermission('videos:create'), validate(validation.testCameraSchema), controller.testCamera);
router.post('/stream/start', checkPermission('videos:create'), validate(validation.startStreamSchema), controller.startStream);
router.post('/stream/stop', checkPermission('videos:update'), controller.stopStream);
router.post(
  '/webcam-capture',
  checkPermission('videos:create'),
  validate(validation.webcamCaptureSchema),
  controller.webcamCapture
);

// ---- Existing CCTV upload + processing status/result/analytics sync ----
router.post(
  '/upload',
  checkPermission('videos:create'),
  handleVideoUpload,
  validate(validation.uploadSchema),
  cleanupTempUploadOnError,
  controller.upload
);

router.use(
  '/',
  buildCrudRoutes(controller, validation, {
    resource: 'videos',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
  })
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
