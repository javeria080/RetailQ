/**
 * RETAILQ - AI Insights Controller
 * Base path: /api/v1/ai-insights
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');
const service = require('./ai-insights.service');

const train = asyncHandler(async (req, res) => {
  const { model } = req.params;
  const result = await service.trigger(model, req.body || {});
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, `AI model "${model}" job completed`));
});

// Retrain All can take minutes, so it answers 202 immediately with a job
// the client polls (GET /ai-insights/jobs/:jobId) instead of holding the
// request open.
const trainAll = asyncHandler(async (req, res) => {
  const { job, alreadyRunning } = service.startTrainAll(req.body || {});
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        job,
        alreadyRunning ? 'A Retrain All job is already running' : 'Retrain All job started'
      )
    );
});

const getJob = asyncHandler(async (req, res) => {
  const job = service.getJob(req.params.jobId);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, job, 'Training job fetched successfully'));
});

const summary = asyncHandler(async (req, res) => {
  const data = await service.getSummary();
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'AI insights summary fetched successfully'));
});

module.exports = { train, trainAll, getJob, summary };
