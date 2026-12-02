/**
 * RETAILQ - Sale Controller
 * Base path: /api/v1/sales
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const saleService = require('./sales.service');

const list = asyncHandler(async (req, res) => {
  const { data, meta } = await saleService.list(req.query, req.user);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, data, 'Sales fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const sale = await saleService.getById(req.params.id, req.user);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const sale = await saleService.create(req.body, req.user.id);
  const customerLabel = sale?.customer?.fullName || 'Walk-in / Anonymous';
  await emitRetailEvent({
    actor: req.user,
    action: 'SALE_CREATED',
    entity: 'Sale',
    entityId: sale?.id,
    title: `New sale: ${sale?.invoiceNumber}`,
    message: `${req.user?.fullName || 'Cashier'} recorded ${sale?.invoiceNumber} (${customerLabel}) — Rs. ${Number(sale?.grandTotal || 0).toFixed(2)}.`,
    type: 'SUCCESS',
    link: '/sales',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    extraUserIds: [req.user?.id],
    newValues: { invoiceNumber: sale?.invoiceNumber, grandTotal: sale?.grandTotal, paymentMethod: sale?.paymentMethod },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, sale, 'Sale created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const sale = await saleService.update(req.params.id, req.body, req.user);
  await emitRetailEvent({
    actor: req.user,
    action: 'SALE_UPDATED',
    entity: 'Sale',
    entityId: sale?.id,
    title: null,
    message: null,
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await saleService.remove(req.params.id);
  await emitRetailEvent({
    actor: req.user,
    action: 'SALE_DELETED',
    entity: 'Sale',
    entityId: req.params.id,
    title: null,
    message: null,
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, null, 'Sale deleted successfully'));
});

const voidSale = asyncHandler(async (req, res) => {
  const sale = await saleService.void(req.params.id, req.user?.id);
  await emitRetailEvent({
    actor: req.user,
    action: 'SALE_VOIDED',
    entity: 'Sale',
    entityId: sale?.id,
    title: `Sale voided: ${sale?.invoiceNumber}`,
    message: `${req.user?.fullName || 'Manager'} voided invoice ${sale?.invoiceNumber} and restored stock.`,
    type: 'WARNING',
    link: '/sales',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    extraUserIds: sale?.userId ? [sale.userId] : [],
    newValues: { invoiceNumber: sale?.invoiceNumber, status: 'VOIDED' },
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale voided successfully'));
});

const refundSale = asyncHandler(async (req, res) => {
  const sale = await saleService.refund(req.params.id, req.user?.id);
  await emitRetailEvent({
    actor: req.user,
    action: 'SALE_REFUNDED',
    entity: 'Sale',
    entityId: sale?.id,
    title: `Sale refunded: ${sale?.invoiceNumber}`,
    message: `${req.user?.fullName || 'Manager'} refunded invoice ${sale?.invoiceNumber} and restored stock.`,
    type: 'WARNING',
    link: '/sales',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    extraUserIds: sale?.userId ? [sale.userId] : [],
    newValues: { invoiceNumber: sale?.invoiceNumber, status: 'REFUNDED' },
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale refunded successfully'));
});

module.exports = { list, getOne, create, update, remove, voidSale, refundSale };
