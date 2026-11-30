/**
 * RETAILQ - Audit Log Routes
 * Base path: /api/v1/audit-logs
 * READ-ONLY and ADMIN-ONLY. Same two-layer RBAC stack as every other
 * module: authorize(role) for coarse access, checkPermission(code) for
 * granular access ('audit-logs:read', granted to ADMIN only - see
 * prisma/seed.js and the add_audit_log_read_permission migration).
 *
 * GET /audit-logs        - paginated list (?search, ?userId, ?action, ?entity, ?from, ?to)
 * GET /audit-logs/:id    - single entry
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./audit-logs.controller');
const validation = require('./audit-logs.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/', checkPermission('audit-logs:read'), validate(validation.listQuerySchema), controller.list);
router.get('/:id', checkPermission('audit-logs:read'), validate(validation.idParamSchema), controller.getOne);

module.exports = router;
