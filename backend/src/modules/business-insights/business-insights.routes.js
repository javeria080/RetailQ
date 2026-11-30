/**
 * RETAILQ - Business Insight Routes
 * Base path: /api/v1/business-insights
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('business-insights:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./business-insights.controller');
const validation = require('./business-insights.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'business-insights',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
