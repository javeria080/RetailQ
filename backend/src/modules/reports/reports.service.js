/**
 * RETAILQ - Report Service
 * Business logic for report management: pagination, search, filtering,
 * sorting and CRUD orchestration via BaseService, plus:
 *   - generate()        - builds real .xlsx / .csv / .pdf files for all 4 data-backed types
 *   - uploadReport()    - stores uploaded PDF/Excel/CSV/Word/Image files safely on server
 *   - attachFile()      - attaches/replaces a file on an existing report row
 *   - locateFile()      - resolves stored generated/uploaded files safely on disk
 */
const fs = require('fs');
const path = require('path');
const BaseService = require('../../common/BaseService');
const ApiError = require('../../common/ApiError');
const env = require('../../config/env');
const logger = require('../../config/logger');
const { sanitizeOriginalFilename } = require('../../middlewares/reportUpload.middleware');
const repository = require('./reports.repository');
const generator = require('./reports.generator');

const ALL_EXTENSIONS = ['xlsx', 'csv', 'pdf', 'xls', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp', 'gif'];

const CONTENT_TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const reportService = new BaseService(repository, {
  entityName: 'Report',
  searchableFields: ['title'],
  filterableFields: ['type', 'generatedBy'],
  sortableFields: ['title', 'createdAt', 'periodStart', 'periodEnd'],
});

function storageDir() {
  const dir = path.resolve(env.REPORTS_STORAGE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function filePathFor(id, format) {
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) throw ApiError.badRequest('Invalid report id');
  const ext = String(format || '').toLowerCase().replace(/^\./, '');
  if (!ALL_EXTENSIONS.includes(ext)) throw ApiError.badRequest('Unsupported report file extension');
  const baseDir = storageDir();
  const target = path.resolve(baseDir, `${id}.${ext}`);
  if (!target.startsWith(`${baseDir}${path.sep}`)) {
    throw ApiError.badRequest('Invalid report file path');
  }
  return target;
}

function deleteAllFilesForId(id) {
  for (const ext of ALL_EXTENSIONS) {
    try {
      const fp = filePathFor(id, ext);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // ignore invalid or missing paths during cleanup
    }
  }
}

/** Absolute path + format of the stored file for a report id, or null. */
function locateFile(id, report = null) {
  if (report?.originalFileName) {
    const ext = path.extname(report.originalFileName).toLowerCase().replace(/^\./, '');
    if (ext && ALL_EXTENSIONS.includes(ext)) {
      const candidate = filePathFor(id, ext);
      if (fs.existsSync(candidate)) return { filePath: candidate, format: ext };
    }
  }
  for (const format of ALL_EXTENSIONS) {
    const filePath = filePathFor(id, format);
    if (fs.existsSync(filePath)) return { filePath, format };
  }
  return null;
}

/**
 * Resolves a report's downloadable file; if it is a server-generated report whose
 * file is missing from ephemeral disk (e.g. after redeploy), regenerates it seamlessly.
 */
async function locateOrRegenerateFile(report) {
  const existing = locateFile(report.id, report);
  if (existing) return existing;

  const isGenerated =
    report.fileSource === 'GENERATED' ||
    (report.fileUrl && report.fileUrl.endsWith(`/reports/${report.id}/download`) && report.fileSource !== 'UPLOADED');

  if (isGenerated && generator.GENERATABLE_TYPES.includes(report.type)) {
    const ext = report.originalFileName
      ? path.extname(report.originalFileName).toLowerCase().replace(/^\./, '')
      : 'xlsx';
    const format = ['xlsx', 'csv', 'pdf'].includes(ext) ? ext : 'xlsx';
    const period = generator.resolvePeriod({ periodStart: report.periodStart, periodEnd: report.periodEnd });
    const sheets = await generator.generateSheets(report.type, {
      periodStart: period.start,
      periodEnd: period.end,
    });
    const buffer =
      format === 'csv'
        ? generator.renderCsv(sheets)
        : format === 'pdf'
        ? generator.renderPdf(sheets, report.title)
        : generator.renderWorkbook(sheets);
    const filePath = filePathFor(report.id, format);
    await fs.promises.writeFile(filePath, buffer);
    return { filePath, format };
  }

  return null;
}

function defaultTitle(type, { start, end }) {
  const fmt = (d) => d.toISOString().slice(0, 10);
  return type === 'INVENTORY_REPORT'
    ? `${generator.REPORT_LABELS[type]} - ${fmt(end)}`
    : `${generator.REPORT_LABELS[type]} - ${fmt(start)} to ${fmt(end)}`;
}

function parseOptionalDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * @param {{ type: string, title?: string, format?: 'xlsx'|'csv'|'pdf', periodStart?: Date, periodEnd?: Date }} input
 * @param {string} userId - the authenticated user generating the report
 */
async function generate(input, userId) {
  const { type, format = 'xlsx' } = input;

  if (!generator.GENERATABLE_TYPES.includes(type)) {
    throw ApiError.badRequest(
      `"${type}" reports cannot be generated automatically. Use one of: ${generator.GENERATABLE_TYPES.join(', ')} - or register a CUSTOM report with a link or uploaded file.`
    );
  }

  const period = generator.resolvePeriod(input);
  if (period.start > period.end) {
    throw ApiError.badRequest('Period start must be on or before period end');
  }

  const sheets = await generator.generateSheets(type, { periodStart: period.start, periodEnd: period.end });
  const title = input.title || defaultTitle(type, period);
  const buffer =
    format === 'csv'
      ? generator.renderCsv(sheets)
      : format === 'pdf'
      ? generator.renderPdf(sheets, title)
      : generator.renderWorkbook(sheets);

  const safeTitle = title.replace(/[^a-zA-Z0-9._ -]+/g, '_').trim() || 'report';
  const originalFileName = `${safeTitle}.${format}`;

  const record = await repository.create({
    title,
    type,
    generatedBy: userId,
    periodStart: period.start,
    periodEnd: period.end,
    fileSource: 'GENERATED',
    originalFileName,
    fileMimeType: CONTENT_TYPES[format] || 'application/octet-stream',
    fileSizeBytes: buffer.length,
  });

  try {
    await fs.promises.writeFile(filePathFor(record.id, format), buffer);
    return await repository.update(record.id, { fileUrl: `${env.API_PREFIX}/reports/${record.id}/download` });
  } catch (err) {
    logger.error(`[reports] Failed to store generated report ${record.id}: ${err.message}`);
    await repository.delete(record.id).catch(() => {});
    throw ApiError.internal('The report was generated but could not be saved. Please try again.');
  }
}

async function uploadReport(file, fields, userId) {
  const safeOriginalName = sanitizeOriginalFilename(file.originalname, 'uploaded-report');
  const ext = path.extname(safeOriginalName).toLowerCase().replace(/^\./, '');
  if (!ALL_EXTENSIONS.includes(ext)) {
    throw ApiError.badRequest(`Unsupported file extension ".${ext}"`);
  }

  const baseTitle = fields.title?.trim() || path.basename(safeOriginalName, path.extname(safeOriginalName)) || 'Uploaded Report';
  const periodStart = parseOptionalDate(fields.periodStart);
  const periodEnd = parseOptionalDate(fields.periodEnd);
  if (periodStart && periodEnd && periodStart > periodEnd) {
    throw ApiError.badRequest('Period start must be on or before period end');
  }

  const record = await repository.create({
    title: baseTitle.slice(0, 200),
    type: fields.type || 'CUSTOM',
    generatedBy: userId,
    periodStart,
    periodEnd,
    fileSource: 'UPLOADED',
    originalFileName: safeOriginalName,
    fileMimeType: CONTENT_TYPES[ext] || file.mimetype || 'application/octet-stream',
    fileSizeBytes: file.size || file.buffer?.length || 0,
  });

  try {
    await fs.promises.writeFile(filePathFor(record.id, ext), file.buffer);
    return await repository.update(record.id, {
      fileUrl: `${env.API_PREFIX}/reports/${record.id}/download`,
    });
  } catch (err) {
    logger.error(`[reports] Failed to save uploaded report ${record.id}: ${err.message}`);
    await repository.delete(record.id).catch(() => {});
    throw ApiError.internal('Failed to save uploaded report file.');
  }
}

async function attachFile(id, file, fields = {}) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Report not found');

  const safeOriginalName = sanitizeOriginalFilename(file.originalname, 'uploaded-report');
  const ext = path.extname(safeOriginalName).toLowerCase().replace(/^\./, '');
  if (!ALL_EXTENSIONS.includes(ext)) {
    throw ApiError.badRequest(`Unsupported file extension ".${ext}"`);
  }

  const periodStart = fields.periodStart !== undefined ? parseOptionalDate(fields.periodStart) : undefined;
  const periodEnd = fields.periodEnd !== undefined ? parseOptionalDate(fields.periodEnd) : undefined;
  if (periodStart && periodEnd && periodStart > periodEnd) {
    throw ApiError.badRequest('Period start must be on or before period end');
  }

  deleteAllFilesForId(id);
  await fs.promises.writeFile(filePathFor(id, ext), file.buffer);

  return repository.update(id, {
    ...(fields.title?.trim() ? { title: fields.title.trim().slice(0, 200) } : {}),
    ...(fields.type ? { type: fields.type } : {}),
    ...(periodStart !== undefined ? { periodStart } : {}),
    ...(periodEnd !== undefined ? { periodEnd } : {}),
    fileUrl: `${env.API_PREFIX}/reports/${id}/download`,
    fileSource: 'UPLOADED',
    originalFileName: safeOriginalName,
    fileMimeType: CONTENT_TYPES[ext] || file.mimetype || 'application/octet-stream',
    fileSizeBytes: file.size || file.buffer?.length || 0,
  });
}

const baseCreate = reportService.create.bind(reportService);
const baseUpdate = reportService.update.bind(reportService);
const baseRemove = reportService.remove.bind(reportService);

async function create(data) {
  const payload = {
    ...data,
    fileSource: data.fileUrl ? 'LINK' : null,
  };
  return baseCreate(payload);
}

async function update(id, data) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Report not found');

  const nextData = { ...data };
  if (Object.prototype.hasOwnProperty.call(data, 'fileUrl')) {
    const isInternalDownload = Boolean(data.fileUrl && data.fileUrl.endsWith(`/reports/${id}/download`));
    if (!data.fileUrl) {
      deleteAllFilesForId(id);
      nextData.fileSource = null;
      nextData.originalFileName = null;
      nextData.fileMimeType = null;
      nextData.fileSizeBytes = null;
    } else if (!isInternalDownload) {
      deleteAllFilesForId(id);
      nextData.fileSource = 'LINK';
      nextData.originalFileName = null;
      nextData.fileMimeType = null;
      nextData.fileSizeBytes = null;
    }
  }
  return baseUpdate(id, nextData);
}

/** Deletes the report row, then any stored file (best effort). */
async function remove(id) {
  const result = await baseRemove(id);
  deleteAllFilesForId(id);
  return result;
}

module.exports = Object.assign(reportService, {
  CONTENT_TYPES,
  create,
  update,
  generate,
  uploadReport,
  attachFile,
  remove,
  locateFile,
  locateOrRegenerateFile,
  defaultTitle,
});
