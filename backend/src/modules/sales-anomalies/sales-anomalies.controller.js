/**
 * RETAILQ - Sales Anomaly Controller
 * Base path: /api/v1/sales-anomalies
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./sales-anomalies.service');

const list = asyncHandler(async (req, res) => {
  const { data, meta } = await service.list(req.query);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, data, 'Sales anomalies fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const record = await service.getById(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Sales anomaly fetched successfully'));
});

const review = asyncHandler(async (req, res) => {
  const record = await service.review(req.params.id, req.user.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Sales anomaly marked as reviewed'));
});

module.exports = { list, getOne, review };
