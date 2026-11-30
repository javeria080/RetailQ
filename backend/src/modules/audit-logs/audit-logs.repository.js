/**
 * RETAILQ - Audit Log Repository
 * Repository Pattern: all direct Prisma access for audit log records.
 * Extends BaseRepository (see common/BaseRepository.js). Audit logs are
 * append-only and written elsewhere (auth.repository.js::createAuditLog);
 * this module only READS them.
 */
const BaseRepository = require('../../common/BaseRepository');

class AuditLogRepository extends BaseRepository {
  constructor() {
    super('auditLog');
  }
}

module.exports = new AuditLogRepository();
