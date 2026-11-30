/**
 * RETAILQ - Validation Schema Tests
 * Zod schemas touched by the QA fixes.
 */
const salesValidation = require('../src/modules/sales/sales.validation');
const reportsValidation = require('../src/modules/reports/reports.validation');
const auditValidation = require('../src/modules/audit-logs/audit-logs.validation');

const PRODUCT_ID = 'a0000000-0000-4000-8000-000000000001';

describe('create sale schema', () => {
  it('strips a client-sent taxTotal (tax is computed server-side)', () => {
    const parsed = salesValidation.createSchema.body.parse({
      taxTotal: 9999,
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    });

    expect(parsed.taxTotal).toBeUndefined();
    expect(parsed.items).toHaveLength(1);
  });

  it('still requires at least one line item', () => {
    expect(() => salesValidation.createSchema.body.parse({ items: [] })).toThrow();
  });
});

describe('generate report schema', () => {
  const schema = reportsValidation.generateSchema.body;

  it('accepts a data-backed type with an optional period and format', () => {
    const parsed = schema.parse({ type: 'SALES_REPORT', format: 'csv', periodStart: '2026-09-01', periodEnd: '2026-09-30' });

    expect(parsed.type).toBe('SALES_REPORT');
    expect(parsed.periodStart).toBeInstanceOf(Date);
  });

  it('accepts just a type', () => {
    expect(schema.parse({ type: 'INVENTORY_REPORT' }).type).toBe('INVENTORY_REPORT');
  });

  it('rejects CUSTOM (manual link entries cannot be generated)', () => {
    expect(() => schema.parse({ type: 'CUSTOM' })).toThrow();
  });

  it('rejects an unknown format', () => {
    expect(() => schema.parse({ type: 'SALES_REPORT', format: 'docx' })).toThrow();
  });

  it('rejects a period whose start is after its end', () => {
    expect(() => schema.parse({ type: 'SALES_REPORT', periodStart: '2026-10-01', periodEnd: '2026-09-01' })).toThrow(
      'Period start must be on or before period end'
    );
  });
});

describe('audit log list query schema', () => {
  const schema = auditValidation.listQuerySchema.query;

  it('accepts an empty query', () => {
    expect(() => schema.parse({})).not.toThrow();
  });

  it('accepts date-only and full ISO bounds', () => {
    expect(() => schema.parse({ from: '2026-10-01', to: '2026-10-05' })).not.toThrow();
    expect(() => schema.parse({ from: '2026-10-01T00:00:00Z' })).not.toThrow();
  });

  it('rejects a malformed date', () => {
    expect(() => schema.parse({ from: 'yesterday' })).toThrow();
  });

  it('rejects a non-uuid userId', () => {
    expect(() => schema.parse({ userId: 'abc' })).toThrow();
  });
});
