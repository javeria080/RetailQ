/**
 * RETAILQ - Report Generator Tests
 * The build*() functions are pure (plain data in -> sheets out), so the
 * report contents are tested without a database. The render tests use the
 * real `xlsx` package to prove a valid workbook comes out.
 */
jest.mock('../src/config/db', () => ({ prisma: {} }));

const XLSX = require('xlsx');
const generator = require('../src/modules/reports/reports.generator');

const period = { start: new Date('2026-09-01T00:00:00Z'), end: new Date('2026-09-30T00:00:00Z') };
const sheetByName = (report, name) => report.sheets.find((s) => s.name === name);
const metric = (sheet, label) => (sheet.rows.find((r) => r[0] === label) || [])[1];

describe('safeCell (spreadsheet formula injection)', () => {
  it.each(['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\tTAB'])('prefixes %j so it cannot run as a formula', (value) => {
    expect(generator.safeCell(value).startsWith("'")).toBe(true);
  });

  it('leaves ordinary text and numbers alone', () => {
    expect(generator.safeCell('Cola 500ml')).toBe('Cola 500ml');
    expect(generator.safeCell(42)).toBe(42);
    expect(generator.safeCell(-5)).toBe(-5);
  });
});

describe('resolvePeriod', () => {
  it('uses the supplied dates and expands date-only periodEnd to end of day', () => {
    const { start, end } = generator.resolvePeriod({ periodStart: '2026-01-01', periodEnd: '2026-01-31' });
    expect(start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-31T23:59:59.999Z');
  });

  it('defaults to the 30 days ending now', () => {
    const now = new Date('2026-10-05T00:00:00Z');
    const { start, end } = generator.resolvePeriod({}, now);
    expect(end.getTime()).toBe(now.getTime());
    expect(start.toISOString().slice(0, 10)).toBe('2026-09-05');
  });
});

describe('stockStatus', () => {
  it('classifies stock levels', () => {
    expect(generator.stockStatus(0, 10)).toBe('OUT OF STOCK');
    expect(generator.stockStatus(-3, 10)).toBe('OUT OF STOCK');
    expect(generator.stockStatus(10, 10)).toBe('LOW');
    expect(generator.stockStatus(11, 10)).toBe('OK');
  });
});

describe('buildSalesReport', () => {
  const data = {
    period,
    truncated: false,
    totals: { _count: { _all: 2 }, _sum: { subtotal: 300, taxTotal: 30, discount: 10, grandTotal: 320 } },
    byPayment: [{ paymentMethod: 'CASH', _count: { _all: 2 }, _sum: { grandTotal: 320 } }],
    sales: [
      { invoiceNumber: 'INV-1', saleDate: new Date('2026-09-02'), status: 'COMPLETED', paymentMethod: 'CASH', subtotal: 100, taxTotal: 10, discount: 0, grandTotal: 110, customer: { fullName: 'Ayesha' } },
      { invoiceNumber: 'INV-2', saleDate: new Date('2026-09-03'), status: 'COMPLETED', paymentMethod: 'CASH', subtotal: 200, taxTotal: 20, discount: 10, grandTotal: 210, customer: null },
    ],
    topProducts: [{ sku: 'COLA', name: 'Cola', quantity: 9, revenue: 300 }],
  };

  it('summarises totals, tax and the average sale value', () => {
    const summary = sheetByName(generator.buildSalesReport(data), 'Summary');

    expect(metric(summary, 'Completed sales')).toBe(2);
    expect(metric(summary, 'Tax collected')).toBe(30);
    expect(metric(summary, 'Grand total')).toBe(320);
    expect(metric(summary, 'Average sale value')).toBe(160);
  });

  it('lists every sale, labelling customer-less sales as walk-in', () => {
    const sales = sheetByName(generator.buildSalesReport(data), 'Sales');

    expect(sales.rows).toHaveLength(3); // header + 2
    expect(sales.rows[1][2]).toBe('Ayesha');
    expect(sales.rows[2][2]).toBe('Walk-in');
  });

  it('handles an empty period without dividing by zero', () => {
    const empty = { ...data, totals: { _count: { _all: 0 }, _sum: {} }, byPayment: [], sales: [], topProducts: [] };
    const summary = sheetByName(generator.buildSalesReport(empty), 'Summary');

    expect(metric(summary, 'Average sale value')).toBe(0);
    expect(metric(summary, 'Grand total')).toBe(0);
  });

  it('notes when the detail sheet was truncated', () => {
    const summary = sheetByName(generator.buildSalesReport({ ...data, truncated: true }), 'Summary');
    expect(summary.rows.some((r) => r[0] === 'Note')).toBe(true);
  });
});

describe('buildInventoryReport', () => {
  const record = (sku, quantity, reorderLevel, costPrice) => ({
    quantity,
    reorderLevel,
    product: { sku, name: `Product ${sku}`, costPrice, unitPrice: costPrice * 2, category: { name: 'Drinks' } },
  });

  it('counts stock statuses and values stock at cost', () => {
    const report = generator.buildInventoryReport({
      truncated: false,
      records: [record('A', 0, 5, 10), record('B', 4, 5, 10), record('C', 20, 5, 2.5)],
    });
    const summary = sheetByName(report, 'Summary');

    expect(metric(summary, 'Products tracked')).toBe(3);
    expect(metric(summary, 'Out of stock')).toBe(1);
    expect(metric(summary, 'Low stock')).toBe(1);
    expect(metric(summary, 'In stock (OK)')).toBe(1);
    expect(metric(summary, 'Total stock value (at cost)')).toBe(90); // 0 + 40 + 50
  });

  it('never counts negative stock as negative value', () => {
    const report = generator.buildInventoryReport({ truncated: false, records: [record('A', -5, 5, 10)] });
    expect(metric(sheetByName(report, 'Summary'), 'Total stock value (at cost)')).toBe(0);
  });
});

describe('buildFinancialReport', () => {
  const data = {
    period,
    truncated: false,
    costOfGoodsSold: 120,
    totals: { _count: { _all: 3 }, _sum: { subtotal: 300, taxTotal: 30, discount: 0, grandTotal: 330 } },
    sales: [
      { saleDate: new Date('2026-09-02T09:00:00Z'), subtotal: 100, taxTotal: 10, discount: 0, grandTotal: 110 },
      { saleDate: new Date('2026-09-02T15:00:00Z'), subtotal: 100, taxTotal: 10, discount: 0, grandTotal: 110 },
      { saleDate: new Date('2026-09-03T10:00:00Z'), subtotal: 100, taxTotal: 10, discount: 0, grandTotal: 110 },
    ],
  };

  it('computes gross profit and margin from revenue and cost of goods sold', () => {
    const summary = sheetByName(generator.buildFinancialReport(data), 'Summary');

    expect(metric(summary, 'Gross profit (revenue - COGS)')).toBe(180);
    expect(metric(summary, 'Gross margin %')).toBe(60);
  });

  it('rolls sales up per day', () => {
    const daily = sheetByName(generator.buildFinancialReport(data), 'Daily');

    expect(daily.rows).toHaveLength(3); // header + 2 days
    expect(daily.rows[1]).toEqual(['2026-09-02', 2, 200, 20, 0, 220]);
    expect(daily.rows[2]).toEqual(['2026-09-03', 1, 100, 10, 0, 110]);
  });

  it('reports a 0% margin when there is no revenue', () => {
    const summary = sheetByName(
      generator.buildFinancialReport({ ...data, totals: { _count: { _all: 0 }, _sum: {} }, sales: [], costOfGoodsSold: 0 }),
      'Summary'
    );
    expect(metric(summary, 'Gross margin %')).toBe(0);
  });
});

describe('buildAnalyticsReport', () => {
  it('describes anomalies as potential, never confirmed', () => {
    const report = generator.buildAnalyticsReport({
      period,
      insights: [{ generatedAt: new Date('2026-09-10'), type: 'SALES_TREND', title: 'Up', description: 'Sales are up', metricValue: 1.5 }],
      anomalies: [{ severity: 'HIGH', _count: { _all: 3 } }],
      segments: [{ segment: 'CHAMPIONS', _count: { _all: 8 } }],
    });

    expect(sheetByName(report, 'Anomalies (potential)').rows[1]).toEqual(['HIGH', 3]);
    expect(JSON.stringify(sheetByName(report, 'About').rows)).toContain('not confirmed');
  });
});

describe('rendering', () => {
  const report = {
    sheets: [
      { name: 'Summary', rows: [['Metric', 'Value'], ['Total', 5]] },
      { name: 'Sales', rows: [['Invoice', 'Customer'], ['INV-1', '=HYPERLINK("http://evil")']] },
    ],
  };

  it('renderWorkbook produces a readable xlsx with one sheet per section', () => {
    const buffer = generator.renderWorkbook(report);
    const workbook = XLSX.read(buffer, { type: 'buffer' });

    expect(workbook.SheetNames).toEqual(['Summary', 'Sales']);
  });

  it('neutralises formula-looking customer data in the rendered file', () => {
    const workbook = XLSX.read(generator.renderWorkbook(report), { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets.Sales, { header: 1 });

    expect(rows[1][1].startsWith("'")).toBe(true);
  });

  it('renderCsv writes the detail sheet (the second sheet) as CSV', () => {
    const csv = generator.renderCsv(report).toString('utf8');

    expect(csv.split('\n')[0]).toBe('Invoice,Customer');
  });

  it('renderPdf produces a valid PDF document with summary and detail lines', () => {
    const pdf = generator.renderPdf(report, 'Sales Report');
    const text = pdf.toString('utf8');

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Sales Report');
    expect(text).toContain('Metric');
    expect(text).toContain('INV-1');
  });
});
