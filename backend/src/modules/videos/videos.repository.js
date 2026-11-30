/**
 * RETAILQ - Video Repository
 * Repository Pattern: all direct Prisma access for video records.
 * Extends BaseRepository (see common/BaseRepository.js) for the
 * standard CRUD primitives; add bespoke queries here as needed.
 */
const BaseRepository = require('../../common/BaseRepository');

class VideoRepository extends BaseRepository {
  constructor() {
    super('video');
  }
}

module.exports = new VideoRepository();
