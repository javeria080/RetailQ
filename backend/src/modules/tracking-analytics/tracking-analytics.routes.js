/**
 * RETAILQ - Tracking Analytics Routes
 * Base path: /api/v1/tracking-analytics
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('tracking-analytics:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./tracking-analytics.controller');
const validation = require('./tracking-analytics.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'tracking-analytics',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
