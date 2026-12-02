/**
 * RETAILQ - Report Controller
 * Base path: /api/v1/reports
 */
const path = require('path');
const buildCrudController = require('../../common/BaseController');
const service = require('./reports.service');
const ApiError = require('../../common/ApiError');
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');

const crud = buildCrudController(service, { entityName: 'Report' });

// Override `create` to default generatedBy to the authenticated user
// when the client didn't supply one.
const create = asyncHandler(async (req, res) => {
  const payload = { ...req.body, generatedBy: req.body.generatedBy || req.user.id };
  const record = await service.create(payload);
  await emitRetailEvent({
    actor: req.user,
    action: 'REPORT_CREATED',
    entity: 'Report',
    entityId: record?.id,
    title: `Report added: ${record?.title}`,
    message: `${req.user?.fullName || 'User'} added report "${record?.title}" (${record?.type}).`,
    type: 'INFO',
    link: '/reports',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    newValues: { title: record?.title, type: record?.type },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Report created successfully'));
});

// POST /reports/generate - builds a real xlsx/csv/pdf file from live data.
const generate = asyncHandler(async (req, res) => {
  const record = await service.generate(req.body, req.user.id);
  await emitRetailEvent({
    actor: req.user,
    action: 'REPORT_GENERATED',
    entity: 'Report',
    entityId: record?.id,
    title: `Report generated: ${record?.title}`,
    message: `${req.user?.fullName || 'User'} generated ${record?.type} "${record?.title}". Ready to download.`,
    type: 'SUCCESS',
    link: '/reports',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    newValues: { title: record?.title, type: record?.type },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Report generated successfully'));
});

// POST /reports/upload - creates a report backed by an uploaded PDF/Excel/CSV/Word/Image file.
const upload = asyncHandler(async (req, res) => {
  const record = await service.uploadReport(req.file, req.body, req.user.id);
  await emitRetailEvent({
    actor: req.user,
    action: 'REPORT_UPLOADED',
    entity: 'Report',
    entityId: record?.id,
    title: `Report uploaded: ${record?.title}`,
    message: `${req.user?.fullName || 'User'} uploaded report file "${record?.originalFileName || record?.title}".`,
    type: 'SUCCESS',
    link: '/reports',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    newValues: { title: record?.title, fileName: record?.originalFileName },
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Report file uploaded successfully'));
});

// POST /reports/:id/upload - attaches or replaces the file on an existing report row.
const attachFile = asyncHandler(async (req, res) => {
  const record = await service.attachFile(req.params.id, req.file, req.body);
  await emitRetailEvent({
    actor: req.user,
    action: 'REPORT_UPDATED',
    entity: 'Report',
    entityId: record?.id,
    title: `Report file updated: ${record?.title}`,
    message: `${req.user?.fullName || 'User'} attached a file to report "${record?.title}".`,
    type: 'INFO',
    link: '/reports',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    ipAddress: req.ip,
  });
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, record, 'Report file attached successfully'));
});

// GET /reports/:id/download - authenticated download of a generated or uploaded file.
const download = asyncHandler(async (req, res) => {
  const report = await service.getById(req.params.id);
  const located = await service.locateOrRegenerateFile(report);
  if (!located) {
    throw ApiError.notFound('This report has no stored file. Link-only reports are opened from their File URL.');
  }

  const baseRaw = report.originalFileName
    ? path.basename(report.originalFileName, path.extname(report.originalFileName))
    : report.title;
  const safeName = String(baseRaw || 'report').replace(/[^a-zA-Z0-9._ -]+/g, '_').trim() || 'report';
  const contentType = service.CONTENT_TYPES[located.format] || report.fileMimeType || 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  return res.download(located.filePath, `${safeName}.${located.format}`);
});

module.exports = { ...crud, create, generate, upload, attachFile, download };
