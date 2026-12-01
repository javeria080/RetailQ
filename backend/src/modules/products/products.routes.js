/**
 * RETAILQ - Product Routes
 * Base path: /api/v1/products
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('products:<action>') for granular access.
 */
const express = require('express');
const buildCrudRoutes = require('../../common/BaseRoutes');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const { handleProductImageUpload } = require('../../middlewares/reportUpload.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./products.controller');
const validation = require('./products.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER));

router.post(
  '/upload-image',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('products:create'),
  handleProductImageUpload,
  controller.uploadImage
);
router.get('/images/:fileName', checkPermission('products:read'), controller.getImage);

router.use(
  '/',
  buildCrudRoutes(controller, validation, {
    resource: 'products',
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  })
);

module.exports = router;
