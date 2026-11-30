/**
 * RETAILQ - AI Assistant Controller
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const aiAssistantService = require('./ai-assistant.service');

const chat = asyncHandler(async (req, res) => {
  const result = await aiAssistantService.ask(req.user.id, req.body.message, {
    role: req.user.role,
    name: req.user.fullName,
  });
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, 'AI Assistant responded successfully'));
});

const getHistory = asyncHandler(async (req, res) => {
  const { data, meta } = await aiAssistantService.getHistory(req.user.id, req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Chat history fetched successfully', meta));
});

const clearHistory = asyncHandler(async (req, res) => {
  const result = await aiAssistantService.clearHistory(req.user.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, 'Chat history cleared'));
});

module.exports = { chat, getHistory, clearHistory };
