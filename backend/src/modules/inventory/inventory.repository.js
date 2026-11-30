/**
 * RETAILQ - Inventory Repository
 * Repository Pattern: all direct Prisma access for inventory records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class InventoryRepository extends BaseRepository {
  constructor() {
    super('inventory');
  }
}

module.exports = new InventoryRepository();
