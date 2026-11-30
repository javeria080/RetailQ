/**
 * RETAILQ - Visitor Analytics Routes
 * Base path: /api/v1/visitor-analytics
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('visitor-analytics:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./visitor-analytics.controller');
const validation = require('./visitor-analytics.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'visitor-analytics',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
