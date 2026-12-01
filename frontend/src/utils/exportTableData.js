/**
 * RETAILQ - Table Export Utilities (.xlsx and .csv)
 * Converts live API rows + column definitions into sanitized Excel (.xlsx)
 * or UTF-8 CSV files with readable values and formula-injection protection.
 */
import * as XLSX from 'xlsx';
import { downloadBlob } from './downloadBlob.js';

export function neutralizeFormula(value) {
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function formatReadableObject(val) {
  if (!val || typeof val !== 'object') return val;
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(formatReadableObject).join('; ');
  return val.fullName || val.name || val.title || val.invoiceNumber || val.sku || val.email || JSON.stringify(val);
}

export function extractColumnValue(row, col) {
  if (typeof col.exportValue === 'function') {
    return col.exportValue(row);
  }
  if (typeof col.render === 'function') {
    const rendered = col.render(row);
    if (
      rendered === null ||
      rendered === undefined ||
      typeof rendered === 'string' ||
      typeof rendered === 'number' ||
      typeof rendered === 'boolean'
    ) {
      return rendered;
    }
  }
  const raw = row?.[col.key];
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'object') return formatReadableObject(raw);
  return raw;
}

function normalizeCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (val instanceof Date) return val.toISOString();
  return neutralizeFormula(String(val));
}

export function buildExportMatrix(rows, columns) {
  const activeCols = (columns || []).filter((c) => !c.skipExport);
  const headers = activeCols.map((c) => c.exportLabel || c.label || c.key);
  const body = (rows || []).map((row) => activeCols.map((col) => normalizeCell(extractColumnValue(row, col))));
  return [headers, ...body];
}

export function exportRowsToFile({ rows, columns, fileName = 'export', format = 'xlsx', sheetName = 'Data' }) {
  const matrix = buildExportMatrix(rows, columns);
  const worksheet = XLSX.utils.aoa_to_sheet(matrix);
  const safeBase = String(fileName || 'export').replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase();
  const dateSuffix = new Date().toISOString().slice(0, 10);

  if (format === 'csv') {
    const csv = `\uFEFF${XLSX.utils.sheet_to_csv(worksheet)}`;
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${safeBase}-${dateSuffix}.csv`);
    return;
  }

  // Auto-size columns gently based on header + first 50 rows
  const colWidths = (matrix[0] || []).map((hdr, colIdx) => {
    let maxLen = String(hdr || '').length;
    for (let r = 1; r < Math.min(matrix.length, 51); r += 1) {
      const len = String(matrix[r]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
  });
  worksheet['!cols'] = colWidths;

  const workbook = XLSX.utils.book_new();
  const safeSheet = String(sheetName || 'Data').replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${safeBase}-${dateSuffix}.xlsx`
  );
}
