/**
 * RETAILQ - Product Repository
 * Repository Pattern: all direct Prisma access for product records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class ProductRepository extends BaseRepository {
  constructor() {
    super('product');
  }
}

module.exports = new ProductRepository();
