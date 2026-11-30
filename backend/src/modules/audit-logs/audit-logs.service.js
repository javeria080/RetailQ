/**
 * RETAILQ - Audit Log Service
 * Read-only access to the audit trail (logins, password resets...) with
 * pagination, search, exact-match filters (user / action / entity),
 * an optional createdAt date range, and the acting user's basic details.
 * Never exposes the user's password hash or other sensitive columns.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./audit-logs.repository');

const auditLogService = new BaseService(repository, {
  entityName: 'Audit Log',
  searchableFields: ['action', 'entity', 'entityId', 'ipAddress'],
  filterableFields: ['userId', 'action', 'entity'],
  sortableFields: ['createdAt', 'action'],
  defaultSort: { createdAt: 'desc' },
  include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
});

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Turns optional `from` / `to` into a Prisma createdAt range. A date-only
 * `to` ("2026-10-05") includes that whole day, not just its midnight.
 */
function buildDateRangeWhere({ from, to } = {}) {
  const range = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = DATE_ONLY.test(to) ? new Date(`${to}T23:59:59.999Z`) : new Date(to);
  return Object.keys(range).length ? { createdAt: range } : {};
}

module.exports = {
  list: (query) => auditLogService.list(query, buildDateRangeWhere(query)),
  getById: (id) => auditLogService.getById(id),
  buildDateRangeWhere,
};
