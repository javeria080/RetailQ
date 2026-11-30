/**
 * RETAILQ - Category Routes
 * Base path: /api/v1/categories
 * Uses the existing two-layer RBAC stack: authorize(role) for coarse
 * access, checkPermission('categories:<action>') for granular access
 * — same pattern as modules/users/user.routes.js.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./categories.controller');
const validation = require('./categories.validation');

const router = express.Router();
router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER));

router.get('/', checkPermission('categories:read'), validate(validation.listQuerySchema || {}), controller.list);
router.get('/:id', checkPermission('categories:read'), validate(validation.idParamSchema), controller.getOne);
router.post('/', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('categories:create'), validate(validation.createSchema), controller.create);
router.patch('/:id', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('categories:update'), validate(validation.updateSchema), controller.update);
router.delete('/:id', authorize(ROLES.ADMIN, ROLES.MANAGER), checkPermission('categories:delete'), validate(validation.idParamSchema), controller.remove);

module.exports = router;
