/**
 * RETAILQ - Forecast Service
 * Business logic for forecast management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./forecasts.repository');

const forecastService = new BaseService(repository, {
  entityName: 'Forecast',
  searchableFields: [],
  filterableFields: ['type', 'productId'],
  sortableFields: ['periodStart', 'periodEnd', 'predictedValue', 'confidenceScore', 'createdAt'],
  include: { product: true },
});

module.exports = forecastService;
