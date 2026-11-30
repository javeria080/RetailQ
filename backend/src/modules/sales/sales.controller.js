/**
 * RETAILQ - Sale Controller
 * Base path: /api/v1/sales
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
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
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, sale, 'Sale created successfully'));
});

const update = asyncHandler(async (req, res) => {
  const sale = await saleService.update(req.params.id, req.body, req.user);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await saleService.remove(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, null, 'Sale deleted successfully'));
});

const voidSale = asyncHandler(async (req, res) => {
  const sale = await saleService.void(req.params.id, req.user?.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale voided successfully'));
});

const refundSale = asyncHandler(async (req, res) => {
  const sale = await saleService.refund(req.params.id, req.user?.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, sale, 'Sale refunded successfully'));
});

module.exports = { list, getOne, create, update, remove, voidSale, refundSale };
