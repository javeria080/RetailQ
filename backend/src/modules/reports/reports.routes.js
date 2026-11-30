/**
 * RETAILQ - Report Routes
 * Base path: /api/v1/reports
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('reports:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 * Adds POST /generate and GET /:id/download on top of the standard CRUD.
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./reports.controller');
const validation = require('./reports.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'reports',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

// Extra routes on the same router: they sit behind the authenticate +
// authorize(role) middleware buildCrudRoutes registered above.
//   POST /reports/generate      - build a real xlsx/csv report from live data
//   GET  /reports/:id/download  - authenticated download of a generated file
router.post('/generate', checkPermission('reports:create'), validate(validation.generateSchema), controller.generate);
router.get('/:id/download', checkPermission('reports:read'), validate(validation.idParamSchema), controller.download);

module.exports = router;
