/**
 * RETAILQ - Audit Log Controller
 * Base path: /api/v1/audit-logs
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./audit-logs.service');

const list = asyncHandler(async (req, res) => {
  const { data, meta } = await service.list(req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Audit log list fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const record = await service.getById(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, record, 'Audit log fetched successfully'));
});

module.exports = { list, getOne };
