/**
 * RETAILQ - User Routes
 * Base path: /api/v1/users
 * All routes require authentication + ADMIN role (coarse RBAC via
 * role.middleware.js). Individual write operations additionally
 * require the matching granular permission (fine-grained RBAC via
 * permission.middleware.js), demonstrating both layers working
 * together.
 */
const express = require('express');
const userController = require('./user.controller');
const validate = require('../../middlewares/validate.middleware');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const { ROLES } = require('../../config/constants');
const {
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
  listUsersQuerySchema,
} = require('./user.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/', checkPermission('users:read'), validate(listUsersQuerySchema), userController.listUsers);
router.get('/:id', checkPermission('users:read'), validate(userIdParamSchema), userController.getUser);
router.post('/', checkPermission('users:create'), validate(createUserSchema), userController.createUser);
router.patch('/:id', checkPermission('users:update'), validate(updateUserSchema), userController.updateUser);
router.delete('/:id', checkPermission('users:delete'), validate(userIdParamSchema), userController.deleteUser);

module.exports = router;
