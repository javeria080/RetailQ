/**
 * RETAILQ - Sale Routes
 * Base path: /api/v1/sales
 * ADMIN/MANAGER/CASHIER can operate the point-of-sale (create sales);
 * void/refund are restricted to ADMIN/MANAGER.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./sales.controller');
const validation = require('./sales.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER));

router.get('/', checkPermission('sales:read'), validate(validation.listQuerySchema), controller.list);
router.get('/transactions', checkPermission('sales:read'), validate(validation.listQuerySchema), controller.list);
router.get('/:id', checkPermission('sales:read'), validate(validation.idParamSchema), controller.getOne);
router.post('/', checkPermission('sales:create'), validate(validation.createSchema), controller.create);
router.patch('/:id', checkPermission('sales:update'), validate(validation.updateSchema), controller.update);
router.delete('/:id', checkPermission('sales:delete'), validate(validation.idParamSchema), controller.remove);

router.post(
  '/:id/void',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('sales:update'),
  validate(validation.idParamSchema),
  controller.voidSale
);
router.post(
  '/:id/refund',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('sales:update'),
  validate(validation.idParamSchema),
  controller.refundSale
);

module.exports = router;
