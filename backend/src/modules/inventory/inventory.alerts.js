/**
 * RETAILQ - Inventory Alerts
 * Raises a LOW-STOCK notification (to ADMIN + MANAGER users) at the
 * moment an inventory record's quantity CROSSES its reorderLevel, i.e.
 * it was above the level before and is at/below it now. Alerting on the
 * crossing - not on "is currently low" - means a product that stays low
 * for days produces one notification, not one per sale.
 *
 * Used by sales (stock consumed by a sale) and by manual inventory
 * edits. Never throws: alerts must not break the operation that
 * triggered them.
 */
const { ROLES } = require('../../config/constants');
const logger = require('../../config/logger');
const { prisma } = require('../../config/db');
const notificationService = require('../notifications/notifications.service');

/** True when stock dropped from above the reorder level to at/below it. */
function crossedReorderLevel(previousQuantity, currentQuantity, reorderLevel) {
  return previousQuantity > reorderLevel && currentQuantity <= reorderLevel;
}

async function hasActiveUnreadAlert(title, token) {
  if (!prisma.notification?.findFirst) return false;
  const where = {
    isRead: false,
    type: { in: ['WARNING', 'ALERT'] },
    OR: [{ title }],
  };
  if (token) {
    where.OR.push({ AND: [{ title: { startsWith: 'Low stock:' } }, { title: { contains: token } }] });
    where.OR.push({ AND: [{ title: { startsWith: 'Out of stock:' } }, { title: { contains: token } }] });
  }
  const existing = await prisma.notification.findFirst({ where, select: { id: true } });
  return !!existing;
}

async function resolveProductLabel(productId) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { name: true, sku: true },
  });
  return {
    product,
    label: product ? `${product.name} (${product.sku})` : `Product ${productId}`,
  };
}

async function sendLowStockNotification({ productId, quantity, reorderLevel }) {
  const { product, label } = await resolveProductLabel(productId);
  const outOfStock = quantity <= 0;
  const title = outOfStock ? `Out of stock: ${label}` : `Low stock: ${label}`;

  if (await hasActiveUnreadAlert(title, product?.sku)) return 0;

  return notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
    title,
    message: outOfStock
      ? `${label} is out of stock (reorder level: ${reorderLevel}). Restock it as soon as possible.`
      : `${label} is down to ${quantity} unit(s), at or below its reorder level of ${reorderLevel}.`,
    type: outOfStock ? 'ALERT' : 'WARNING',
    link: '/inventory',
  });
}

async function sendBundledLowStockNotification(crossedMovements) {
  const entries = [];
  for (const m of crossedMovements) {
    // eslint-disable-next-line no-await-in-loop
    const { product, label } = await resolveProductLabel(m.productId);
    const titleCandidate = m.after <= 0 ? `Out of stock: ${label}` : `Low stock: ${label}`;
    // eslint-disable-next-line no-await-in-loop
    const dup = await hasActiveUnreadAlert(titleCandidate, product?.sku);
    if (!dup) {
      entries.push({ ...m, label, sku: product?.sku || null });
    }
  }
  if (!entries.length) return 0;
  if (entries.length === 1) {
    const only = entries[0];
    return sendLowStockNotification({
      productId: only.productId,
      quantity: only.after,
      reorderLevel: only.reorderLevel,
    });
  }

  const outCount = entries.filter((e) => e.after <= 0).length;
  const title =
    outCount > 0
      ? `Restock alert: ${entries.length} products low or out of stock`
      : `Low stock: ${entries.length} products below reorder level`;
  const previewItems = entries
    .slice(0, 8)
    .map((e) => `${e.label}: ${Math.max(0, e.after)} left (min ${e.reorderLevel})`)
    .join('; ');
  const suffix = entries.length > 8 ? `; and ${entries.length - 8} more` : '.';
  const message = `Restock these products: ${previewItems}${suffix}`;

  if (await hasActiveUnreadAlert(title, null)) return 0;

  await notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
    title,
    message,
    type: outCount > 0 ? 'ALERT' : 'WARNING',
    link: '/inventory',
  });
  return entries.length;
}

/**
 * Marks unread low-stock / out-of-stock notifications as read when a restock
 * or void/refund brings stock back strictly above its reorder threshold.
 */
async function resolveRestockAlerts(restockedItems) {
  let cleared = 0;
  try {
    if (!prisma.notification?.updateMany) return 0;
    const eligible = (restockedItems || []).filter(
      (item) => Number(item.newQuantity) > Number(item.reorderLevel ?? 10)
    );
    if (!eligible.length) return 0;

    for (const item of eligible) {
      // eslint-disable-next-line no-await-in-loop
      const { product } = item.sku
        ? { product: { sku: item.sku, name: item.name || item.sku } }
        : await resolveProductLabel(item.productId);
      const token = product?.sku || product?.name;
      if (!token) continue;

      // Clear single-product unread alerts for this SKU
      // eslint-disable-next-line no-await-in-loop
      const res = await prisma.notification.updateMany({
        where: {
          isRead: false,
          type: { in: ['WARNING', 'ALERT'] },
          OR: [
            { AND: [{ title: { startsWith: 'Low stock:' } }, { title: { contains: token } }] },
            { AND: [{ title: { startsWith: 'Out of stock:' } }, { title: { contains: token } }] },
            { AND: [{ title: { contains: 'stockout risk' } }, { message: { contains: token } }] },
          ],
        },
        data: { isRead: true },
      });
      cleared += res?.count || 0;
    }

    // If all products across inventory are now healthy above reorderLevel, clear bundled restock alerts too
    if (prisma.inventory?.findMany && prisma.notification?.findMany) {
      const stillLowCount = await prisma.inventory.findMany({
        where: { quantity: { lte: 10 } },
        take: 1,
        select: { id: true },
      });
      if (!stillLowCount.length) {
        const res = await prisma.notification.updateMany({
          where: {
            isRead: false,
            type: { in: ['WARNING', 'ALERT'] },
            OR: [
              { title: { startsWith: 'Restock alert:' } },
              { title: { startsWith: 'Low stock:' } },
            ],
          },
          data: { isRead: true },
        });
        cleared += res?.count || 0;
      }
    }
  } catch (err) {
    logger.error(`[inventory-alerts] Failed to clear restock notifications: ${err.message}`);
  }
  return cleared;
}

/**
 * @param {Array<{ productId: string, before: number, after: number, reorderLevel: number }>} movements
 * @param {{ bundleAll?: boolean }} [options]
 * @returns {Promise<number>} how many low-stock alerts were raised
 */
async function notifyLowStockCrossings(movements, options = {}) {
  let raised = 0;
  try {
    const crossed = (movements || []).filter((m) =>
      crossedReorderLevel(m.before, m.after, m.reorderLevel)
    );
    if (!crossed.length) return 0;

    if (crossed.length > 1 || options?.bundleAll) {
      return await sendBundledLowStockNotification(crossed);
    }

    const m = crossed[0];
    const sent = await sendLowStockNotification({
      productId: m.productId,
      quantity: m.after,
      reorderLevel: m.reorderLevel,
    });
    raised = sent > 0 ? 1 : 0;
  } catch (err) {
    logger.error(`[inventory-alerts] Failed to raise low-stock notification: ${err.message}`);
  }
  return raised;
}

/**
 * Takes a snapshot of existing INVENTORY_ALERT titles before running AI
 * inventory prediction so we only alert on newly surfaced stockout risks.
 */
async function snapshotForecastAlertTitles() {
  try {
    if (!prisma.businessInsight?.findMany) return null;
    const rows = await prisma.businessInsight.findMany({
      where: { type: 'INVENTORY_ALERT' },
      select: { title: true },
    });
    return new Set(rows.map((r) => r.title));
  } catch (err) {
    logger.error(`[inventory-alerts] Could not snapshot forecast alerts: ${err.message}`);
    return null;
  }
}

/**
 * After `predictInventory` finishes, notifies ADMIN/MANAGER users (ONCE per run,
 * deduplicated) when new forecast-driven stockout risks appear.
 */
async function notifyNewForecastStockouts(previousTitles = null) {
  try {
    if (!prisma.businessInsight?.findMany) return 0;
    const current = await prisma.businessInsight.findMany({
      where: { type: 'INVENTORY_ALERT' },
      orderBy: { metricValue: 'asc' },
      take: 25,
      select: { title: true, description: true, metricValue: true },
    });
    if (!current.length) return 0;

    const fresh =
      previousTitles instanceof Set
        ? current.filter((item) => !previousTitles.has(item.title))
        : current;
    if (!fresh.length) return 0;

    const names = fresh.slice(0, 6).map((item) => item.title.replace(/^Reorder recommended:\s*/i, ''));
    const extraCount = fresh.length > 6 ? ` (+${fresh.length - 6} more)` : '';
    const title =
      fresh.length === 1
        ? `Forecast stockout risk: ${names[0]}`
        : `Forecast stockout risk: ${fresh.length} products`;
    const message = `AI inventory forecast predicts potential stockouts for: ${names.join(', ')}${extraCount}. Review reorder recommendations.`;

    if (await hasActiveUnreadAlert(title, fresh.length === 1 ? names[0] : null)) return 0;

    await notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
      title,
      message,
      type: 'WARNING',
    });
    return fresh.length;
  } catch (err) {
    logger.error(`[inventory-alerts] Failed to notify forecast stockout risks: ${err.message}`);
    return 0;
  }
}

async function notifyOverstockIfNeeded({ productId, before = 0, after, reorderLevel = 10, reorderQuantity = 50 }) {
  let raised = 0;
  try {
    const threshold = Math.max(Number(reorderQuantity || 50) * 3, Number(reorderLevel || 10) * 5, 100);
    if (Number(before) <= threshold && Number(after) > threshold) {
      const { product, label } = await resolveProductLabel(productId);
      const title = `Overstock alert: ${label}`;
      if (await hasActiveUnreadAlert(title, product?.sku)) return 0;
      const sent = await notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
        title,
        message: `${label} reached ${after} unit(s), exceeding the overstock threshold of ${threshold} units.`,
        type: 'WARNING',
        link: '/inventory',
      });
      raised = sent > 0 ? 1 : 0;
    }
  } catch (err) {
    logger.error(`[inventory-alerts] Failed to notify overstock alert: ${err.message}`);
  }
  return raised;
}

module.exports = {
  crossedReorderLevel,
  notifyLowStockCrossings,
  notifyOverstockIfNeeded,
  resolveRestockAlerts,
  snapshotForecastAlertTitles,
  notifyNewForecastStockouts,
};
