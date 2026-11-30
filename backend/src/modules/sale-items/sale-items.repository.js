/**
 * RETAILQ - SaleItem Repository
 * Repository Pattern: direct Prisma access for individual sale line
 * items. Most sale items are created as part of Sale creation (see
 * modules/sales) — this module exists for read access and manual
 * corrections by ADMIN/MANAGER.
 */
const BaseRepository = require('../../common/BaseRepository');

class SaleItemRepository extends BaseRepository {
  constructor() {
    super('saleItem');
  }
}

module.exports = new SaleItemRepository();
