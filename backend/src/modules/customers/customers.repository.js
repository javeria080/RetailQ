/**
 * RETAILQ - Customer Repository
 * Repository Pattern: all direct Prisma access for customer records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class CustomerRepository extends BaseRepository {
  constructor() {
    super('customer');
  }
}

module.exports = new CustomerRepository();
