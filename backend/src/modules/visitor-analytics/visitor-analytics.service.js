/**
 * RETAILQ - Visitor Analytics Service
 * Business logic for visitor analytics management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./visitor-analytics.repository');

const visitorAnalyticsService = new BaseService(repository, {
  entityName: 'Visitor Analytics',
  searchableFields: [],
  filterableFields: ['videoId'],
  sortableFields: ['date', 'totalVisitors', 'createdAt'],
  include: { video: true },
});

module.exports = visitorAnalyticsService;
