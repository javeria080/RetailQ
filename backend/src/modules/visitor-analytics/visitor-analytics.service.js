/**
 * RETAILQ - Visitor Analytics Service
 * Business logic for visitor analytics management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./visitor-analytics.repository');

function normalizeVisitorTotals(record) {
  if (!record) return record;
  const newCount = Math.max(0, Number(record.newVisitors || 0));
  const returningCount = Math.max(0, Number(record.returningVisitors || 0));
  const sum = newCount + returningCount;
  const total = Math.max(0, Number(record.totalVisitors || 0), sum);
  return {
    ...record,
    newVisitors: newCount,
    returningVisitors: returningCount,
    totalVisitors: total,
  };
}

const visitorAnalyticsService = new BaseService(repository, {
  entityName: 'Visitor Analytics',
  searchableFields: [],
  filterableFields: ['videoId'],
  sortableFields: ['date', 'totalVisitors', 'createdAt'],
  include: { video: true },
  mapOut: normalizeVisitorTotals,
  beforeCreate: (data) => normalizeVisitorTotals(data),
  beforeUpdate: (_id, data, existing) => {
    const merged = {
      newVisitors: data.newVisitors ?? existing.newVisitors,
      returningVisitors: data.returningVisitors ?? existing.returningVisitors,
      totalVisitors: data.totalVisitors ?? existing.totalVisitors,
    };
    const normalized = normalizeVisitorTotals(merged);
    return { ...data, totalVisitors: normalized.totalVisitors };
  },
});

module.exports = visitorAnalyticsService;
