/**
 * RETAILQ - Tracking Analytics Repository
 * Repository Pattern: all direct Prisma access for tracking analytics records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class TrackingAnalyticsRepository extends BaseRepository {
  constructor() {
    super('trackingAnalytics');
  }
}

module.exports = new TrackingAnalyticsRepository();
