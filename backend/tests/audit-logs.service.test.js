/**
 * RETAILQ - Audit Log Service Tests
 */
jest.mock('../src/config/db', () => ({ prisma: { auditLog: {} } }));

const { buildDateRangeWhere } = require('../src/modules/audit-logs/audit-logs.service');

describe('buildDateRangeWhere', () => {
  it('returns no filter when neither bound is given', () => {
    expect(buildDateRangeWhere({})).toEqual({});
    expect(buildDateRangeWhere()).toEqual({});
  });

  it('builds a createdAt range from from/to', () => {
    const where = buildDateRangeWhere({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-02T00:00:00.000Z' });

    expect(where.createdAt.gte.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(where.createdAt.lte.toISOString()).toBe('2026-10-02T00:00:00.000Z');
  });

  it('includes the whole final day when `to` is a plain date', () => {
    const where = buildDateRangeWhere({ to: '2026-10-05' });

    expect(where.createdAt.lte.toISOString()).toBe('2026-10-05T23:59:59.999Z');
    expect(where.createdAt.gte).toBeUndefined();
  });

  it('supports an open-ended range (only from)', () => {
    const where = buildDateRangeWhere({ from: '2026-10-01' });

    expect(where.createdAt.gte).toBeDefined();
    expect(where.createdAt.lte).toBeUndefined();
  });
});
