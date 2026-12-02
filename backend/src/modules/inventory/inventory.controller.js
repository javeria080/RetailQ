/**
 * RETAILQ - Inventory Controller
 * Base path: /api/v1/inventory
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const buildCrudController = require('../../common/BaseController');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./inventory.service');

const crud = buildCrudController(service, { entityName: 'Inventory' });

const create = asyncHandler(async (req, res) => {
  const record = await service.create(req.body, req.user?.id || null);
  await emitRetailEvent({
    actor: req.user,
    action: 'INVENTORY_CREATED',
    entity: 'Inventory',
    entityId: record?.id,
    title: null,
    message: null,
    newValues: { productId: record?.productId, quantity: record?.quantity },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Inventory created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const record = await service.update(req.params.id, req.body, req.user?.id || null);
  await emitRetailEvent({
    actor: req.user,
    action: 'INVENTORY_UPDATED',
    entity: 'Inventory',
    entityId: record?.id,
    title: `Inventory updated: ${record?.product?.name || 'Product'}`,
    message: `${req.user?.fullName || 'User'} set stock for ${record?.product?.name || 'product'} to ${record?.quantity} unit(s).`,
    type: 'INFO',
    link: '/inventory',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    newValues: { productId: record?.productId, quantity: record?.quantity },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, record, 'Inventory updated successfully'));
});

const listMovements = asyncHandler(async (req, res) => {
  const { data, meta } = await service.listMovements(req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Inventory movements fetched successfully', meta));
});

module.exports = {
  ...crud,
  create,
  update,
  listMovements,
};
