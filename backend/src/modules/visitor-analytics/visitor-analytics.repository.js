/**
 * RETAILQ - Visitor Analytics Repository
 * Repository Pattern: all direct Prisma access for visitor analytics records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class VisitorAnalyticsRepository extends BaseRepository {
  constructor() {
    super('visitorAnalytics');
  }
}

module.exports = new VisitorAnalyticsRepository();
