/**
 * RETAILQ - Import Controller
 * HTTP layer for the Sales Import Center. Delegates all parsing/
 * validation/persistence to imports.service.js.
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const ApiError = require('../../common/ApiError');
const { HTTP_STATUS } = require('../../config/constants');
const importService = require('./imports.service');

function parseImportOptions(req) {
  const rawMapping = req.body?.columnMapping ?? req.query?.columnMapping;
  let columnMapping = null;
  if (rawMapping !== undefined && rawMapping !== null && rawMapping !== '') {
    if (typeof rawMapping === 'string') {
      try {
        columnMapping = JSON.parse(rawMapping);
      } catch (_err) {
        throw ApiError.badRequest('columnMapping must be valid JSON');
      }
    } else if (typeof rawMapping === 'object') {
      columnMapping = rawMapping;
    }
  }
  const inventoryMode = (req.body?.inventoryMode || req.query?.inventoryMode || 'add') === 'set' ? 'set' : 'add';
  return {
    skipDuplicates: false,
    columnMapping,
    inventoryMode,
  };
}

const preview = asyncHandler(async (req, res) => {
  const options = parseImportOptions(req);
  const result = await importService.preview(req.params.type, req.file, options);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, 'Import file previewed successfully'));
});

const execute = asyncHandler(async (req, res) => {
  const options = parseImportOptions(req);
  const log = await importService.execute(req.params.type, req.file, req.user.id, options);
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        log,
        'Import started. Poll GET /imports/logs/:id for progress.'
      )
    );
});

const previewUrl = asyncHandler(async (req, res) => {
  const options = parseImportOptions(req);
  const file = await importService.fetchFileFromUrl(req.body.url);
  const result = await importService.preview(req.params.type, file, options);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, 'Remote import file previewed successfully'));
});

const executeUrl = asyncHandler(async (req, res) => {
  const options = parseImportOptions(req);
  const file = await importService.fetchFileFromUrl(req.body.url);
  const log = await importService.execute(req.params.type, file, req.user.id, options);
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        log,
        'Remote import started. Poll GET /imports/logs/:id for progress.'
      )
    );
});

const rollback = asyncHandler(async (req, res) => {
  const result = await importService.rollback(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, result, 'Import rolled back successfully'));
});

const listLogs = asyncHandler(async (req, res) => {
  const { data, meta } = await importService.listLogs(req.query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Import history fetched successfully', meta));
});

const getLog = asyncHandler(async (req, res) => {
  const log = await importService.getLog(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, log, 'Import log fetched successfully'));
});

const downloadTemplate = asyncHandler(async (req, res) => {
  const { fileName, csv } = importService.getTemplateCsv(req.params.type);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  return res.status(HTTP_STATUS.OK).send(csv);
});

const downloadDemoDataset = asyncHandler(async (req, res) => {
  const { days, startDate, endDate, rowCount } = req.query;
  const result = await importService.getDemoDatasetCsv(req.params.type, {
    days,
    startDate,
    endDate,
    rowCount,
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
  if (result.batchId) res.setHeader('X-Demo-Batch-Id', result.batchId);
  if (result.rowCount != null) res.setHeader('X-Demo-Row-Count', String(result.rowCount));
  if (result.startDate) res.setHeader('X-Demo-Start-Date', result.startDate);
  if (result.endDate) res.setHeader('X-Demo-End-Date', result.endDate);
  return res.status(HTTP_STATUS.OK).send(result.csv);
});

const importDemoDataset = asyncHandler(async (req, res) => {
  const { days, startDate, endDate, rowCount } = req.query;
  const log = await importService.importDemoDataset(req.params.type, req.user.id, {
    skipDuplicates: false,
    days,
    startDate,
    endDate,
    rowCount,
  });
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        log,
        'Demo dataset import started. Poll GET /imports/logs/:id for progress.'
      )
    );
});

module.exports = {
  preview,
  execute,
  previewUrl,
  executeUrl,
  rollback,
  listLogs,
  getLog,
  downloadTemplate,
  downloadDemoDataset,
  importDemoDataset,
};
