/**
 * RETAILQ - Queue Analytics Repository
 * Repository Pattern: all direct Prisma access for queue analytics records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class QueueAnalyticsRepository extends BaseRepository {
  constructor() {
    super('queueAnalytics');
  }
}

module.exports = new QueueAnalyticsRepository();
