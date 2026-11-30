/**
 * RETAILQ - Import Routes
 * Base path: /api/v1/imports
 * Uses the same auth stack as every other Core Retail Management
 * module (authenticate -> authorize(role) -> checkPermission ->
 * validate), plus the upload middleware for file endpoints.
 * ADMIN + MANAGER only — imports are a back-office operation.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const handleImportUpload = require('../../middlewares/upload.middleware');
const { ROLES } = require('../../config/constants');
const importController = require('./imports.controller');
const {
  typeParamSchema,
  executeOptionsSchema,
  demoDatasetQuerySchema,
  urlImportSchema,
  idParamSchema,
  listLogsQuerySchema,
} = require('./imports.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

// ---- File templates & demo dataset (no upload involved) ----
router.get(
  '/:type/template',
  checkPermission('imports:read'),
  validate(typeParamSchema),
  importController.downloadTemplate
);
router.get(
  '/:type/demo-dataset',
  checkPermission('imports:read'),
  validate(demoDatasetQuerySchema),
  importController.downloadDemoDataset
);
router.post(
  '/:type/import-demo',
  checkPermission('imports:create'),
  validate(executeOptionsSchema),
  importController.importDemoDataset
);

// ---- Preview & execute (multipart file upload) ----
router.post(
  '/:type/preview',
  checkPermission('imports:create'),
  validate(typeParamSchema),
  handleImportUpload,
  importController.preview
);
router.post(
  '/:type/execute',
  checkPermission('imports:create'),
  validate(executeOptionsSchema),
  handleImportUpload,
  importController.execute
);

// ---- Preview & execute via CSV/Excel URL ----
router.post(
  '/:type/preview-url',
  checkPermission('imports:create'),
  validate(urlImportSchema),
  importController.previewUrl
);
router.post(
  '/:type/execute-url',
  checkPermission('imports:create'),
  validate(urlImportSchema),
  importController.executeUrl
);

// ---- Import history / logs ----
router.get('/logs', checkPermission('imports:read'), validate(listLogsQuerySchema), importController.listLogs);
router.get('/logs/:id', checkPermission('imports:read'), validate(idParamSchema), importController.getLog);

// ---- Rollback ----
router.post(
  '/logs/:id/rollback',
  checkPermission('imports:delete'),
  validate(idParamSchema),
  importController.rollback
);

module.exports = router;
