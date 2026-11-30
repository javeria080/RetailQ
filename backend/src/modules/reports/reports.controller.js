/**
 * RETAILQ - Report Controller
 * Base path: /api/v1/reports
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./reports.service');
const ApiError = require('../../common/ApiError');

const crud = buildCrudController(service, { entityName: 'Report' });

// Override `create` to default generatedBy to the authenticated user
// when the client didn't supply one.
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS } = require('../../config/constants');

const create = asyncHandler(async (req, res) => {
  const payload = { ...req.body, generatedBy: req.body.generatedBy || req.user.id };
  const record = await service.create(payload);
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Report created successfully'));
});

// POST /reports/generate - builds a real xlsx/csv file from live data.
const generate = asyncHandler(async (req, res) => {
  const record = await service.generate(req.body, req.user.id);
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Report generated successfully'));
});

const CONTENT_TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
};

// GET /reports/:id/download - authenticated download of a generated file.
const download = asyncHandler(async (req, res) => {
  const report = await service.getById(req.params.id);
  const located = service.locateFile(report.id);
  if (!located) {
    throw ApiError.notFound('This report has no generated file. Link-only reports are opened from their File URL.');
  }

  const safeName = report.title.replace(/[^a-zA-Z0-9._ -]+/g, '_').trim() || 'report';
  res.setHeader('Content-Type', CONTENT_TYPES[located.format]);
  return res.download(located.filePath, `${safeName}.${located.format}`);
});

module.exports = { ...crud, create, generate, download };
