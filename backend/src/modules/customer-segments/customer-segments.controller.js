/**
 * RETAILQ - Customer Segment Controller
 * Base path: /api/v1/customer-segments
 * Read-only: rows are written directly by the ai-service, not edited
 * by hand, so there's no create/update/delete here (unlike the
 * generic buildCrudController used by hand-managed resources).
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./customer-segments.service');

const list = asyncHandler(async (req, res) => {
  const { data, meta } = await service.list(req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Customer segments fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const record = await service.getById(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Customer segment fetched successfully'));
});

const getByCustomerId = asyncHandler(async (req, res) => {
  const record = await service.getByCustomerId(req.params.customerId);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, record, record ? 'Customer segment fetched successfully' : 'Customer has not been segmented yet'));
});

module.exports = { list, getOne, getByCustomerId };
