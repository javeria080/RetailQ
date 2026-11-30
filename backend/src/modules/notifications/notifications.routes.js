/**
 * RETAILQ - Notification Routes
 * Base path: /api/v1/notifications
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('notifications:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./notifications.controller');
const validation = require('./notifications.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'notifications',
  roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER],
});

module.exports = router;
