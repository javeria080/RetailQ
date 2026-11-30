/**
 * RETAILQ - Product Recommendation Controller
 * Base path: /api/v1/product-recommendations
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./product-recommendations.service');

const list = asyncHandler(async (req, res) => {
  const { data, meta } = await service.list(req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Product recommendations fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const record = await service.getById(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, record, 'Product recommendation fetched successfully'));
});

const forProduct = asyncHandler(async (req, res) => {
  const parsed = Number(req.query.limit);
  const limit = Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 100) : 5;
  const data = await service.forProduct(req.params.productId, limit);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Recommended products fetched successfully'));
});

module.exports = { list, getOne, forProduct };
