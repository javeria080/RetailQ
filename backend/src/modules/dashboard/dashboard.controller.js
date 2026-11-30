/**
 * RETAILQ - Dashboard Controller
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const dashboardService = require('./dashboard.service');

const getStats = asyncHandler(async (req, res) => {
  const stats = await dashboardService.getStats(req.user, {
    startDate: req.query.startDate,
    endDate: req.query.endDate,
    days: req.query.days,
  });
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, stats, 'Dashboard stats fetched successfully'));
});

module.exports = { getStats };
