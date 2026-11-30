/**
 * RETAILQ - Product Routes
 * Base path: /api/v1/products
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('products:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./products.controller');
const validation = require('./products.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'products',
  roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER],
});

module.exports = router;
