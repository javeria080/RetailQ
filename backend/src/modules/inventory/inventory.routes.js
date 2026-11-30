/**
 * RETAILQ - Inventory Routes
 * Base path: /api/v1/inventory
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('inventory:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./inventory.controller');
const validation = require('./inventory.validation');

const router = express.Router();

// Movement audit log must precede /:id CRUD routes
router.get(
  '/movements',
  authenticate,
  authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER),
  checkPermission('inventory:read'),
  controller.listMovements
);

router.use(
  '/',
  buildCrudRoutes(controller, validation, {
    resource: 'inventory',
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  })
);

module.exports = router;
