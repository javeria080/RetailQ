/**
 * RETAILQ - Sales Anomaly Routes
 * Base path: /api/v1/sales-anomalies
 * Read + one workflow action (mark reviewed) - no create/delete since
 * anomalies are system-generated, and no free-form update since only
 * the review status is ever meant to change from the Node side.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./sales-anomalies.controller');
const validation = require('./sales-anomalies.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

router.get('/', checkPermission('ai-insights:read'), validate(validation.listQuerySchema), controller.list);
router.get('/:id', checkPermission('ai-insights:read'), validate(validation.idParamSchema), controller.getOne);
router.patch('/:id/review', checkPermission('ai-insights:update'), validate(validation.idParamSchema), controller.review);

module.exports = router;
