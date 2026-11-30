/**
 * RETAILQ - Queue Analytics Routes
 * Base path: /api/v1/queue-analytics
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('queue-analytics:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./queue-analytics.controller');
const validation = require('./queue-analytics.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'queue-analytics',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
