/**
 * RETAILQ - Category Repository
 * Repository Pattern: all direct Prisma access for category records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class CategoryRepository extends BaseRepository {
  constructor() {
    super('category');
  }
}

module.exports = new CategoryRepository();
