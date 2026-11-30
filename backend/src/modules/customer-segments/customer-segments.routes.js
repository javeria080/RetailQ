/**
 * RETAILQ - Customer Segment Routes
 * Base path: /api/v1/customer-segments
 * Read-only (see controller note) - GET list, GET :id, and a
 * convenience GET by customerId for the customer detail page.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./customer-segments.controller');
const validation = require('./customer-segments.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

router.get('/', checkPermission('ai-insights:read'), validate(validation.listQuerySchema), controller.list);
router.get(
  '/by-customer/:customerId',
  checkPermission('ai-insights:read'),
  validate(validation.customerIdParamSchema),
  controller.getByCustomerId
);
router.get('/:id', checkPermission('ai-insights:read'), validate(validation.idParamSchema), controller.getOne);

module.exports = router;
