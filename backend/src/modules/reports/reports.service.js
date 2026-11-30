/**
 * RETAILQ - Report Service
 * Business logic for report management: pagination, search, filtering,
 * sorting and CRUD orchestration via BaseService, plus REAL report
 * generation:
 *
 *   generate()  - queries the period's data (see reports.generator.js),
 *                 writes an .xlsx / .csv file to REPORTS_STORAGE_DIR,
 *                 creates the Report row and sets its `fileUrl` to the
 *                 authenticated download endpoint automatically.
 *   locateFile()- resolves a generated report's file on disk (null for
 *                 manually-registered link-only reports).
 *
 * Manually-registered reports (a title + an external `fileUrl`) still
 * work exactly as before through the generic CRUD.
 */
const fs = require('fs');
const path = require('path');
const BaseService = require('../../common/BaseService');
const ApiError = require('../../common/ApiError');
const env = require('../../config/env');
const logger = require('../../config/logger');
const repository = require('./reports.repository');
const generator = require('./reports.generator');

const FILE_EXTENSIONS = ['xlsx', 'csv', 'pdf'];

const reportService = new BaseService(repository, {
  entityName: 'Report',
  searchableFields: ['title'],
  filterableFields: ['type', 'generatedBy'],
  sortableFields: ['title', 'createdAt', 'periodStart', 'periodEnd'],
});

function storageDir() {
  fs.mkdirSync(env.REPORTS_STORAGE_DIR, { recursive: true });
  return env.REPORTS_STORAGE_DIR;
}

function filePathFor(id, format) {
  // `id` is always a server-generated UUID (validated by the route), but
  // guard anyway so a crafted value can never escape the storage folder.
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) throw ApiError.badRequest('Invalid report id');
  return path.join(storageDir(), `${id}.${format}`);
}

/** Absolute path + format of the generated file for a report id, or null. */
function locateFile(id) {
  for (const format of FILE_EXTENSIONS) {
    const filePath = filePathFor(id, format);
    if (fs.existsSync(filePath)) return { filePath, format };
  }
  return null;
}

function defaultTitle(type, { start, end }) {
  const fmt = (d) => d.toISOString().slice(0, 10);
  return type === 'INVENTORY_REPORT'
    ? `${generator.REPORT_LABELS[type]} - ${fmt(end)}`
    : `${generator.REPORT_LABELS[type]} - ${fmt(start)} to ${fmt(end)}`;
}

/**
 * @param {{ type: string, title?: string, format?: 'xlsx'|'csv', periodStart?: Date, periodEnd?: Date }} input
 * @param {string} userId - the authenticated user generating the report
 */
async function generate(input, userId) {
  const { type, format = 'xlsx' } = input;

  if (!generator.GENERATABLE_TYPES.includes(type)) {
    throw ApiError.badRequest(
      `"${type}" reports cannot be generated automatically. Use one of: ${generator.GENERATABLE_TYPES.join(', ')} - or register a CUSTOM report with a link.`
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

  const record = await repository.create({
    title,
    type,
    generatedBy: userId,
    periodStart: period.start,
    periodEnd: period.end,
  });

  try {
    await fs.promises.writeFile(filePathFor(record.id, format), buffer);
    return await repository.update(record.id, { fileUrl: `${env.API_PREFIX}/reports/${record.id}/download` });
  } catch (err) {
    // Don't leave a report row pointing at a file that was never written.
    logger.error(`[reports] Failed to store generated report ${record.id}: ${err.message}`);
    await repository.delete(record.id).catch(() => {});
    throw ApiError.internal('The report was generated but could not be saved. Please try again.');
  }
}

// Captured BEFORE Object.assign() below replaces `remove` on the instance;
// calling reportService.remove() from inside the override would recurse.
const baseRemove = reportService.remove.bind(reportService);

/** Deletes the report row, then its generated file (best effort). */
async function remove(id) {
  const result = await baseRemove(id);
  const located = locateFile(id);
  if (located) {
    fs.promises.unlink(located.filePath).catch((err) => {
      logger.warn(`[reports] Could not delete report file ${located.filePath}: ${err.message}`);
    });
  }
  return result;
}

module.exports = Object.assign(reportService, { generate, remove, locateFile, defaultTitle });
