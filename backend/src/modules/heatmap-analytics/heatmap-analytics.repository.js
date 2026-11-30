/**
 * RETAILQ - Heatmap Analytics Repository
 * Repository Pattern: all direct Prisma access for heatmap analytics records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class HeatmapAnalyticsRepository extends BaseRepository {
  constructor() {
    super('heatmapAnalytics');
  }
}

module.exports = new HeatmapAnalyticsRepository();
