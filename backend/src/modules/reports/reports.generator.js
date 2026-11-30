/**
 * RETAILQ - Report Generator
 * Turns live database data into real spreadsheet files (xlsx / csv) for
 * the Reports module. Split in two layers so the logic is easy to test:
 *
 *   1. collect*()  - query Prisma for the requested period (I/O).
 *   2. build*()    - PURE functions: plain data in -> { sheets } out,
 *                    where a sheet is { name, rows: any[][] } and row 0
 *                    is the header. No database, no filesystem.
 *   3. renderWorkbook() / renderCsv() - sheets -> Buffer.
 *
 * Financial figures count COMPLETED sales only (voided / refunded /
 * pending sales are excluded), consistent with how the AI service
 * computes revenue for insights and segmentation.
 */
const XLSX = require('xlsx');
const { prisma } = require('../../config/db');

/** Hard cap on detail rows per sheet, so a huge history can't exhaust memory. */
const MAX_DETAIL_ROWS = 50000;

const REPORT_LABELS = Object.freeze({
  SALES_REPORT: 'Sales Report',
  INVENTORY_REPORT: 'Inventory Report',
  FINANCIAL_REPORT: 'Financial Report',
  ANALYTICS_REPORT: 'Analytics Report',
});

const GENERATABLE_TYPES = Object.freeze(Object.keys(REPORT_LABELS));

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => (v === null || v === undefined ? 0 : Number(v));
const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

/**
 * Neutralises spreadsheet formula injection: a text cell beginning with
 * = + - or @ would be executed as a formula by Excel/Sheets when the file
 * is opened (customer/product names are user-controlled data).
 */
function safeCell(value) {
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

/** Default period when the caller gives none: the last 30 days.
 * Date-only `periodEnd` values (or midnight UTC coerced from YYYY-MM-DD) are
 * expanded to 23:59:59.999Z so sales occurring on the end date are included. */
function resolvePeriod({ periodStart, periodEnd } = {}, now = new Date()) {
  let end;
  if (periodEnd) {
    end = new Date(periodEnd);
    const isMidnightUtc =
      end.getUTCHours() === 0 &&
      end.getUTCMinutes() === 0 &&
      end.getUTCSeconds() === 0 &&
      end.getUTCMilliseconds() === 0;
    if (isMidnightUtc) {
      end.setUTCHours(23, 59, 59, 999);
    }
  } else {
    end = now;
  }
  const start = periodStart ? new Date(periodStart) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { start, end };
}

// ---------------------------------------------------------------------
// 1. Data collection
// ---------------------------------------------------------------------

function completedSalesWhere({ start, end }) {
  return { status: 'COMPLETED', saleDate: { gte: start, lte: end } };
}

async function collectSalesData(period) {
  const where = completedSalesWhere(period);

  const [totals, byPayment, sales, productAgg] = await Promise.all([
    prisma.sale.aggregate({
      where,
      _count: { _all: true },
      _sum: { subtotal: true, taxTotal: true, discount: true, grandTotal: true },
    }),
    prisma.sale.groupBy({ by: ['paymentMethod'], where, _count: { _all: true }, _sum: { grandTotal: true } }),
    prisma.sale.findMany({
      where,
      orderBy: { saleDate: 'desc' },
      take: MAX_DETAIL_ROWS,
      select: {
        invoiceNumber: true,
        saleDate: true,
        status: true,
        paymentMethod: true,
        subtotal: true,
        taxTotal: true,
        discount: true,
        grandTotal: true,
        customer: { select: { fullName: true } },
      },
    }),
    prisma.saleItem.groupBy({
      by: ['productId'],
      where: { sale: where },
      _sum: { quantity: true, subtotal: true },
    }),
  ]);

  const topProductAgg = [...productAgg]
    .sort((a, b) => num(b._sum.subtotal) - num(a._sum.subtotal))
    .slice(0, 20);
  const products = topProductAgg.length
    ? await prisma.product.findMany({
        where: { id: { in: topProductAgg.map((p) => p.productId) } },
        select: { id: true, sku: true, name: true },
      })
    : [];
  const productById = new Map(products.map((p) => [p.id, p]));

  return {
    period,
    totals,
    byPayment,
    sales,
    truncated: totals._count._all > sales.length,
    topProducts: topProductAgg.map((p) => ({
      sku: productById.get(p.productId)?.sku || '',
      name: productById.get(p.productId)?.name || p.productId,
      quantity: num(p._sum.quantity),
      revenue: num(p._sum.subtotal),
    })),
  };
}

async function collectInventoryData() {
  const records = await prisma.inventory.findMany({
    take: MAX_DETAIL_ROWS,
    orderBy: { quantity: 'asc' },
    include: { product: { select: { sku: true, name: true, costPrice: true, unitPrice: true, category: { select: { name: true } } } } },
  });
  const total = await prisma.inventory.count();
  return { records, truncated: total > records.length };
}

async function collectFinancialData(period) {
  const where = completedSalesWhere(period);

  const [totals, sales, itemAgg] = await Promise.all([
    prisma.sale.aggregate({
      where,
      _count: { _all: true },
      _sum: { subtotal: true, taxTotal: true, discount: true, grandTotal: true },
    }),
    prisma.sale.findMany({
      where,
      orderBy: { saleDate: 'asc' },
      take: MAX_DETAIL_ROWS,
      select: { saleDate: true, subtotal: true, taxTotal: true, discount: true, grandTotal: true },
    }),
    prisma.saleItem.groupBy({ by: ['productId'], where: { sale: where }, _sum: { quantity: true } }),
  ]);

  const products = itemAgg.length
    ? await prisma.product.findMany({
        where: { id: { in: itemAgg.map((i) => i.productId) } },
        select: { id: true, costPrice: true },
      })
    : [];
  const costById = new Map(products.map((p) => [p.id, num(p.costPrice)]));
  const costOfGoodsSold = itemAgg.reduce((sum, i) => sum + num(i._sum.quantity) * (costById.get(i.productId) || 0), 0);

  return { period, totals, sales, costOfGoodsSold, truncated: totals._count._all > sales.length };
}

async function collectAnalyticsData(period) {
  const [insights, anomalies, segments] = await Promise.all([
    prisma.businessInsight.findMany({
      where: { generatedAt: { gte: period.start, lte: period.end } },
      orderBy: { generatedAt: 'desc' },
      take: 200,
    }),
    prisma.salesAnomaly.groupBy({ by: ['severity'], _count: { _all: true } }),
    prisma.customerSegment.groupBy({ by: ['segment'], _count: { _all: true } }),
  ]);
  return { period, insights, anomalies, segments };
}

// ---------------------------------------------------------------------
// 2. Pure sheet builders
// ---------------------------------------------------------------------

function periodRows({ start, end }, truncated) {
  const rows = [
    ['Period start', isoDate(start)],
    ['Period end', isoDate(end)],
  ];
  if (truncated) rows.push(['Note', `Detail sheet limited to the first ${MAX_DETAIL_ROWS} rows; summary totals cover every record.`]);
  return rows;
}

function buildSalesReport(data) {
  const { totals, byPayment, sales, topProducts, period, truncated } = data;
  const count = totals._count._all;
  const grand = num(totals._sum.grandTotal);

  const summary = [
    ['Metric', 'Value'],
    ...periodRows(period, truncated),
    ['Completed sales', count],
    ['Subtotal', round2(num(totals._sum.subtotal))],
    ['Tax collected', round2(num(totals._sum.taxTotal))],
    ['Discounts', round2(num(totals._sum.discount))],
    ['Grand total', round2(grand)],
    ['Average sale value', count ? round2(grand / count) : 0],
    [],
    ['Payment method', 'Sales', 'Total'],
    ...byPayment.map((p) => [p.paymentMethod, p._count._all, round2(num(p._sum.grandTotal))]),
  ];

  return {
    sheets: [
      { name: 'Summary', rows: summary },
      {
        name: 'Sales',
        rows: [
          ['Invoice', 'Date', 'Customer', 'Status', 'Payment', 'Subtotal', 'Tax', 'Discount', 'Grand total'],
          ...sales.map((s) => [
            s.invoiceNumber,
            isoDate(s.saleDate),
            s.customer ? s.customer.fullName : 'Walk-in',
            s.status,
            s.paymentMethod,
            round2(num(s.subtotal)),
            round2(num(s.taxTotal)),
            round2(num(s.discount)),
            round2(num(s.grandTotal)),
          ]),
        ],
      },
      {
        name: 'Top Products',
        rows: [['SKU', 'Product', 'Units sold', 'Revenue'], ...topProducts.map((p) => [p.sku, p.name, p.quantity, round2(p.revenue)])],
      },
    ],
  };
}

function stockStatus(quantity, reorderLevel) {
  if (quantity <= 0) return 'OUT OF STOCK';
  if (quantity <= reorderLevel) return 'LOW';
  return 'OK';
}

function buildInventoryReport({ records, truncated }) {
  const rows = records.map((r) => {
    const cost = num(r.product.costPrice);
    return {
      sku: r.product.sku,
      name: r.product.name,
      category: r.product.category ? r.product.category.name : '',
      quantity: r.quantity,
      reorderLevel: r.reorderLevel,
      status: stockStatus(r.quantity, r.reorderLevel),
      cost,
      value: round2(Math.max(r.quantity, 0) * cost),
    };
  });

  const count = (status) => rows.filter((r) => r.status === status).length;
  const summary = [
    ['Metric', 'Value'],
    ...(truncated ? [['Note', `Detail sheet limited to the first ${MAX_DETAIL_ROWS} rows.`]] : []),
    ['Products tracked', rows.length],
    ['In stock (OK)', count('OK')],
    ['Low stock', count('LOW')],
    ['Out of stock', count('OUT OF STOCK')],
    ['Total stock value (at cost)', round2(rows.reduce((sum, r) => sum + r.value, 0))],
  ];

  return {
    sheets: [
      { name: 'Summary', rows: summary },
      {
        name: 'Inventory',
        rows: [
          ['SKU', 'Product', 'Category', 'Quantity', 'Reorder level', 'Status', 'Unit cost', 'Stock value'],
          ...rows.map((r) => [r.sku, r.name, r.category, r.quantity, r.reorderLevel, r.status, round2(r.cost), r.value]),
        ],
      },
    ],
  };
}

function buildFinancialReport(data) {
  const { totals, sales, costOfGoodsSold, period, truncated } = data;
  const revenue = num(totals._sum.subtotal);
  const grossProfit = revenue - costOfGoodsSold;

  const daily = new Map();
  for (const s of sales) {
    const day = isoDate(s.saleDate);
    const d = daily.get(day) || { sales: 0, subtotal: 0, tax: 0, discount: 0, grand: 0 };
    d.sales += 1;
    d.subtotal += num(s.subtotal);
    d.tax += num(s.taxTotal);
    d.discount += num(s.discount);
    d.grand += num(s.grandTotal);
    daily.set(day, d);
  }

  return {
    sheets: [
      {
        name: 'Summary',
        rows: [
          ['Metric', 'Value'],
          ...periodRows(period, truncated),
          ['Completed sales', totals._count._all],
          ['Revenue (subtotal)', round2(revenue)],
          ['Tax collected', round2(num(totals._sum.taxTotal))],
          ['Discounts', round2(num(totals._sum.discount))],
          ['Total received (grand total)', round2(num(totals._sum.grandTotal))],
          ['Cost of goods sold', round2(costOfGoodsSold)],
          ['Gross profit (revenue - COGS)', round2(grossProfit)],
          ['Gross margin %', revenue > 0 ? round2((grossProfit / revenue) * 100) : 0],
        ],
      },
      {
        name: 'Daily',
        rows: [
          ['Date', 'Sales', 'Subtotal', 'Tax', 'Discount', 'Grand total'],
          ...[...daily.entries()].map(([day, d]) => [day, d.sales, round2(d.subtotal), round2(d.tax), round2(d.discount), round2(d.grand)]),
        ],
      },
    ],
  };
}

function buildAnalyticsReport({ insights, anomalies, segments, period }) {
  return {
    sheets: [
      {
        name: 'Business Insights',
        rows: [
          ['Generated', 'Type', 'Title', 'Description', 'Metric value'],
          ...insights.map((i) => [isoDate(i.generatedAt), i.type, i.title, i.description, i.metricValue === null ? '' : num(i.metricValue)]),
        ],
      },
      {
        name: 'Anomalies (potential)',
        rows: [['Severity', 'Flagged sales'], ...anomalies.map((a) => [a.severity, a._count._all])],
      },
      {
        name: 'Customer Segments',
        rows: [['Segment', 'Customers'], ...segments.map((s) => [s.segment, s._count._all])],
      },
      {
        name: 'About',
        rows: [
          ['Item', 'Value'],
          ...periodRows(period, false),
          ['Note', 'Anomalies are statistically unusual sales flagged for human review, not confirmed problems.'],
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------
// 3. Rendering
// ---------------------------------------------------------------------

/** Excel limits sheet names to 31 chars and forbids : \ / ? * [ ] */
function sheetName(name) {
  return name.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);
}

function toWorksheet(sheet) {
  const cleaned = sheet.rows.map((row) => row.map(safeCell));
  return XLSX.utils.aoa_to_sheet(cleaned);
}

function renderWorkbook({ sheets }) {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    XLSX.utils.book_append_sheet(workbook, toWorksheet(sheet), sheetName(sheet.name));
  }
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

/** CSV holds a single table: the first DETAIL sheet (the second, else the first). */
function renderCsv({ sheets }) {
  const primary = sheets.length > 1 ? sheets[1] : sheets[0];
  return Buffer.from(XLSX.utils.sheet_to_csv(toWorksheet(primary)), 'utf8');
}

function pdfEscape(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Dependency-free PDF 1.4 renderer: formats all report sheets (Summary +
 * detail preview rows) into clean paginated A4/Letter text tables.
 */
function renderPdf({ sheets }, title = 'RETAILQ Report') {
  const lines = [title, '='.repeat(Math.min(title.length, 70)), ''];
  for (const sheet of sheets) {
    lines.push(`[${sheet.name}]`);
    const maxRows = Math.min(sheet.rows.length, 150);
    for (let r = 0; r < maxRows; r += 1) {
      const row = sheet.rows[r].map((c) => safeCell(c ?? '')).join('  |  ');
      lines.push(row.slice(0, 105));
    }
    if (sheet.rows.length > maxRows) {
      lines.push(`... (${sheet.rows.length - maxRows} additional rows omitted; export .xlsx or .csv for full data)`);
    }
    lines.push('');
  }

  const LINES_PER_PAGE = 46;
  const pages = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }
  if (!pages.length) pages.push([title]);

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const pageIds = [];

  for (const pageLines of pages) {
    const streamLines = ['BT', '/F1 9 Tf', '40 760 Td', '14 TL'];
    pageLines.forEach((line, idx) => {
      const esc = pdfEscape(line);
      streamLines.push(idx === 0 ? `(${esc}) Tj` : `T* (${esc}) Tj`);
    });
    streamLines.push('ET');
    const stream = streamLines.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

/**
 * @returns {Promise<{ sheets: Array<{ name: string, rows: any[][] }> }>}
 */
async function generateSheets(type, { periodStart, periodEnd } = {}, now = new Date()) {
  const period = resolvePeriod({ periodStart, periodEnd }, now);

  switch (type) {
    case 'SALES_REPORT':
      return buildSalesReport(await collectSalesData(period));
    case 'INVENTORY_REPORT':
      return buildInventoryReport(await collectInventoryData());
    case 'FINANCIAL_REPORT':
      return buildFinancialReport(await collectFinancialData(period));
    case 'ANALYTICS_REPORT':
      return buildAnalyticsReport(await collectAnalyticsData(period));
    default:
      throw new Error(`Report type "${type}" cannot be generated`);
  }
}

module.exports = {
  REPORT_LABELS,
  GENERATABLE_TYPES,
  MAX_DETAIL_ROWS,
  safeCell,
  resolvePeriod,
  stockStatus,
  buildSalesReport,
  buildInventoryReport,
  buildFinancialReport,
  buildAnalyticsReport,
  renderWorkbook,
  renderCsv,
  renderPdf,
  generateSheets,
};
