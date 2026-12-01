/**
 * RETAILQ - Report Routes
 * Base path: /api/v1/reports
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('reports:<action>') for granular access.
 */
const express = require('express');
const buildCrudRoutes = require('../../common/BaseRoutes');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { handleReportFileUpload } = require('../../middlewares/reportUpload.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./reports.controller');
const validation = require('./reports.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

// Generate real files from live data & upload/download report files
router.post('/generate', checkPermission('reports:create'), validate(validation.generateSchema), controller.generate);
router.post(
  '/upload',
  checkPermission('reports:create'),
  handleReportFileUpload,
  validate(validation.uploadSchema),
  controller.upload
);
router.post(
  '/:id/upload',
  checkPermission('reports:update'),
  handleReportFileUpload,
  validate(validation.attachFileSchema),
  controller.attachFile
);
router.get('/:id/download', checkPermission('reports:read'), validate(validation.idParamSchema), controller.download);

router.use(
  '/',
  buildCrudRoutes(controller, validation, {
    resource: 'reports',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
  })
);

module.exports = router;
