/**
 * RETAILQ - Event Notifications Helper
 * Dispatches role-scoped, actor-attributed notifications (with deep links)
 * and matching audit trail records for retail events without ever throwing.
 */
const logger = require('../../config/logger');
const { prisma } = require('../../config/db');
const { ROLES } = require('../../config/constants');
const notificationService = require('../notifications/notifications.service');
const { recordAuditEvent } = require('../audit-logs/audit.helper');

async function resolveRecipients({ roles = [], extraUserIds = [] }) {
  const recipients = new Set((extraUserIds || []).filter(Boolean));
  if (roles.length && prisma?.user && typeof prisma.user.findMany === 'function') {
    try {
      const roleUsers = await prisma.user.findMany({
        where: { role: { in: roles }, status: 'ACTIVE' },
        select: { id: true },
      });
      (roleUsers || []).forEach((u) => recipients.add(u.id));
    } catch (err) {
      logger.warn(`[event-notifications] Role user lookup failed: ${err.message}`);
    }
  }
  return [...recipients];
}

async function emitRetailEvent({
  actor = null,
  action,
  entity,
  entityId = null,
  title,
  message,
  type = 'INFO',
  link = null,
  roles = [ROLES.ADMIN, ROLES.MANAGER],
  extraUserIds = [],
  newValues = null,
  ipAddress = null,
  skipAudit = false,
}) {
  try {
    const actorName = actor?.fullName || actor?.email || 'System';
    const actorId = actor?.id || null;

    if (title && message) {
      const recipients = await resolveRecipients({ roles, extraUserIds });
      if (recipients.length) {
        await notificationService.notifyUsers(recipients, {
          title,
          message,
          type,
          link,
          actorName,
        });
      }
    }

    if (!skipAudit && action) {
      await recordAuditEvent({
        userId: actorId,
        action,
        entity,
        entityId,
        newValues,
        ipAddress,
      });
    }
  } catch (err) {
    logger.warn(`[event-notifications] Failed to emit event ${action}: ${err.message}`);
  }
}

module.exports = { emitRetailEvent };
