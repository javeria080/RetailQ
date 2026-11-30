/**
 * RETAILQ - Product Recommendation Routes
 * Base path: /api/v1/product-recommendations
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./product-recommendations.controller');
const validation = require('./product-recommendations.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER));

router.get('/', checkPermission('ai-insights:read'), validate(validation.listQuerySchema), controller.list);
router.get(
  '/for-product/:productId',
  checkPermission('ai-insights:read'),
  validate(validation.productIdParamSchema),
  controller.forProduct
);
router.get('/:id', checkPermission('ai-insights:read'), validate(validation.idParamSchema), controller.getOne);

module.exports = router;
