/**
 * RETAILQ - Supplier Routes
 * Base path: /api/v1/suppliers
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('suppliers:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./suppliers.controller');
const validation = require('./suppliers.validation');

const router = express.Router();
router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER));

router.get('/', checkPermission('suppliers:read'), validate(validation.listQuerySchema || {}), controller.list);
router.get('/:id', checkPermission('suppliers:read'), validate(validation.idParamSchema), controller.getOne);
router.post('/', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('suppliers:create'), validate(validation.createSchema), controller.create);
router.patch('/:id', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('suppliers:update'), validate(validation.updateSchema), controller.update);
router.delete('/:id', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('suppliers:delete'), validate(validation.idParamSchema), controller.remove);

module.exports = router;
