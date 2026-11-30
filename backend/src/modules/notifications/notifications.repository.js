/**
 * RETAILQ - Notification Repository
 * Repository Pattern: all direct Prisma access for notification records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class NotificationRepository extends BaseRepository {
  constructor() {
    super('notification');
  }
}

module.exports = new NotificationRepository();
