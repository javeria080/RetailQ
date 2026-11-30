/**
 * RETAILQ - Supplier Repository
 * Repository Pattern: all direct Prisma access for supplier records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class SupplierRepository extends BaseRepository {
  constructor() {
    super('supplier');
  }
}

module.exports = new SupplierRepository();
