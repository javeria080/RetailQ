/**
 * RETAILQ - Forecast Routes
 * Base path: /api/v1/forecasts
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('forecasts:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./forecasts.controller');
const validation = require('./forecasts.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'forecasts',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
