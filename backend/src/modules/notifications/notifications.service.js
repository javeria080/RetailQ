/**
 * RETAILQ - Notification Service
 * Business logic for notification management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 *
 * On top of the generic CRUD, this module exposes the helpers the rest
 * of the app uses to actually CREATE notifications (low stock, critical
 * anomalies, import/video terminal states):
 *   - notifyUsers(userIds, payload)
 *   - notifyRoles(roles, payload)
 *
 * Both helpers are deliberately failure-safe: a problem while writing a
 * notification is logged and swallowed, because a missing alert must
 * never roll back or fail the business operation that triggered it
 * (a sale, an import, a video upload...).
 */
const BaseService = require('../../common/BaseService');
const logger = require('../../config/logger');
const { prisma } = require('../../config/db');
const repository = require('./notifications.repository');

const NOTIFICATION_TYPES = Object.freeze(['INFO', 'WARNING', 'ALERT', 'SUCCESS']);

const notificationService = new BaseService(repository, {
  entityName: 'Notification',
  searchableFields: ['title', 'message'],
  filterableFields: ['userId', 'isRead', 'type'],
  sortableFields: ['createdAt', 'isRead'],
  booleanFields: ['isRead'],
});

/**
 * Creates one notification per recipient.
 * @param {string[]} userIds
 * @param {{ title: string, message: string, type?: 'INFO'|'WARNING'|'ALERT'|'SUCCESS', link?: string, actorName?: string }} payload
 * @returns {Promise<number>} number of notifications written (0 on failure / no recipients)
 */
async function notifyUsers(userIds, { title, message, type = 'INFO', link = null, actorName = null }) {
  try {
    const recipients = [...new Set((userIds || []).filter(Boolean))];
    if (!recipients.length) return 0;

    const safeType = NOTIFICATION_TYPES.includes(type) ? type : 'INFO';
    const result = await prisma.notification.createMany({
      data: recipients.map((userId) => ({
        userId,
        title,
        message,
        type: safeType,
        ...(link ? { link } : {}),
        ...(actorName ? { actorName } : {}),
      })),
    });
    return result.count;
  } catch (err) {
    logger.error(`[notifications] Failed to create notification "${title}": ${err.message}`);
    return 0;
  }
}

/**
 * Creates a notification for every ACTIVE user holding one of the roles.
 * @param {string[]} roles - e.g. ['ADMIN', 'MANAGER']
 */
async function notifyRoles(roles, payload) {
  try {
    const users = await prisma.user.findMany({
      where: { role: { in: roles }, status: 'ACTIVE' },
      select: { id: true },
    });
    return await notifyUsers(
      users.map((u) => u.id),
      payload
    );
  } catch (err) {
    logger.error(`[notifications] Failed to resolve recipients for "${payload && payload.title}": ${err.message}`);
    return 0;
  }
}

const CASHIER_RESTRICTED_WHERE = {
  AND: [
    { NOT: { title: { contains: 'report' } } },
    { NOT: { message: { contains: 'report' } } },
    { NOT: { title: { contains: 'Supplier' } } },
    { NOT: { link: { startsWith: '/reports' } } },
    { NOT: { link: { startsWith: '/suppliers' } } },
    { NOT: { link: { startsWith: '/videos' } } },
    { NOT: { link: { startsWith: '/forecasts' } } },
    { NOT: { link: { startsWith: '/ai-insights' } } },
    { NOT: { link: { startsWith: '/business-insights' } } },
    { NOT: { link: { startsWith: '/users' } } },
    { NOT: { link: { startsWith: '/audit-logs' } } },
  ],
};

const originalList = notificationService.list.bind(notificationService);
notificationService.list = async function listWithRoleFilter(query = {}, extraWhere = {}) {
  let mergedExtra = extraWhere;
  if (query.userId && prisma.user?.findUnique) {
    const owner = await prisma.user.findUnique({ where: { id: query.userId }, select: { role: true } });
    if (owner?.role === 'CASHIER') {
      mergedExtra = Object.keys(extraWhere || {}).length
        ? { AND: [extraWhere, CASHIER_RESTRICTED_WHERE] }
        : CASHIER_RESTRICTED_WHERE;
    }
  }
  return originalList(query, mergedExtra);
};

module.exports = Object.assign(notificationService, { notifyUsers, notifyRoles });
