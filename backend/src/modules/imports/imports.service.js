/**
 * RETAILQ - Import Service
 * Core business logic for the Sales Import Center: parses CSV/Excel
 * files, validates required columns + row-level data, detects
 * duplicates (within-file and against the database), persists valid
 * rows, tracks progress on the ImportLog, and supports rollback.
 *
 * Design notes:
 * - Products/Customers/Inventory are one-row-per-record imports.
 * - Sales are one-row-per-LINE-ITEM; rows sharing an invoiceNumber
 *   are grouped into a single Sale (reusing sales.service.js's
 *   existing create() so invoice totals, inventory deduction, and
 *   validation stay in one place).
 * - execute() returns immediately after creating a PENDING ImportLog
 *   and processes the file in the background (not awaited), so the
 *   frontend can show a live progress bar by polling getLog(id).
 * - Crash recovery: imports run in-process, so a restart mid-import would
 *   leave the ImportLog stuck at PROCESSING forever.
 *   recoverStaleImports() (run on startup and periodically - see
 *   server.js) marks any PENDING/PROCESSING import older than
 *   IMPORT_STALE_AFTER_MINUTES, and not running in THIS process, as FAILED.
 * - preview() and execute() share the same per-row validation
 *   (validateRow) for every import type, SALES included, so the preview
 *   reports what execute() will actually do.
 */
const crypto = require('crypto');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');
const axios = require('axios');
const path = require('path');
const dns = require('dns');
const net = require('net');
const ApiError = require('../../common/ApiError');
const { getPagination, buildPaginationMeta } = require('../../common/utils/pagination.util');
const { buildFilterWhere, buildOrderBy, combineWhere } = require('../../common/utils/queryBuilder.util');
const logger = require('../../config/logger');
const env = require('../../config/env');
const notificationService = require('../notifications/notifications.service');
const inventoryAlerts = require('../inventory/inventory.alerts');
const importRepository = require('./imports.repository');
const saleRepository = require('../sales/sales.repository');
const saleService = require('../sales/sales.service');
const { getImportConfig } = require('./imports.config');

const VALID_PAYMENT_METHODS = ['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER'];
const VALID_SALE_STATUSES = ['COMPLETED', 'REFUNDED', 'VOIDED', 'PENDING'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LOG_FILTERABLE_FIELDS = ['type', 'status', 'importedById'];
const LOG_SORTABLE_FIELDS = ['createdAt', 'completedAt', 'totalRows'];

function normalizeKey(key) {
  return String(key).trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseFlexibleNumber(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : '';
  const str = String(raw).trim();
  if (!str) return '';

  let cleaned = str
    .replace(/^\s*(?:rs\.?|pkr|usd|eur|gbp|inr|aed|sar|[$€£₹])\s*/i, '')
    .replace(/\s*(?:rs\.?|pkr|usd|eur|gbp|inr|aed|sar|\/-|%)\s*$/i, '')
    .trim();

  // Strip embedded currency symbol after minus sign, e.g. "-$50" or "-Rs. 50"
  cleaned = cleaned.replace(/^-\s*(?:rs\.?|pkr|usd|eur|gbp|inr|aed|sar|[$€£₹])\s*/i, '-');

  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned) || /^-?\d+(?:,\d+)+(?:\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  }
  return cleaned;
}

const MONTH_ABBR = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2150 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function formatYmd(year, month, day, timePart = '') {
  const ymd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return timePart ? `${ymd}${timePart}` : ymd;
}

function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? '' : raw.toISOString().slice(0, 10);
  }
  const str = String(raw).trim();
  if (!str) return '';

  // Excel serial date (e.g. 46350 -> 2026-11-24)
  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial >= 20000 && serial <= 90000) {
      const wholeDays = Math.floor(serial);
      const fracDay = serial - wholeDays;
      const ms = Math.round((wholeDays - 25569) * 86400 * 1000) + Math.round(fracDay * 86400 * 1000);
      const dt = new Date(ms);
      if (!Number.isNaN(dt.getTime())) {
        return fracDay > 0 ? dt.toISOString().slice(0, 19) : dt.toISOString().slice(0, 10);
      }
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD (with optional timestamp)
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})([T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      const timeSuffix = isoMatch[4] ? (isoMatch[4].startsWith(' ') ? `T${isoMatch[4].trim()}` : isoMatch[4]) : '';
      return formatYmd(year, month, day, timeSuffix);
    }
    return str;
  }

  // DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, M/D/YY (with optional HH:MM(:SS))
  const slashMatch = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?$/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    const rawYear = Number(slashMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    let day;
    let month;
    if (p1 > 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12) {
      month = p1;
      day = p2;
    } else {
      // Standard DD/MM/YYYY when ambiguous
      day = p1;
      month = p2;
    }
    if (isValidCalendarDate(year, month, day)) {
      const timeSuffix = slashMatch[4] ? `T${slashMatch[4].padStart(5, '0')}` : '';
      return formatYmd(year, month, day, timeSuffix);
    }
    return str;
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 28-Nov-2026, 5 February 2026)
  const dmyText = str.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,-]+(\d{2}|\d{4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const month = MONTH_ABBR[dmyText[2].toLowerCase()];
    const rawYear = Number(dmyText[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month && isValidCalendarDate(year, month, day)) {
      return formatYmd(year, month, day);
    }
  }

  // MMM DD, YYYY (e.g. Nov 28, 2026)
  const mdyText = str.match(/^([A-Za-z]+)[\s-]+(\d{1,2}),?\s+(\d{2}|\d{4})$/);
  if (mdyText) {
    const month = MONTH_ABBR[mdyText[1].toLowerCase()];
    const day = Number(mdyText[2]);
    const rawYear = Number(mdyText[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (month && isValidCalendarDate(year, month, day)) {
      return formatYmd(year, month, day);
    }
  }

  return str;
}

function normalizePaymentMethod(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  const norm = normalizeKey(val);
  if (norm === 'cash' || norm === 'cod') return 'CASH';
  if (['card', 'creditcard', 'debitcard', 'visa', 'mastercard', 'poscard'].includes(norm)) return 'CARD';
  if (['mobilewallet', 'wallet', 'jazzcash', 'easypaisa', 'applepay', 'googlepay', 'ewallet'].includes(norm)) {
    return 'MOBILE_WALLET';
  }
  if (['banktransfer', 'bank', 'transfer', 'wire', 'ibft', 'eft'].includes(norm)) return 'BANK_TRANSFER';
  return val.toUpperCase();
}

function generateBatchId() {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 12);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `BATCH-${stamp}-${rand}`;
}

function generateInternalInvoiceNumber(batchTag, rowIndex) {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq = String(rowIndex).padStart(4, '0');
  return `IMP-${day}-${batchTag}-${seq}`;
}

function makeImportedSku(name, cacheSuffix) {
  const slug = String(name || 'ITEM')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12) || 'ITEM';
  return `IMP-${slug}-${cacheSuffix}`;
}

/**
 * Maps each canonical column (e.g. 'productName', 'unitPrice') to whatever
 * matching header the uploaded file actually used, supporting explicit
 * manual overrides followed by prioritized normalized aliases.
 */
function buildHeaderMap(fileHeaders, configColumns, columnAliases = null, manualMapping = null) {
  const normalizedFileHeaders = fileHeaders.map((h) => ({ original: h, norm: normalizeKey(h) }));
  const usedHeaders = new Set();
  const map = {};

  // 1. Honor explicit manual overrides first
  if (manualMapping && typeof manualMapping === 'object') {
    for (const col of configColumns) {
      if (!Object.prototype.hasOwnProperty.call(manualMapping, col)) continue;
      const override = manualMapping[col];
      if (!override || override === '__IGNORE__') {
        map[col] = null;
      } else if (fileHeaders.includes(override)) {
        map[col] = override;
        usedHeaders.add(override);
      }
    }
  }

  // 2. Auto-map remaining columns via exact normalized names and aliases
  for (const col of configColumns) {
    if (Object.prototype.hasOwnProperty.call(map, col)) continue;
    const candidates = [normalizeKey(col), ...((columnAliases && columnAliases[col]) || [])];
    let matched = null;
    for (const alias of candidates) {
      const hit = normalizedFileHeaders.find((h) => !usedHeaders.has(h.original) && h.norm === alias);
      if (hit) {
        matched = hit.original;
        usedHeaders.add(hit.original);
        break;
      }
    }
    map[col] = matched;
  }
  return map;
}

class ImportService {
  constructor() {
    // IDs of imports currently being processed by THIS process. The stale
    // sweeper never touches these, so a legitimately long import is safe.
    this.activeImportIds = new Set();
    this.staleSweepTimer = null;
  }

  async fetchFileFromUrl(rawUrl) {
    let parsed;
    try {
      parsed = new URL(String(rawUrl || '').trim());
    } catch {
      throw ApiError.badRequest('Invalid URL format');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw ApiError.badRequest('Only http:// and https:// URLs are supported');
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isPrivateIp = (ip) => {
      if (!net.isIP(ip)) return false;
      if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1') return true;
      if (ip.startsWith('10.') || ip.startsWith('127.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
      return ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:');
    };

    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateIp(host)
    ) {
      throw ApiError.badRequest('Local or private network URLs are not permitted');
    }

    try {
      const resolved = await dns.promises.lookup(host);
      if (resolved?.address && isPrivateIp(resolved.address)) {
        throw ApiError.badRequest('Resolved host points to a private or loopback IP address');
      }
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // If DNS is unavailable in an offline/mocked environment, let HTTP client decide.
    }

    let response;
    try {
      response = await axios.get(parsed.toString(), {
        responseType: 'arraybuffer',
        timeout: 15000,
        maxContentLength: 15 * 1024 * 1024,
        maxBodyLength: 15 * 1024 * 1024,
      });
    } catch (err) {
      throw ApiError.badRequest(`Failed to fetch CSV/Excel file from URL: ${err.message}`);
    }

    const buffer = Buffer.from(response.data || []);
    if (!buffer.length) {
      throw ApiError.badRequest('The file downloaded from the URL is empty');
    }

    let fileName = path.posix.basename(parsed.pathname || '') || 'remote-import.csv';
    const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.')).toLowerCase() : '';
    if (!['.csv', '.xlsx', '.xls'].includes(ext)) {
      const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
      if (contentType.includes('spreadsheetml')) fileName = `${fileName}.xlsx`;
      else if (contentType.includes('ms-excel')) fileName = `${fileName}.xls`;
      else fileName = `${fileName}.csv`;
    }

    return { buffer, originalname: fileName };
  }

  // ---- File parsing ----

  parseFile(buffer, originalName) {
    const ext = originalName.slice(originalName.lastIndexOf('.')).toLowerCase();

    if (ext === '.csv') {
      const records = parse(buffer, { columns: true, skip_empty_lines: true, trim: true, bom: true });
      const headers = records.length ? Object.keys(records[0]) : [];
      return { format: 'CSV', rows: records, headers };
    }

    if (ext === '.xlsx' || ext === '.xls') {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) throw ApiError.badRequest('The uploaded Excel file has no sheets');
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
      const headers = rows.length ? Object.keys(rows[0]) : [];
      return { format: 'EXCEL', rows, headers };
    }

    throw ApiError.badRequest('Unsupported file format. Please upload a .csv or .xlsx file.');
  }

  extractRow(headerMap, rawRow, allColumns, { type = null, importDate = null } = {}) {
    const row = {};
    const NUMERIC_COLS = new Set([
      'costPrice',
      'unitPrice',
      'taxRate',
      'quantity',
      'totalAmount',
      'discount',
      'reorderLevel',
      'reorderQuantity',
      'loyaltyPoints',
      'stock',
    ]);

    for (const col of allColumns) {
      const header = headerMap[col];
      let val = header && rawRow[header] !== undefined ? String(rawRow[header]).trim() : '';
      if (val && NUMERIC_COLS.has(col)) {
        val = parseFlexibleNumber(val);
      }
      if (val && col === 'saleDate') {
        val = parseFlexibleDate(val);
      }
      row[col] = val;
    }

    if (type === 'PRODUCTS') {
      if (!row.categoryName) row.categoryName = 'General';
      if (row.costPrice === '' || row.costPrice === undefined) row.costPrice = '0';
    }

    if (type === 'SALES') {
      // Apply sensible missing-field defaults without inventing prices
      if (!headerMap.quantity && !row.quantity) {
        row.quantity = '1';
      } else if (headerMap.quantity && row.quantity === '') {
        row.quantity = '';
      }

      if (!headerMap.saleDate || row.saleDate === '') {
        row.saleDate = importDate || new Date().toISOString().slice(0, 10);
      }

      if (!headerMap.paymentMethod || row.paymentMethod === '') {
        row.paymentMethod = 'CASH';
      } else {
        row.paymentMethod = normalizePaymentMethod(row.paymentMethod);
      }

      if (!headerMap.status || row.status === '') {
        row.status = 'COMPLETED';
      } else {
        row.status = row.status.toUpperCase();
      }

      // Derive unitPrice from totalAmount / quantity when price column was omitted
      if (!row.unitPrice && row.totalAmount !== '' && !Number.isNaN(Number(row.totalAmount))) {
        const qtyNum = Number(row.quantity);
        if (!Number.isNaN(qtyNum) && qtyNum > 0) {
          const disc = row.discount && !Number.isNaN(Number(row.discount)) ? Number(row.discount) : 0;
          row.unitPrice = String(Math.round(((Number(row.totalAmount) + disc) / qtyNum) * 100) / 100);
        }
      }

      // Derive totalAmount when omitted for preview clarity
      if (!row.totalAmount && row.unitPrice !== '' && !Number.isNaN(Number(row.unitPrice))) {
        const qtyNum = Number(row.quantity);
        if (!Number.isNaN(qtyNum) && qtyNum > 0) {
          const disc = row.discount && !Number.isNaN(Number(row.discount)) ? Number(row.discount) : 0;
          row.totalAmount = String(Math.round((Number(row.unitPrice) * qtyNum - disc) * 100) / 100);
        }
      }
    }

    return row;
  }

  // ---- Per-type row validation ----

  validateRow(type, row) {
    const errors = [];

    if (type === 'PRODUCTS') {
      if (!row.name) errors.push('Product Name is required');
      if (row.unitPrice === '' || Number.isNaN(Number(row.unitPrice))) errors.push('Unit Price must be a number');
      if (row.unitPrice !== '' && Number(row.unitPrice) < 0) errors.push('Unit Price cannot be negative');
      if (row.costPrice !== undefined && row.costPrice !== '') {
        if (Number.isNaN(Number(row.costPrice))) errors.push('Cost Price must be a number');
        else if (Number(row.costPrice) < 0) errors.push('Cost Price cannot be negative');
      }
      if (
        row.taxRate !== undefined &&
        row.taxRate !== '' &&
        (Number.isNaN(Number(row.taxRate)) || Number(row.taxRate) < 0 || Number(row.taxRate) > 100)
      ) {
        errors.push('Tax Rate must be a number between 0 and 100');
      }
      if (
        row.stock !== undefined &&
        row.stock !== '' &&
        (Number.isNaN(Number(row.stock)) || Number(row.stock) < 0)
      ) {
        errors.push('Stock must be a non-negative number');
      }
    }

    if (type === 'CUSTOMERS') {
      if (!row.fullName) errors.push('Full Name is required');
      if (row.email && !EMAIL_REGEX.test(row.email)) errors.push('Email is not a valid email address');
      if (row.loyaltyPoints && (Number.isNaN(Number(row.loyaltyPoints)) || Number(row.loyaltyPoints) < 0)) {
        errors.push('Loyalty Points must be a non-negative number');
      }
    }

    if (type === 'INVENTORY') {
      if (!row.sku && !row.productName) errors.push('Product Name or SKU is required');
      if (row.quantity === '' || Number.isNaN(Number(row.quantity))) errors.push('Quantity must be a number');
      if (Number(row.quantity) < 0) errors.push('Quantity cannot be negative');
      if (
        row.reorderLevel !== undefined &&
        row.reorderLevel !== '' &&
        (Number.isNaN(Number(row.reorderLevel)) || Number(row.reorderLevel) < 0)
      ) {
        errors.push('Reorder Level must be a non-negative number');
      }
      if (
        row.reorderQuantity !== undefined &&
        row.reorderQuantity !== '' &&
        (Number.isNaN(Number(row.reorderQuantity)) || Number(row.reorderQuantity) < 0)
      ) {
        errors.push('Reorder Quantity must be a non-negative number');
      }
      if (
        row.costPrice !== undefined &&
        row.costPrice !== '' &&
        (Number.isNaN(Number(row.costPrice)) || Number(row.costPrice) < 0)
      ) {
        errors.push('Cost Price must be a non-negative number');
      }
      if (
        row.unitPrice !== undefined &&
        row.unitPrice !== '' &&
        (Number.isNaN(Number(row.unitPrice)) || Number(row.unitPrice) < 0)
      ) {
        errors.push('Unit Price must be a non-negative number');
      }
    }

    if (type === 'SALES') {
      if (!row.productSku && !row.productName) {
        errors.push('Product Name or Product SKU is required');
      }
      if (!row.saleDate || Number.isNaN(Date.parse(row.saleDate))) {
        errors.push('Sale Date must be a valid date');
      }
      if (row.quantity === '' || Number.isNaN(Number(row.quantity)) || Number(row.quantity) <= 0) {
        errors.push('Quantity must be a positive number');
      }
      if (
        row.unitPrice !== undefined &&
        row.unitPrice !== '' &&
        (Number.isNaN(Number(row.unitPrice)) || Number(row.unitPrice) < 0)
      ) {
        errors.push('Unit Price must be a non-negative number');
      }
      if (
        row.totalAmount !== undefined &&
        row.totalAmount !== '' &&
        (Number.isNaN(Number(row.totalAmount)) || Number(row.totalAmount) < 0)
      ) {
        errors.push('Total Amount must be a non-negative number');
      }
      if (
        row.discount !== undefined &&
        row.discount !== '' &&
        (Number.isNaN(Number(row.discount)) || Number(row.discount) < 0)
      ) {
        errors.push('Discount must be a non-negative number');
      }
      if (row.paymentMethod && !VALID_PAYMENT_METHODS.includes(row.paymentMethod.toUpperCase())) {
        errors.push(`Payment Method must be one of: ${VALID_PAYMENT_METHODS.join(', ')}`);
      }
      if (row.status && !VALID_SALE_STATUSES.includes(row.status.toUpperCase())) {
        errors.push(`Status must be one of: ${VALID_SALE_STATUSES.join(', ')}`);
      }
    }

    return errors;
  }

  duplicateKeys(type, row) {
    const keys = [];
    if (type === 'PRODUCTS') {
      if (row.sku) keys.push(`sku:${row.sku.toLowerCase()}`);
      if (row.barcode) keys.push(`barcode:${row.barcode.toLowerCase()}`);
    } else if (type === 'CUSTOMERS') {
      if (row.email) keys.push(`email:${row.email.toLowerCase()}`);
      if (row.phone) keys.push(`phone:${row.phone}`);
    } else if (type === 'INVENTORY') {
      if (row.sku) keys.push(`sku:${row.sku.toLowerCase()}`);
      else if (row.productName) keys.push(`name:${row.productName.toLowerCase()}`);
    }
    return keys;
  }

  duplicateKey(type, row) {
    return this.duplicateKeys(type, row)[0] || null;
  }

  async existsInDb(type, row) {
    if (type === 'PRODUCTS') {
      if (typeof importRepository.findProductBySkuOrBarcode === 'function') {
        return !!(await importRepository.findProductBySkuOrBarcode(row.sku, row.barcode));
      }
      return row.sku ? !!(await importRepository.findProductBySku(row.sku)) : false;
    }

    if (type === 'CUSTOMERS') {
      return !!(await importRepository.findCustomerByEmailOrPhone(row.email, row.phone));
    }

    if (type === 'INVENTORY') {
      const product = await this.findCatalogProduct({ productSku: row.sku, productName: row.productName });
      if (!product) return false;
      const inventory = await importRepository.findInventoryByProductId(product.id);
      return !!inventory;
    }

    return false;
  }

  async ensureUniqueSku(baseSku, usedSkus) {
    let candidate = baseSku;
    let collided = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const takenInBatch = usedSkus.has(candidate.toLowerCase());
      // eslint-disable-next-line no-await-in-loop
      const takenInDb = !takenInBatch && !!(
        (typeof importRepository.findProductBySku === 'function' && (await importRepository.findProductBySku(candidate))) ||
        (typeof importRepository.findProductBySkuOrBarcode === 'function' &&
          (await importRepository.findProductBySkuOrBarcode(candidate, null)))
      );
      if (!takenInBatch && !takenInDb) {
        usedSkus.add(candidate.toLowerCase());
        return { sku: candidate, collided };
      }
      collided = true;
      const tag = crypto.randomBytes(2).toString('hex').toUpperCase();
      candidate = `${baseSku}-D${tag}`;
    }
    usedSkus.add(candidate.toLowerCase());
    return { sku: candidate, collided: true };
  }

  async ensureUniqueBarcode(rawBarcode, usedBarcodes) {
    if (!rawBarcode) return { barcode: null, collided: false };
    let candidate = rawBarcode;
    let collided = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const takenInBatch = usedBarcodes.has(candidate.toLowerCase());
      // eslint-disable-next-line no-await-in-loop
      const takenInDb =
        !takenInBatch &&
        typeof importRepository.findProductBySkuOrBarcode === 'function' &&
        !!(await importRepository.findProductBySkuOrBarcode(null, candidate));
      if (!takenInBatch && !takenInDb) {
        usedBarcodes.add(candidate.toLowerCase());
        return { barcode: candidate, collided };
      }
      collided = true;
      const tag = crypto.randomBytes(2).toString('hex').toUpperCase();
      candidate = `${rawBarcode}-D${tag}`;
    }
    usedBarcodes.add(candidate.toLowerCase());
    return { barcode: candidate, collided: true };
  }

  async ensureUniqueEmail(rawEmail, usedEmails) {
    if (!rawEmail) return { email: null, collided: false };
    let candidate = rawEmail;
    let collided = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const takenInBatch = usedEmails.has(candidate.toLowerCase());
      // eslint-disable-next-line no-await-in-loop
      const takenInDb = !takenInBatch && !!(await importRepository.findCustomerByEmailOrPhone(candidate, null));
      if (!takenInBatch && !takenInDb) {
        usedEmails.add(candidate.toLowerCase());
        return { email: candidate, collided };
      }
      collided = true;
      const tag = crypto.randomBytes(2).toString('hex').toLowerCase();
      const atIdx = rawEmail.indexOf('@');
      candidate = atIdx > 0 ? `${rawEmail.slice(0, atIdx)}+d${tag}${rawEmail.slice(atIdx)}` : `${rawEmail}-d${tag}`;
    }
    usedEmails.add(candidate.toLowerCase());
    return { email: candidate, collided: true };
  }

  async ensureUniquePhone(rawPhone, usedPhones) {
    if (!rawPhone) return { phone: null, collided: false };
    let candidate = rawPhone;
    let collided = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const takenInBatch = usedPhones.has(candidate);
      // eslint-disable-next-line no-await-in-loop
      const takenInDb = !takenInBatch && !!(await importRepository.findCustomerByEmailOrPhone(null, candidate));
      if (!takenInBatch && !takenInDb) {
        usedPhones.add(candidate);
        return { phone: candidate, collided };
      }
      collided = true;
      const tag = crypto.randomBytes(2).toString('hex').toUpperCase();
      candidate = `${rawPhone}-D${tag}`;
    }
    usedPhones.add(candidate);
    return { phone: candidate, collided: true };
  }

  async persistRow(type, row, batchState = null, options = {}) {
    const state = batchState || {
      usedSkus: new Set(),
      usedBarcodes: new Set(),
      usedEmails: new Set(),
      usedPhones: new Set(),
      seenInventoryProductIds: new Set(),
      autoCreatedCount: 0,
      duplicatesAccepted: 0,
    };

    if (type === 'PRODUCTS') {
      const catName = row.categoryName || 'General';
      let category = await importRepository.findCategoryByName(catName);
      if (!category) {
        category = await importRepository.createCategory(catName);
        state.autoCreatedCount += 1;
      }

      let supplier = null;
      if (row.supplierName) {
        supplier = await importRepository.findSupplierByName(row.supplierName);
        if (!supplier) {
          supplier = await importRepository.createSupplier(row.supplierName);
          state.autoCreatedCount += 1;
        }
      }

      let skuAutoCreated = false;
      let baseSku = row.sku;
      if (!baseSku) {
        baseSku = makeImportedSku(row.name, crypto.randomBytes(2).toString('hex').toUpperCase());
        skuAutoCreated = true;
      }
      const { sku: resolvedSku, collided: skuCollided } = await this.ensureUniqueSku(baseSku, state.usedSkus);
      const { barcode: resolvedBarcode, collided: barcodeCollided } = await this.ensureUniqueBarcode(
        row.barcode || null,
        state.usedBarcodes
      );

      if (skuAutoCreated) state.autoCreatedCount += 1;
      if (skuCollided || barcodeCollided) state.duplicatesAccepted += 1;

      const created = await importRepository.createProduct({
        sku: resolvedSku,
        name: row.name,
        description: row.description || null,
        categoryId: category.id,
        supplierId: supplier ? supplier.id : null,
        unit: row.unit || 'pcs',
        costPrice: row.costPrice ? Number(row.costPrice) : 0,
        unitPrice: Number(row.unitPrice),
        taxRate: row.taxRate ? Number(row.taxRate) : 0,
        barcode: resolvedBarcode,
      });

      if (row.stock !== undefined && row.stock !== '' && typeof importRepository.upsertInventoryIncrement === 'function') {
        await importRepository.upsertInventoryIncrement({
          productId: created.id,
          deltaQuantity: Number(row.stock),
          mode: 'add',
        });
      }

      return created;
    }

    if (type === 'CUSTOMERS') {
      const { email: resolvedEmail, collided: emailCollided } = await this.ensureUniqueEmail(
        row.email || null,
        state.usedEmails
      );
      const { phone: resolvedPhone, collided: phoneCollided } = await this.ensureUniquePhone(
        row.phone || null,
        state.usedPhones
      );

      if (emailCollided || phoneCollided) state.duplicatesAccepted += 1;

      return importRepository.createCustomer({
        fullName: row.fullName,
        email: resolvedEmail,
        phone: resolvedPhone,
        address: row.address || null,
        loyaltyPoints: row.loyaltyPoints ? Number(row.loyaltyPoints) : 0,
      });
    }

    if (type === 'INVENTORY') {
      let product = await this.findCatalogProduct({ productSku: row.sku, productName: row.productName });
      let justAutoCreatedProduct = false;

      if (!product) {
        const baseSku = row.sku || makeImportedSku(row.productName, crypto.randomBytes(2).toString('hex').toUpperCase());
        const { sku: resolvedSku } = await this.ensureUniqueSku(baseSku, state.usedSkus);
        product = await importRepository.createImportedProduct({
          sku: resolvedSku,
          name: row.productName || resolvedSku,
          unitPrice: row.unitPrice ? Number(row.unitPrice) : 0,
          costPrice: row.costPrice ? Number(row.costPrice) : 0,
          categoryName: row.categoryName || 'General',
        });
        justAutoCreatedProduct = true;
        state.autoCreatedCount += 1;
      }

      const mode = options.inventoryMode === 'set' ? 'set' : 'add';
      const outcome = await importRepository.upsertInventoryIncrement({
        productId: product.id,
        deltaQuantity: Number(row.quantity),
        reorderLevel: row.reorderLevel !== '' && row.reorderLevel !== undefined ? Number(row.reorderLevel) : null,
        reorderQuantity:
          row.reorderQuantity !== '' && row.reorderQuantity !== undefined ? Number(row.reorderQuantity) : null,
        location: row.location || null,
        mode,
        ...(options.logId ? { logId: options.logId } : {}),
        ...(options.userId ? { userId: options.userId } : {}),
        ...(options.reason ? { reason: options.reason } : {}),
      });

      if (state.restockedEntries) {
        state.restockedEntries.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          previousQuantity: outcome.previousQuantity,
          newQuantity: outcome.newQuantity,
          reorderLevel: outcome.reorderLevel ?? (outcome.record?.reorderLevel ?? 10),
        });
      }

      if (!justAutoCreatedProduct && (outcome.wasUpdated || state.seenInventoryProductIds.has(product.id))) {
        state.duplicatesAccepted += 1;
      }
      state.seenInventoryProductIds.add(product.id);
      return outcome.record;
    }

    throw new Error(`persistRow() is not applicable to type "${type}"`);
  }

  // ---- SALES-specific: group line-item rows by invoice ----

  groupSalesRows(headerMap, rows, { batchTag = null, importDate = null } = {}) {
    const config = getImportConfig('SALES');
    const resolvedDate = importDate || new Date().toISOString().slice(0, 10);
    const activeBatchTag = batchTag || crypto.randomBytes(2).toString('hex').toUpperCase();
    const groups = new Map();

    rows.forEach((rawRow, idx) => {
      const row = this.extractRow(headerMap, rawRow, config.allColumns, {
        type: 'SALES',
        importDate: resolvedDate,
      });
      const rowNumber = idx + 2;
      const explicitInvoice = row.invoiceNumber ? String(row.invoiceNumber).trim() : '';
      const generatedInvoice = explicitInvoice || generateInternalInvoiceNumber(activeBatchTag, idx + 1);
      // Rows with an explicit invoiceNumber group within the file; rows without one stay distinct transactions.
      const groupKey = explicitInvoice ? `inv:${explicitInvoice}` : `row:${rowNumber}`;
      row.invoiceNumber = generatedInvoice;

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          invoiceNumber: generatedInvoice,
          explicitInvoiceNumber: explicitInvoice || null,
          saleDate: row.saleDate,
          customerName: row.customerName || '',
          customerEmail: row.customerEmail,
          customerPhone: row.customerPhone,
          paymentMethod: normalizePaymentMethod(row.paymentMethod || 'CASH') || 'CASH',
          status: (row.status || 'COMPLETED').toUpperCase(),
          items: [],
          rowNumbers: [],
        });
      }

      const group = groups.get(groupKey);
      group.items.push({
        productSku: row.productSku,
        productName: row.productName,
        categoryName: row.categoryName || '',
        quantity: row.quantity,
        unitPrice: row.unitPrice,
        totalAmount: row.totalAmount,
        discount: row.discount,
        row,
        rowNumber,
      });
      group.rowNumbers.push(rowNumber);
    });

    return Array.from(groups.values());
  }

  /**
   * Resolves a catalog product by SKU/barcode or exact product name (case-insensitive).
   */
  async findCatalogProduct(item) {
    if (item.productSku) {
      const bySku =
        typeof importRepository.findProductBySkuOrBarcode === 'function'
          ? await importRepository.findProductBySkuOrBarcode(item.productSku, item.productSku)
          : await importRepository.findProductBySku(item.productSku);
      if (bySku) return bySku;
    }
    if (item.productName && typeof importRepository.findProductByName === 'function') {
      return importRepository.findProductByName(item.productName);
    }
    return null;
  }

  /**
   * Structural (no-DB) validation of one invoice group.
   * @returns {{ rowNumber: number, message: string }[]}
   */
  collectSaleGroupErrors(group) {
    if (!group.items.length) {
      return [{ rowNumber: group.rowNumbers[0], message: 'Transaction has no line items' }];
    }

    const errors = [];
    for (const item of group.items) {
      for (const message of this.validateRow('SALES', item.row)) {
        errors.push({ rowNumber: item.rowNumber, message });
      }
    }
    return errors;
  }

  async importSaleGroup(group, userId, _skipDuplicates = false, productCache = null, batchState = null) {
    const structuralErrors = this.collectSaleGroupErrors(group);
    if (structuralErrors.length) {
      const label = group.invoiceNumber ? `Transaction ${group.invoiceNumber}` : 'Invalid row';
      throw new Error(
        `${label}: ${structuralErrors.map((e) => `Row ${e.rowNumber}: ${e.message}`).join('; ')}`
      );
    }

    let autoCreatedInGroup = 0;
    let duplicateInGroup = false;

    // Never skip/reject duplicate transactions: assign a unique collision-free invoiceNumber while keeping the original reference in notes.
    let targetInvoice = group.invoiceNumber;
    const existing = await saleRepository.findByInvoiceNumber(targetInvoice);
    let duplicateRefNote = '';
    if (existing) {
      duplicateInGroup = true;
      targetInvoice = `${group.invoiceNumber}-R${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      duplicateRefNote = ` (Original ref: ${group.invoiceNumber})`;
    } else if (batchState?.seenSalesFingerprints && !group.explicitInvoiceNumber) {
      const fp = `${group.saleDate}|${group.items
        .map((i) => `${(i.productSku || '').toLowerCase()}|${(i.productName || '').toLowerCase()}|${i.quantity}|${i.unitPrice}`)
        .join(',')}`;
      if (batchState.seenSalesFingerprints.has(fp)) {
        duplicateInGroup = true;
      } else {
        batchState.seenSalesFingerprints.add(fp);
      }
    }

    const resolvedItems = [];
    for (const item of group.items) {
      const cacheKey = `${(item.productSku || '').toLowerCase()}|${(item.productName || '').toLowerCase()}`;
      let product = productCache?.get(cacheKey) || (await this.findCatalogProduct(item));

      if (!product) {
        // Cannot invent prices when an unknown product has no price in CSV
        const hasValidPrice =
          item.unitPrice !== undefined &&
          item.unitPrice !== '' &&
          !Number.isNaN(Number(item.unitPrice)) &&
          Number(item.unitPrice) >= 0;

        if (!item.productName || !hasValidPrice) {
          const refLabel = item.productSku ? `SKU "${item.productSku}"` : `"${item.productName}"`;
          throw new Error(
            `Row ${item.rowNumber}: No catalog product found for ${refLabel} and no valid Unit Price was provided`
          );
        }

        const baseSku =
          item.productSku ||
          makeImportedSku(item.productName, crypto.randomBytes(2).toString('hex').toUpperCase());
        const newSku = batchState?.usedSkus
          ? (await this.ensureUniqueSku(baseSku, batchState.usedSkus)).sku
          : baseSku;
        product = await importRepository.createImportedProduct({
          sku: newSku,
          name: item.productName,
          unitPrice: Number(item.unitPrice),
          categoryName: item.categoryName || 'General',
        });
        autoCreatedInGroup += 1;
      }

      if (productCache && cacheKey !== '|') {
        productCache.set(cacheKey, product);
      }

      const qty = Number(item.quantity);
      const hasCsvPrice =
        item.unitPrice !== undefined && item.unitPrice !== '' && !Number.isNaN(Number(item.unitPrice));
      const unitPrice = hasCsvPrice ? Number(item.unitPrice) : Number(product.unitPrice);

      resolvedItems.push({
        productId: product.id,
        quantity: qty,
        unitPrice,
        discount: item.discount ? Number(item.discount) : 0,
      });
    }

    let customer = null;
    if (group.customerEmail || group.customerPhone) {
      customer = await importRepository.findCustomerByEmailOrPhone(group.customerEmail, group.customerPhone);
    }
    if (!customer && group.customerName && typeof importRepository.findCustomerByName === 'function') {
      customer = await importRepository.findCustomerByName(group.customerName);
    }
    if (
      !customer &&
      (group.customerName || group.customerEmail || group.customerPhone) &&
      typeof importRepository.createCustomer === 'function'
    ) {
      const emailCheck = await this.ensureUniqueEmail(group.customerEmail || null, batchState?.usedEmails || new Set());
      const phoneCheck = await this.ensureUniquePhone(group.customerPhone || null, batchState?.usedPhones || new Set());
      const fallbackName = group.customerName || (group.customerEmail ? group.customerEmail.split('@')[0] : group.customerPhone);
      customer = await importRepository.createCustomer({
        fullName: fallbackName,
        email: emailCheck.email,
        phone: phoneCheck.phone,
      });
      if (customer) autoCreatedInGroup += 1;
    }

    const createOpts = { isImport: true };
    if (batchState?.collectStockMovements) {
      createOpts.collectStockMovements = batchState.collectStockMovements;
    }

    const sale = await saleService.create(
      {
        invoiceNumber: targetInvoice,
        saleDate: group.saleDate,
        customerId: customer?.id || null,
        paymentMethod: VALID_PAYMENT_METHODS.includes(group.paymentMethod) ? group.paymentMethod : 'CASH',
        status: VALID_SALE_STATUSES.includes(group.status) ? group.status : 'COMPLETED',
        items: resolvedItems,
        notes: `Imported via Sales Import Center${duplicateRefNote}`,
      },
      userId,
      createOpts
    );

    return {
      skipped: false,
      saleId: sale.id,
      autoCreatedCount: autoCreatedInGroup,
      duplicateAccepted: duplicateInGroup,
    };
  }

  /**
   * Dry-runs every sales group (NO DB writes) for preview:
   *   - Structural validation (dates, positive qty, non-negative prices, valid payment method)
   *   - Catalog resolution by SKU/Barcode/Name; unknown product with valid Name + Price is accepted (will auto-create)
   *   - Never marks repeated/duplicate sales rows as rejected/skipped
   */
  async evaluateSaleGroups(headerMap, rows, opts = {}) {
    const groups = this.groupSalesRows(headerMap, rows, opts);
    const productCache = new Map();

    const resolveCached = async (item) => {
      const key = `${(item.productSku || '').toLowerCase()}|${(item.productName || '').toLowerCase()}`;
      if (!productCache.has(key)) {
        productCache.set(key, await this.findCatalogProduct(item));
      }
      return productCache.get(key);
    };

    const evaluations = [];
    const seenAutoProducts = new Set();

    for (const group of groups) {
      const rowErrors = new Map();
      let autoCreatedInGroup = 0;
      const addError = (rowNumber, message) => {
        if (!rowErrors.has(rowNumber)) rowErrors.set(rowNumber, []);
        rowErrors.get(rowNumber).push(message);
      };

      this.collectSaleGroupErrors(group).forEach((e) => addError(e.rowNumber, e.message));

      if (!rowErrors.size) {
        for (const item of group.items) {
          // eslint-disable-next-line no-await-in-loop
          const product = await resolveCached(item);
          if (!product) {
            const hasValidPrice =
              item.unitPrice !== undefined &&
              item.unitPrice !== '' &&
              !Number.isNaN(Number(item.unitPrice)) &&
              Number(item.unitPrice) >= 0;
            if (!item.productName || !hasValidPrice) {
              const refLabel = item.productSku ? `SKU "${item.productSku}"` : `"${item.productName}"`;
              addError(item.rowNumber, `No product found for ${refLabel} and no valid Unit Price was provided`);
            } else {
              const pKey = `${(item.productSku || '').toLowerCase()}|${item.productName.toLowerCase()}`;
              if (!seenAutoProducts.has(pKey)) {
                seenAutoProducts.add(pKey);
                autoCreatedInGroup += 1;
              }
            }
          }
        }
      }

      const errors = [];
      rowErrors.forEach((messages, rowNumber) => messages.forEach((m) => errors.push(`Row ${rowNumber}: ${m}`)));

      evaluations.push({
        invoiceNumber: group.invoiceNumber,
        saleDate: group.saleDate,
        lineItems: group.items.length,
        rowNumbers: group.rowNumbers,
        status: rowErrors.size ? 'invalid' : 'valid',
        isDuplicate: false,
        duplicateReason: null,
        autoCreatedCount: rowErrors.size ? 0 : autoCreatedInGroup,
        errors,
        rowErrors,
      });
    }

    return evaluations;
  }

  // ---- Preview (no DB writes) ----

  async preview(type, file, options = {}) {
    const config = getImportConfig(type);
    const { format, rows, headers } = this.parseFile(file.buffer, file.originalname);

    if (!rows.length) {
      throw ApiError.badRequest('The uploaded file has no data rows');
    }

    const headerMap = buildHeaderMap(
      headers,
      config.allColumns,
      config.columnAliases || null,
      options.columnMapping || null
    );
    let missingColumns = [];
    if (type === 'SALES') {
      if (!headerMap.productSku && !headerMap.productName) {
        missingColumns = ['productName or productSku'];
      }
    } else if (type === 'INVENTORY') {
      if (!headerMap.sku && !headerMap.productName) missingColumns.push('sku or productName');
      if (!headerMap.quantity) missingColumns.push('quantity');
    } else {
      missingColumns = config.requiredColumns.filter((c) => !headerMap[c]);
    }
    const importDate = new Date().toISOString().slice(0, 10);
    const batchTag = crypto.randomBytes(2).toString('hex').toUpperCase();

    const PREVIEW_LIMIT = 200;
    const seenKeys = new Set();
    const seenCategories = new Set();
    const seenAutoInvProducts = new Set();
    const sample = [];
    let validRows = 0;
    let invalidRows = missingColumns.length ? rows.length : 0;
    let duplicateRows = 0;
    let autoCreatedCount = 0;
    let duplicatesAccepted = 0;

    let saleEvaluations = null;
    const evaluationByRow = new Map();
    if (!missingColumns.length && type === 'SALES') {
      saleEvaluations = await this.evaluateSaleGroups(headerMap, rows, { batchTag, importDate });
      saleEvaluations.forEach((ev) => {
        autoCreatedCount += ev.autoCreatedCount || 0;
        ev.rowNumbers.forEach((n) => evaluationByRow.set(n, ev));
      });
    }

    for (let i = 0; !missingColumns.length && i < rows.length; i += 1) {
      const normalized = this.extractRow(headerMap, rows[i], config.allColumns, { type, importDate });
      const rowNumber = i + 2;
      if (type === 'SALES' && !normalized.invoiceNumber) {
        normalized.invoiceNumber = generateInternalInvoiceNumber(batchTag, i + 1);
      }

      let rowErrors;
      let isDuplicate = false;
      let duplicateReason = null;
      let willAutoCreate = false;

      if (type === 'SALES') {
        const ev = evaluationByRow.get(rowNumber);
        rowErrors = ev.rowErrors.get(rowNumber) || [];
        if (ev.status === 'invalid' && !rowErrors.length) {
          rowErrors = ['Another line on this invoice is invalid, so the whole invoice will not be imported'];
        }
        isDuplicate = false;
      } else {
        rowErrors = this.validateRow(type, normalized);

        const dupKeys = this.duplicateKeys(type, normalized);
        if (dupKeys.length) {
          if (dupKeys.some((k) => seenKeys.has(k))) {
            isDuplicate = true;
            duplicateReason = 'Duplicate within this file';
          } else {
            dupKeys.forEach((k) => seenKeys.add(k));
            // eslint-disable-next-line no-await-in-loop
            if (await this.existsInDb(type, normalized)) {
              isDuplicate = true;
              duplicateReason = 'Already exists in the database';
            }
          }
        }

        if (!rowErrors.length) {
          if (type === 'PRODUCTS') {
            if (!normalized.sku) {
              willAutoCreate = true;
              autoCreatedCount += 1;
            }
            const catKey = (normalized.categoryName || 'General').toLowerCase();
            if (!seenCategories.has(catKey)) {
              seenCategories.add(catKey);
              // eslint-disable-next-line no-await-in-loop
              if (!(await importRepository.findCategoryByName(normalized.categoryName || 'General'))) {
                willAutoCreate = true;
                autoCreatedCount += 1;
              }
            }
          } else if (type === 'INVENTORY' && !isDuplicate) {
            const pKey = `${(normalized.sku || '').toLowerCase()}|${(normalized.productName || '').toLowerCase()}`;
            if (!seenAutoInvProducts.has(pKey)) {
              // eslint-disable-next-line no-await-in-loop
              const catProd = await this.findCatalogProduct({ productSku: normalized.sku, productName: normalized.productName });
              if (!catProd) {
                seenAutoInvProducts.add(pKey);
                willAutoCreate = true;
                autoCreatedCount += 1;
              }
            }
          }
        }
      }

      const isValid = rowErrors.length === 0;
      if (isDuplicate) {
        duplicateRows += 1;
        if (isValid) duplicatesAccepted += 1;
      } else if (!isValid) {
        invalidRows += 1;
      } else {
        validRows += 1;
      }

      if (sample.length < PREVIEW_LIMIT) {
        sample.push({
          rowNumber,
          data: normalized,
          errors: rowErrors,
          isDuplicate,
          duplicateReason,
          willAutoCreate,
          isValid,
        });
      }
    }

    let saleGroupsSummary = null;
    if (!missingColumns.length && type === 'SALES') {
      const rank = { invalid: 0, duplicate: 1, valid: 2 };
      const ordered = [...saleEvaluations].sort((a, b) => rank[a.status] - rank[b.status]);
      saleGroupsSummary = {
        totalInvoices: saleEvaluations.length,
        validInvoices: saleEvaluations.filter((g) => g.status === 'valid').length,
        invalidInvoices: saleEvaluations.filter((g) => g.status === 'invalid').length,
        duplicateInvoices: 0,
        sampleInvoices: ordered.slice(0, 20).map((g) => ({
          invoiceNumber: g.invoiceNumber || '(auto-generated)',
          lineItems: g.lineItems,
          saleDate: g.saleDate,
          status: g.status,
          isValid: g.status === 'valid',
          isDuplicate: false,
          duplicateReason: null,
          errors: g.errors.slice(0, 5),
        })),
      };
    }

    const salesOptionalDefaults = [
      { field: 'quantity', label: 'Quantity', defaultValue: '1' },
      { field: 'saleDate', label: 'Sale Date', defaultValue: `Current date (${importDate})` },
      { field: 'paymentMethod', label: 'Payment Method', defaultValue: 'CASH' },
      { field: 'invoiceNumber', label: 'Transaction / Invoice ID', defaultValue: 'Auto-generated unique ID' },
      { field: 'totalAmount', label: 'Total Amount', defaultValue: 'Derived (Price × Quantity)' },
      { field: 'unitPrice', label: 'Unit Price', defaultValue: 'Catalog price (if product exists in DB)' },
    ];
    const typeDefaults =
      type === 'SALES'
        ? salesOptionalDefaults.filter((d) => !headerMap[d.field])
        : type === 'PRODUCTS'
        ? [
            !headerMap.sku && { field: 'sku', label: 'SKU', defaultValue: 'Auto-generated SKU' },
            !headerMap.categoryName && { field: 'categoryName', label: 'Category', defaultValue: 'General' },
            !headerMap.costPrice && { field: 'costPrice', label: 'Cost Price', defaultValue: '0' },
          ].filter(Boolean)
        : type === 'INVENTORY'
        ? [
            !headerMap.location && { field: 'location', label: 'Location', defaultValue: 'Main Warehouse' },
          ].filter(Boolean)
        : [];

    const mappingSummary = {
      detectedColumns: headers,
      recognizedFields: config.allColumns
        .filter((c) => !!headerMap[c])
        .map((c) => ({
          field: c,
          label: (config.fieldLabels && config.fieldLabels[c]) || c,
          sourceColumn: headerMap[c],
        })),
      fieldMappings: config.allColumns.map((c) => ({
        field: c,
        label: (config.fieldLabels && config.fieldLabels[c]) || c,
        required: config.requiredColumns.includes(c),
        sourceColumn: headerMap[c] || '',
      })),
      missingOptionalFields: typeDefaults,
      duplicatesAccepted: true,
    };

    const previewColumns =
      type === 'SALES'
        ? [
            'invoiceNumber',
            'saleDate',
            'productName',
            'productSku',
            'quantity',
            'unitPrice',
            'totalAmount',
            'paymentMethod',
          ].filter((c) => c === 'invoiceNumber' || c === 'saleDate' || c === 'quantity' || c === 'totalAmount' || c === 'paymentMethod' || headerMap[c] || c === 'unitPrice')
        : config.allColumns.filter((c) => headerMap[c] || config.requiredColumns.includes(c) || ['sku', 'productName', 'name', 'quantity', 'unitPrice', 'fullName'].includes(c));

    return {
      type,
      format,
      fileName: file.originalname,
      totalRows: rows.length,
      validRows,
      invalidRows,
      duplicateRows,
      duplicatesAccepted,
      autoCreatedCount,
      missingColumns,
      columns: previewColumns,
      requiredColumns: config.requiredColumns,
      mappingSummary,
      sample,
      saleGroupsSummary,
    };
  }

  // ---- Execute (creates ImportLog, processes in background) ----

  async execute(type, file, userId, options = {}) {
    const config = getImportConfig(type);
    const { format, rows, headers } = this.parseFile(file.buffer, file.originalname);

    if (!rows.length) {
      throw ApiError.badRequest('The uploaded file has no data rows');
    }

    const headerMap = buildHeaderMap(
      headers,
      config.allColumns,
      config.columnAliases || null,
      options.columnMapping || null
    );
    let missingColumns = [];
    if (type === 'SALES') {
      if (!headerMap.productSku && !headerMap.productName) {
        missingColumns = ['productName or productSku'];
      }
    } else if (type === 'INVENTORY') {
      if (!headerMap.sku && !headerMap.productName) missingColumns.push('sku or productName');
      if (!headerMap.quantity) missingColumns.push('quantity');
    } else {
      missingColumns = config.requiredColumns.filter((c) => !headerMap[c]);
    }
    if (missingColumns.length) {
      throw ApiError.badRequest(`Missing required column(s): ${missingColumns.join(', ')}`);
    }

    const batchTag = crypto.randomBytes(2).toString('hex').toUpperCase();
    const importDate = new Date().toISOString().slice(0, 10);
    const inventoryMode = options.inventoryMode === 'set' ? 'set' : 'add';

    const log = await importRepository.createLog({
      type,
      format,
      fileName: file.originalname,
      totalRows: type === 'SALES' ? this.groupSalesRows(headerMap, rows, { batchTag, importDate }).length : rows.length,
      importedById: userId,
    });

    const skipDuplicates = false;

    this.activeImportIds.add(log.id);
    this.processInBackground(log.id, type, config, headerMap, rows, userId, skipDuplicates, file.originalname, {
      batchTag,
      importDate,
      inventoryMode,
    })
      .catch((err) => {
        logger.error(`[imports] Unhandled error in background import ${log.id}: ${err.message}`);
      })
      .finally(() => {
        this.activeImportIds.delete(log.id);
      });

    return log;
  }

  // ---- Crash recovery ----

  /**
   * Marks imports that were abandoned (server crash/restart mid-import)
   * as FAILED so they don't sit at PROCESSING forever, and tells the
   * user who started them. Imports running in this process are skipped.
   *
   * @param {{ now?: Date, staleAfterMinutes?: number }} [options]
   * @returns {Promise<number>} how many imports were recovered
   */
  async recoverStaleImports({ now = new Date(), staleAfterMinutes = env.IMPORT_STALE_AFTER_MINUTES } = {}) {
    const cutoff = new Date(now.getTime() - staleAfterMinutes * 60 * 1000);
    const candidates = await importRepository.findStaleInProgress(cutoff);

    let recovered = 0;
    for (const candidate of candidates) {
      if (this.activeImportIds.has(candidate.id)) continue;

      const message =
        `Import was interrupted (the server restarted or stopped responding) and did not finish within ${staleAfterMinutes} minutes. ` +
        'Records imported before the interruption were kept - roll back or re-run the import.';

      // eslint-disable-next-line no-await-in-loop
      const updated = await importRepository.markStale(candidate.id, message);
      if (!updated) continue; // finished in the meantime

      recovered += 1;
      logger.warn(`[imports] Recovered stale import ${candidate.id} (${candidate.type}, ${candidate.fileName})`);
      // eslint-disable-next-line no-await-in-loop
      await notificationService.notifyUsers([candidate.importedById], {
        title: `Import interrupted: ${candidate.fileName}`,
        message,
        type: 'ALERT',
      });
    }
    return recovered;
  }

  /** Runs recoverStaleImports() now and then every `intervalMs`. Call once at startup. */
  startStaleImportSweeper({ intervalMs = 5 * 60 * 1000 } = {}) {
    if (this.staleSweepTimer) return;

    const sweep = () =>
      this.recoverStaleImports().catch((err) => {
        logger.error(`[imports] Stale-import sweep failed: ${err.message}`);
      });

    sweep();
    this.staleSweepTimer = setInterval(sweep, intervalMs);
    this.staleSweepTimer.unref(); // never keep the process alive just for the sweeper
  }

  stopStaleImportSweeper() {
    if (this.staleSweepTimer) clearInterval(this.staleSweepTimer);
    this.staleSweepTimer = null;
  }

  /** Tells the user who started an import how it ended (failure-safe). */
  async notifyImportOutcome(
    userId,
    { fileName, type, status, imported, skipped, failed, autoCreatedCount = 0, duplicatesAccepted = 0, fatalError }
  ) {
    if (fatalError) {
      return notificationService.notifyUsers([userId], {
        title: `Import failed: ${fileName}`,
        message: `The ${type.toLowerCase()} import could not be completed: ${fatalError}`,
        type: 'ALERT',
      });
    }

    const parts = [`${imported} imported`];
    if (autoCreatedCount > 0) parts.push(`${autoCreatedCount} auto-created`);
    if (duplicatesAccepted > 0) parts.push(`${duplicatesAccepted} duplicates accepted`);
    if (skipped > 0) parts.push(`${skipped} skipped`);
    parts.push(`${failed} failed`);
    const summary = `${parts.join(', ')}.`;

    if (status === 'FAILED') {
      return notificationService.notifyUsers([userId], {
        title: `Import failed: ${fileName}`,
        message: `No ${type.toLowerCase()} records were imported. ${summary}`,
        type: 'ALERT',
      });
    }
    return notificationService.notifyUsers([userId], {
      title: `Import finished: ${fileName}`,
      message: `The ${type.toLowerCase()} import finished. ${summary}`,
      type: failed > 0 ? 'WARNING' : 'SUCCESS',
    });
  }

  async processInBackground(
    logId,
    type,
    config,
    headerMap,
    rows,
    userId,
    _skipDuplicates = false,
    fileName = 'import file',
    salesContext = {}
  ) {
    try {
      await importRepository.markProcessing(logId);

      let imported = 0;
      const skipped = 0;
      let failed = 0;
      const createdIds = [];
      const errorSamples = [];

      const batchState = {
        usedSkus: new Set(),
        usedBarcodes: new Set(),
        usedEmails: new Set(),
        usedPhones: new Set(),
        seenInventoryProductIds: new Set(),
        seenSalesFingerprints: new Set(),
        collectStockMovements: [],
        restockedEntries: [],
        autoCreatedCount: 0,
        duplicatesAccepted: 0,
      };

      if (type === 'SALES') {
        const groups = this.groupSalesRows(headerMap, rows, salesContext);
        const productCache = new Map();

        for (const group of groups) {
          try {
            // eslint-disable-next-line no-await-in-loop
            const outcome = await this.importSaleGroup(group, userId, false, productCache, batchState);
            imported += 1;
            createdIds.push(outcome.saleId);
            if (outcome.autoCreatedCount) batchState.autoCreatedCount += outcome.autoCreatedCount;
            if (outcome.duplicateAccepted) batchState.duplicatesAccepted += 1;
          } catch (err) {
            failed += 1;
            if (errorSamples.length < 50) {
              errorSamples.push({ invoiceNumber: group.invoiceNumber, error: err.message });
            }
          }

          // eslint-disable-next-line no-await-in-loop
          await importRepository.updateProgress(logId, {
            processedRows: imported + skipped + failed,
            importedRows: imported,
            skippedRows: skipped,
            failedRows: failed,
          });
        }

        // Send ONE bundled, deduplicated low-stock alert per import batch
        if (batchState.collectStockMovements.length && typeof inventoryAlerts.notifyLowStockCrossings === 'function') {
          const netByProduct = new Map();
          for (const mv of batchState.collectStockMovements) {
            if (!netByProduct.has(mv.productId)) {
              netByProduct.set(mv.productId, { ...mv });
            } else {
              netByProduct.get(mv.productId).after = mv.after;
              netByProduct.get(mv.productId).reorderLevel = mv.reorderLevel;
            }
          }
          await inventoryAlerts.notifyLowStockCrossings([...netByProduct.values()], { bundleAll: true });
        }
      } else {
        const importDate = salesContext.importDate || new Date().toISOString().slice(0, 10);

        for (let i = 0; i < rows.length; i += 1) {
          const rowNumber = i + 2;
          const normalized = this.extractRow(headerMap, rows[i], config.allColumns, { type, importDate });

          try {
            const rowErrors = this.validateRow(type, normalized);
            if (rowErrors.length) {
              failed += 1;
              if (errorSamples.length < 50) errorSamples.push({ rowNumber, errors: rowErrors });
            } else {
              // Accept ALL duplicates cleanly by resolving key collisions or merging inventory stock
              // eslint-disable-next-line no-await-in-loop
              const existedBefore =
                type === 'INVENTORY' && typeof importRepository.findInventoryByProductId === 'function'
                  ? await (async () => {
                      const existingProd = await this.findCatalogProduct({
                        productSku: normalized.sku,
                        productName: normalized.productName,
                      });
                      return existingProd ? !!(await importRepository.findInventoryByProductId(existingProd.id)) : false;
                    })()
                  : false;

              // eslint-disable-next-line no-await-in-loop
              const created = await this.persistRow(type, normalized, batchState, {
                ...salesContext,
                logId,
                userId,
                reason: `Import: ${fileName}`,
              });
              if (created?.id && !(type === 'INVENTORY' && existedBefore)) {
                createdIds.push(created.id);
              }
              imported += 1;
            }
          } catch (err) {
            failed += 1;
            if (errorSamples.length < 50) errorSamples.push({ rowNumber, errors: [err.message] });
          }

          if ((i + 1) % 5 === 0 || i === rows.length - 1) {
            // eslint-disable-next-line no-await-in-loop
            await importRepository.updateProgress(logId, {
              processedRows: imported + skipped + failed,
              importedRows: imported,
              skippedRows: skipped,
              failedRows: failed,
            });
          }
        }

        if (type === 'INVENTORY' && batchState.restockedEntries.length) {
          if (typeof inventoryAlerts.resolveRestockAlerts === 'function') {
            await inventoryAlerts.resolveRestockAlerts(batchState.restockedEntries);
          }
          const dropped = batchState.restockedEntries
            .filter((e) => e.newQuantity < e.previousQuantity)
            .map((e) => ({
              productId: e.productId,
              before: e.previousQuantity,
              after: e.newQuantity,
              reorderLevel: e.reorderLevel,
            }));
          if (dropped.length && typeof inventoryAlerts.notifyLowStockCrossings === 'function') {
            await inventoryAlerts.notifyLowStockCrossings(dropped, { bundleAll: true });
          }
        }
      }

      const hasSummary =
        errorSamples.length > 0 || batchState.autoCreatedCount > 0 || batchState.duplicatesAccepted > 0;
      await importRepository.markCompleted(logId, {
        importedRows: imported,
        skippedRows: skipped,
        failedRows: failed,
        errorLog: hasSummary
          ? {
              samples: errorSamples,
              summary: {
                autoCreatedCount: batchState.autoCreatedCount,
                duplicatesAccepted: batchState.duplicatesAccepted,
              },
            }
          : null,
        createdRecordIds: createdIds,
      });

      await this.notifyImportOutcome(userId, {
        fileName,
        type,
        status: failed > 0 && imported === 0 && skipped === 0 ? 'FAILED' : 'COMPLETED',
        imported,
        skipped,
        failed,
        autoCreatedCount: batchState.autoCreatedCount,
        duplicatesAccepted: batchState.duplicatesAccepted,
      });
    } catch (err) {
      logger.error(`[imports] Fatal error processing import ${logId}: ${err.message}`);
      await importRepository.markFailed(logId, err.message);
      await this.notifyImportOutcome(userId, { fileName, type, fatalError: err.message });
    }
  }

  // ---- Rollback ----

  async rollback(logId) {
    const log = await importRepository.findById(logId);
    if (!log) throw ApiError.notFound('Import log not found');

    if (log.status !== 'COMPLETED') {
      throw ApiError.badRequest('Only a completed import can be rolled back');
    }

    const ids = Array.isArray(log.createdRecordIds) ? log.createdRecordIds : [];
    if (!ids.length) {
      await importRepository.markRolledBack(logId);
      return { rolledBack: 0, failed: 0 };
    }

    let result;
    if (log.type === 'PRODUCTS') result = await importRepository.deleteByIds('product', ids);
    else if (log.type === 'CUSTOMERS') result = await importRepository.deleteByIds('customer', ids);
    else if (log.type === 'INVENTORY') result = await importRepository.deleteByIds('inventory', ids);
    else if (log.type === 'SALES') result = await importRepository.rollbackSales(ids);
    else throw ApiError.badRequest(`Rollback is not supported for import type "${log.type}"`);

    await importRepository.markRolledBack(logId);

    return { rolledBack: result.deleted.length, failed: result.failed.length, details: result.failed };
  }

  // ---- Import Logs (history) ----

  async listLogs(query) {
    const { page, limit, skip, take } = getPagination(query);
    const filters = buildFilterWhere(query, LOG_FILTERABLE_FIELDS);
    const where = combineWhere(filters);
    const orderBy = buildOrderBy(query, LOG_SORTABLE_FIELDS, { createdAt: 'desc' });

    const [logs, total] = await Promise.all([
      importRepository.findMany({ where, skip, take, orderBy }),
      importRepository.count(where),
    ]);

    return { data: logs, meta: buildPaginationMeta(total, page, limit) };
  }

  async getLog(id) {
    const log = await importRepository.findById(id);
    if (!log) throw ApiError.notFound('Import log not found');
    return log;
  }

  // ---- Templates & demo dataset (CSV generation) ----

  rowsToCsv(columns, rows) {
    const escape = (val) => {
      let str = String(val ?? '');
      // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const lines = [columns.join(',')];
    for (const row of rows) {
      lines.push(columns.map((c) => escape(row[c])).join(','));
    }
    return lines.join('\n');
  }

  getTemplateCsv(type) {
    const config = getImportConfig(type);
    return {
      fileName: `retailq-${type.toLowerCase()}-template.csv`,
      csv: this.rowsToCsv(config.allColumns, config.templateRows),
    };
  }

  async getDemoDatasetCsv(type, options = {}) {
    const config = getImportConfig(type);
    const batchId = generateBatchId();
    const batchShort = batchId.slice(-4);

    if (type === 'PRODUCTS' || type === 'CUSTOMERS') {
      const rows = config.generateDemoRows();
      return {
        fileName: `retailq-${type.toLowerCase()}-demo-${batchShort}.csv`,
        csv: this.rowsToCsv(config.allColumns, rows),
        batchId,
        rowCount: rows.length,
      };
    }

    if (type === 'INVENTORY') {
      const { prisma } = require('../../config/db');
      const products = await prisma.product.findMany({ take: 60, orderBy: { createdAt: 'desc' } });
      if (!products.length) {
        throw ApiError.badRequest('No products exist yet. Import Products first, then generate the Inventory demo dataset.');
      }
      const rows = products.map((p) => ({
        sku: p.sku,
        quantity: String(Math.floor(Math.random() * 200) + 20),
        reorderLevel: String([10, 15, 20, 25, 30][Math.floor(Math.random() * 5)]),
        reorderQuantity: String([50, 75, 100, 120][Math.floor(Math.random() * 4)]),
        location: ['Main Warehouse', 'North Shelf', 'Storefront Stock'][Math.floor(Math.random() * 3)],
      }));
      return {
        fileName: `retailq-inventory-demo-${batchShort}.csv`,
        csv: this.rowsToCsv(config.allColumns, rows),
        batchId,
        rowCount: rows.length,
      };
    }

    if (type === 'SALES') {
      const { prisma } = require('../../config/db');
      const products = await prisma.product.findMany({
        where: { isActive: true },
        include: { inventory: { select: { quantity: true } } },
        take: 45,
      });
      const customers = await prisma.customer.findMany({ take: 30 });
      if (!products.length) {
        throw ApiError.badRequest('No active products exist yet. Import Products first, then generate the Sales demo dataset.');
      }

      // Resolve requested date window [startDt, endDt]
      const endDt = options.endDate && !Number.isNaN(Date.parse(options.endDate))
        ? new Date(options.endDate)
        : new Date();
      const rangeDays = Number(options.days) > 0 ? Math.min(Number(options.days), 365) : 30;
      const startDt = options.startDate && !Number.isNaN(Date.parse(options.startDate))
        ? new Date(options.startDate)
        : new Date(endDt.getTime() - (rangeDays - 1) * 24 * 60 * 60 * 1000);
      const lowMs = Math.min(startDt.getTime(), endDt.getTime());
      const highMs = Math.max(startDt.getTime(), endDt.getTime());
      const totalDays = Math.max(1, Math.round((highMs - lowMs) / (24 * 60 * 60 * 1000)) + 1);

      // Assign distinct random product popularity weights + daily volume regime per generation
      const weightedPool = [];
      products.forEach((p) => {
        const weight = Math.floor(Math.random() * 5) + 1;
        for (let w = 0; w < weight; w += 1) weightedPool.push(p);
      });

      const pickWeightedProduct = (excludeSkus) => {
        for (let t = 0; t < 10; t += 1) {
          const candidate = weightedPool[Math.floor(Math.random() * weightedPool.length)];
          if (!excludeSkus.has(candidate.sku)) return candidate;
        }
        return products.find((p) => !excludeSkus.has(p.sku)) || products[0];
      };

      // Randomize daily invoice counts (high-sales peak days & low-sales quiet days)
      const targetInvoices = Number(options.rowCount) > 0 ? Math.min(Number(options.rowCount), 200) : Math.floor(Math.random() * 21) + 25;
      const dayWeights = Array.from({ length: totalDays }, () => {
        const roll = Math.random();
        if (roll > 0.82) return 3.2; // promotional / high-traffic day
        if (roll < 0.22) return 0.35; // slow weekday
        return 0.9 + Math.random() * 1.1;
      });
      const weightSum = dayWeights.reduce((a, b) => a + b, 0);

      // Weighted payment mix unique per batch
      const paymentMix = [
        ...Array(Math.floor(Math.random() * 4) + 3).fill('CASH'),
        ...Array(Math.floor(Math.random() * 4) + 2).fill('CARD'),
        ...Array(Math.floor(Math.random() * 3) + 1).fill('MOBILE_WALLET'),
        ...Array(Math.floor(Math.random() * 2) + 1).fill('BANK_TRANSFER'),
      ];

      const rows = [];
      for (let i = 1; i <= targetInvoices; i += 1) {
        const invoiceNumber = `DEMO-${batchShort}-${String(i).padStart(3, '0')}`;

        // Sample day weighted by traffic regime
        let r = Math.random() * weightSum;
        let chosenDayOffset = 0;
        for (let d = 0; d < totalDays; d += 1) {
          r -= dayWeights[d];
          if (r <= 0) {
            chosenDayOffset = d;
            break;
          }
        }
        const saleDate = new Date(lowMs + chosenDayOffset * 24 * 60 * 60 * 1000);
        const rushHour = Math.random() > 0.4 ? Math.floor(Math.random() * 5) + 16 : Math.floor(Math.random() * 6) + 10;
        saleDate.setHours(rushHour, Math.floor(Math.random() * 60), Math.floor(Math.random() * 60), 0);
        const dateStr = saleDate.toISOString().slice(0, 19);

        const customer =
          customers.length && Math.random() > 0.25 ? customers[Math.floor(Math.random() * customers.length)] : null;
        const paymentMethod = paymentMix[Math.floor(Math.random() * paymentMix.length)];
        const lineCount = Math.min(Math.floor(Math.random() * 3) + 1, products.length);
        const usedSkus = new Set();

        for (let l = 0; l < lineCount; l += 1) {
          const product = pickWeightedProduct(usedSkus);
          usedSkus.add(product.sku);

          const basePrice = Number(product.unitPrice);
          const priceFactor = 0.92 + Math.random() * 0.16; // realistic ±8% retail promo/tier shift
          const variedPrice = Math.max(1, Math.round(basePrice * priceFactor * 100) / 100);
          const qty = Math.floor(Math.random() * 5) + 1;
          const discount = Math.random() > 0.78 ? Math.round(variedPrice * qty * 0.05) : 0;
          const lineTotal = Math.max(0, Math.round((variedPrice * qty - discount) * 100) / 100);

          rows.push({
            invoiceNumber,
            saleDate: dateStr,
            productName: product.name,
            productSku: product.sku,
            quantity: String(qty),
            unitPrice: String(variedPrice),
            discount: String(discount),
            totalAmount: String(lineTotal),
            paymentMethod,
            status: 'COMPLETED',
            customerEmail: customer?.email || '',
            customerPhone: customer && !customer.email ? customer.phone || '' : '',
          });
        }
      }

      // Sort chronologically for cleaner forecasting inspection
      rows.sort((a, b) => a.saleDate.localeCompare(b.saleDate));

      const exportCols = config.allColumns;
      return {
        fileName: `retailq-sales-demo-${batchId}.csv`,
        csv: this.rowsToCsv(exportCols, rows),
        batchId,
        rowCount: rows.length,
        startDate: new Date(lowMs).toISOString().slice(0, 10),
        endDate: new Date(highMs).toISOString().slice(0, 10),
      };
    }

    throw ApiError.badRequest(`Unknown import type "${type}"`);
  }

  async importDemoDataset(type, userId, options = {}) {
    const { fileName, csv } = await this.getDemoDatasetCsv(type, options);
    const file = { buffer: Buffer.from(csv, 'utf8'), originalname: fileName };
    return this.execute(type, file, userId, options);
  }
}

const serviceInstance = new ImportService();
serviceInstance.parseFlexibleNumber = parseFlexibleNumber;
serviceInstance.parseFlexibleDate = parseFlexibleDate;
serviceInstance.buildHeaderMap = buildHeaderMap;

module.exports = serviceInstance;
