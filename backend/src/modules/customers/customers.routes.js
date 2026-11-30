/**
 * RETAILQ - Customer Routes
 * Base path: /api/v1/customers
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('customers:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./customers.controller');
const validation = require('./customers.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'customers',
  roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER],
});

module.exports = router;
