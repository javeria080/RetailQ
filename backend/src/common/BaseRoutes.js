/**
 * RETAILQ - Base CRUD Route Factory
 * Wires the 5 standard REST endpoints (GET list, GET :id, POST,
 * PATCH :id, DELETE :id) onto an Express router using the existing
 * auth stack (authenticate -> authorize(role) -> checkPermission ->
 * validate). Each module's `<name>.routes.js` calls this and can
 * still `router.use()` extra routes before/after.
 */
const express = require('express');
const authenticate = require('../middlewares/auth.middleware');
const authorize = require('../middlewares/role.middleware');
const checkPermission = require('../middlewares/permission.middleware');
const validate = require('../middlewares/validate.middleware');

/**
 * @param {object} controller - result of buildCrudController()
 * @param {object} validation - { createSchema, updateSchema, idParamSchema, listQuerySchema }
 * @param {object} options
 * @param {string} options.resource - permission resource prefix, e.g. 'products' -> 'products:read'
 * @param {string[]} options.roles - roles allowed to access this resource at all
 */
function buildCrudRoutes(controller, validation, { resource, roles }) {
  const router = express.Router();

  router.use(authenticate, authorize(...roles));

  router.get(
    '/',
    checkPermission(`${resource}:read`),
    validate(validation.listQuerySchema || {}),
    controller.list
  );
  router.get(
    '/:id',
    checkPermission(`${resource}:read`),
    validate(validation.idParamSchema),
    controller.getOne
  );
  router.post(
    '/',
    checkPermission(`${resource}:create`),
    validate(validation.createSchema),
    controller.create
  );
  router.patch(
    '/:id',
    checkPermission(`${resource}:update`),
    validate(validation.updateSchema),
    controller.update
  );
  router.delete(
    '/:id',
    checkPermission(`${resource}:delete`),
    validate(validation.idParamSchema),
    controller.remove
  );

  return router;
}

module.exports = buildCrudRoutes;
