/**
 * RETAILQ - Queue Analytics Service
 * Business logic for queue analytics management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./queue-analytics.repository');

const queueAnalyticsService = new BaseService(repository, {
  entityName: 'Queue Analytics',
  searchableFields: ['queueName'],
  filterableFields: ['videoId'],
  sortableFields: ['date', 'avgWaitTimeSeconds', 'maxQueueLength', 'createdAt'],
  include: { video: true },
});

module.exports = queueAnalyticsService;
