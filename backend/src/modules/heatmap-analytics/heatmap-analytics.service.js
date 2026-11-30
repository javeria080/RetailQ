/**
 * RETAILQ - Heatmap Analytics Service
 * Business logic for heatmap analytics management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./heatmap-analytics.repository');

const heatmapAnalyticsService = new BaseService(repository, {
  entityName: 'Heatmap Analytics',
  searchableFields: ['zoneName'],
  filterableFields: ['videoId'],
  sortableFields: ['date', 'intensityScore', 'avgDwellSeconds', 'createdAt'],
  include: { video: true },
});

module.exports = heatmapAnalyticsService;
