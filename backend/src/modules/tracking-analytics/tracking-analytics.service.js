/**
 * RETAILQ - Tracking Analytics Service
 * Business logic for tracking analytics management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./tracking-analytics.repository');

const trackingAnalyticsService = new BaseService(repository, {
  entityName: 'Tracking Analytics',
  searchableFields: ['trackId'],
  filterableFields: ['videoId', 'objectType'],
  sortableFields: ['enteredAt', 'exitedAt', 'createdAt'],
  include: { video: true },
});

module.exports = trackingAnalyticsService;
