/**
 * RETAILQ - Business Insight Repository
 * Repository Pattern: all direct Prisma access for business insight records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class BusinessInsightRepository extends BaseRepository {
  constructor() {
    super('businessInsight');
  }
}

module.exports = new BusinessInsightRepository();
