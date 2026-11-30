/**
 * RETAILQ - Heatmap Analytics Routes
 * Base path: /api/v1/heatmap-analytics
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('heatmap-analytics:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./heatmap-analytics.controller');
const validation = require('./heatmap-analytics.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'heatmap-analytics',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
