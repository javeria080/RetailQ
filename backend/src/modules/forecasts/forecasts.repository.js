/**
 * RETAILQ - Forecast Repository
 * Repository Pattern: all direct Prisma access for forecast records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class ForecastRepository extends BaseRepository {
  constructor() {
    super('forecast');
  }
}

module.exports = new ForecastRepository();
