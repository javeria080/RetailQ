/**
 * RETAILQ - Inventory Alert Tests
 * A low-stock notification is raised when stock CROSSES the reorder
 * level - once - not on every sale while it stays low.
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({
  prisma: {
    product: { findUnique: jest.fn() },
    notification: { findFirst: jest.fn(), updateMany: jest.fn(), findMany: jest.fn() },
    inventory: { findMany: jest.fn() },
    businessInsight: { findMany: jest.fn() },
  },
}));
jest.mock('../src/modules/notifications/notifications.service', () => ({
  notifyRoles: jest.fn(),
}));

const { prisma } = require('../src/config/db');
const notificationService = require('../src/modules/notifications/notifications.service');
const {
  crossedReorderLevel,
  notifyLowStockCrossings,
  resolveRestockAlerts,
  snapshotForecastAlertTitles,
  notifyNewForecastStockouts,
} = require('../src/modules/inventory/inventory.alerts');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.product.findUnique.mockResolvedValue({ name: 'Cola 500ml', sku: 'BEV-1' });
  prisma.notification.findFirst.mockResolvedValue(null);
  prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  prisma.inventory.findMany.mockResolvedValue([]);
  prisma.businessInsight.findMany.mockResolvedValue([]);
  notificationService.notifyRoles.mockResolvedValue(2);
});

describe('crossedReorderLevel', () => {
  it('is true when stock drops from above the level to the level', () => {
    expect(crossedReorderLevel(11, 10, 10)).toBe(true);
  });

  it('is true when stock drops well below the level', () => {
    expect(crossedReorderLevel(50, 0, 10)).toBe(true);
  });

  it('is false while stock stays above the level', () => {
    expect(crossedReorderLevel(50, 11, 10)).toBe(false);
  });

  it('is false when stock was ALREADY at/below the level (no repeat alerts)', () => {
    expect(crossedReorderLevel(10, 5, 10)).toBe(false);
    expect(crossedReorderLevel(3, 0, 10)).toBe(false);
  });

  it('is false when stock goes up', () => {
    expect(crossedReorderLevel(5, 40, 10)).toBe(false);
  });
});

describe('notifyLowStockCrossings', () => {
  it('sends a WARNING to ADMIN + MANAGER users when stock crosses the level', async () => {
    const raised = await notifyLowStockCrossings([{ productId: 'p1', before: 20, after: 8, reorderLevel: 10 }]);

    expect(raised).toBe(1);
    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({ type: 'WARNING', title: expect.stringContaining('Low stock: Cola 500ml (BEV-1)') })
    );
  });

  it('escalates to an ALERT when the product is out of stock', async () => {
    await notifyLowStockCrossings([{ productId: 'p1', before: 20, after: 0, reorderLevel: 10 }]);

    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({ type: 'ALERT', title: expect.stringContaining('Out of stock') })
    );
  });

  it('sends nothing when no product crossed its level', async () => {
    const raised = await notifyLowStockCrossings([
      { productId: 'p1', before: 50, after: 40, reorderLevel: 10 },
      { productId: 'p2', before: 5, after: 2, reorderLevel: 10 },
    ]);

    expect(raised).toBe(0);
    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });

  it('never throws, even if notifying fails', async () => {
    notificationService.notifyRoles.mockRejectedValue(new Error('db down'));

    await expect(notifyLowStockCrossings([{ productId: 'p1', before: 20, after: 1, reorderLevel: 10 }])).resolves.toBe(0);
  });

  it('copes with an empty or missing list', async () => {
    await expect(notifyLowStockCrossings([])).resolves.toBe(0);
    await expect(notifyLowStockCrossings(undefined)).resolves.toBe(0);
  });

  it('bundles multiple low-stock crossings into ONE deduplicated summary alert', async () => {
    prisma.product.findUnique
      .mockResolvedValueOnce({ name: 'Cola 500ml', sku: 'BEV-1' })
      .mockResolvedValueOnce({ name: 'Chips 150g', sku: 'SNK-2' });

    const raised = await notifyLowStockCrossings([
      { productId: 'p1', before: 20, after: 4, reorderLevel: 10 },
      { productId: 'p2', before: 15, after: 0, reorderLevel: 10 },
    ]);

    expect(raised).toBe(2);
    expect(notificationService.notifyRoles).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({
        type: 'ALERT',
        title: expect.stringContaining('Restock alert: 2 products'),
        message: expect.stringContaining('Restock these products:'),
      })
    );
  });

  it('skips creating a duplicate unread alert if one already exists', async () => {
    prisma.notification.findFirst.mockResolvedValueOnce({ id: 'notif-existing' });
    const raised = await notifyLowStockCrossings([{ productId: 'p1', before: 20, after: 5, reorderLevel: 10 }]);
    expect(raised).toBe(0);
    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });

  it('resolves unread low-stock alerts when stock rises strictly above reorderLevel', async () => {
    const cleared = await resolveRestockAlerts([
      { productId: 'p1', sku: 'BEV-1', previousQuantity: 2, newQuantity: 50, reorderLevel: 10 },
    ]);
    expect(cleared).toBeGreaterThanOrEqual(1);
    expect(prisma.notification.updateMany).toHaveBeenCalled();
  });

  it('snapshots and notifies once for newly predicted AI stockout risks', async () => {
    prisma.businessInsight.findMany
      .mockResolvedValueOnce([{ title: 'Reorder recommended: Old Item' }])
      .mockResolvedValueOnce([
        { title: 'Reorder recommended: Old Item', metricValue: 2 },
        { title: 'Reorder recommended: Fresh Juice', metricValue: 4 },
      ]);

    const before = await snapshotForecastAlertTitles();
    const sent = await notifyNewForecastStockouts(before);

    expect(sent).toBe(1);
    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({
        type: 'WARNING',
        title: 'Forecast stockout risk: Fresh Juice',
      })
    );
  });
});
