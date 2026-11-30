/**
 * RETAILQ - ML Model Routes
 * Base path: /api/v1/ml-models
 * Read-only registry view (list + get) for the AI Insights dashboard.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./ml-models.controller');
const validation = require('./ml-models.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

router.get('/', checkPermission('ai-insights:read'), validate(validation.listQuerySchema), controller.list);
router.get('/:id', checkPermission('ai-insights:read'), validate(validation.idParamSchema), controller.getOne);

module.exports = router;
