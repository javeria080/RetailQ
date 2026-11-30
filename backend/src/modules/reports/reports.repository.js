/**
 * RETAILQ - Report Repository
 * Repository Pattern: all direct Prisma access for report records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class ReportRepository extends BaseRepository {
  constructor() {
    super('report');
  }
}

module.exports = new ReportRepository();
