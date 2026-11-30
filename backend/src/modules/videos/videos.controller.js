/**
 * RETAILQ - Video Controller
 * Base path: /api/v1/videos
 * Standard CRUD (list/getOne/create/update/remove) from
 * buildCrudController, plus the CV Service Foundation upload flow.
 */
const buildCrudController = require('../../common/BaseController');
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./videos.service');

const crud = buildCrudController(service, { entityName: 'Video' });

const upload = asyncHandler(async (req, res) => {
  const record = await service.upload(req.file, req.body);
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        record,
        'Video uploaded and accepted for processing. Poll GET /videos/:id/refresh-status for progress.'
      )
    );
});

const refreshStatus = asyncHandler(async (req, res) => {
  const record = await service.refreshStatus(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Video status refreshed successfully'));
});

const getResult = asyncHandler(async (req, res) => {
  const result = await service.getProcessingResult(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, result, 'Video processing result fetched successfully'));
});

const syncAnalytics = asyncHandler(async (req, res) => {
  const summary = await service.syncAnalytics(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, summary, 'CV analytics synced to the dashboard successfully'));
});

const getPreviewFrame = asyncHandler(async (req, res) => {
  const imageBuffer = await service.getPreviewFrame(req.params.id);
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.status(HTTP_STATUS.OK).send(imageBuffer);
});

module.exports = { ...crud, upload, refreshStatus, getResult, syncAnalytics, getPreviewFrame };
