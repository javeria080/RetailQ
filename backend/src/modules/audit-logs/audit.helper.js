/**
 * RETAILQ - Audit Log Helper
 * Failure-safe utility for recording business & security events into `audit_logs`
 * from retail controllers/services without breaking unit tests or caller mutations.
 */
const logger = require('../../config/logger');
const { prisma } = require('../../config/db');

async function recordAuditEvent({
  userId = null,
  action,
  entity = null,
  entityId = null,
  newValues = null,
  metadata = null,
  ipAddress = null,
}) {
  try {
    if (!prisma?.auditLog || typeof prisma.auditLog.create !== 'function') return null;
    const payloadMeta = metadata || newValues || undefined;
    return await prisma.auditLog.create({
      data: {
        ...(userId ? { user: { connect: { id: userId } } } : {}),
        action: String(action || 'SYSTEM_EVENT').slice(0, 100),
        entity: entity ? String(entity).slice(0, 80) : null,
        entityId: entityId ? String(entityId).slice(0, 100) : null,
        ...(payloadMeta ? { metadata: payloadMeta } : {}),
        ipAddress: ipAddress ? String(ipAddress).slice(0, 45) : null,
      },
    });
  } catch (err) {
    logger.warn(`[audit.helper] Failed to write audit log (${action}): ${err.message}`);
    return null;
  }
}

module.exports = { recordAuditEvent };
