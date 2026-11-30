/**
 * RETAILQ - Business Insight Service
 * Business logic for business insight management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./business-insights.repository');

const businessInsightService = new BaseService(repository, {
  entityName: 'Business Insight',
  searchableFields: ['title', 'description'],
  filterableFields: ['type'],
  sortableFields: ['title', 'periodStart', 'periodEnd', 'generatedAt', 'createdAt'],
});

module.exports = businessInsightService;
