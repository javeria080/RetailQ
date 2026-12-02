/**
 * RETAILQ - Event Notifications & Overstock Alert Tests
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({
  prisma: {
    user: { findMany: jest.fn() },
    notification: { createMany: jest.fn(), findFirst: jest.fn() },
    product: { findUnique: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

const { prisma } = require('../src/config/db');
const { emitRetailEvent } = require('../src/modules/notifications/event-notifications.helper');
const { notifyOverstockIfNeeded } = require('../src/modules/inventory/inventory.alerts');

describe('emitRetailEvent', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends deduplicated notifications with link & actorName and writes an audit log entry', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }, { id: 'mgr-1' }]);
    prisma.notification.createMany.mockResolvedValue({ count: 3 });
    prisma.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await emitRetailEvent({
      actor: { id: 'cashier-1', fullName: 'Demo Cashier' },
      action: 'SALE_CREATED',
      entity: 'Sale',
      entityId: 'sale-1',
      title: 'New sale: INV-1',
      message: 'Cashier recorded INV-1',
      type: 'SUCCESS',
      link: '/sales',
      roles: ['ADMIN', 'MANAGER'],
      extraUserIds: ['cashier-1', 'mgr-1'], // mgr-1 duplicated intentionally
      ipAddress: '127.0.0.1',
    });

    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          userId: 'cashier-1',
          link: '/sales',
          actorName: 'Demo Cashier',
          type: 'SUCCESS',
        }),
      ]),
    });
    expect(prisma.notification.createMany.mock.calls[0][0].data).toHaveLength(3);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        user: { connect: { id: 'cashier-1' } },
        action: 'SALE_CREATED',
        entity: 'Sale',
        entityId: 'sale-1',
      }),
    });
  });

  it('raises an overstock WARNING notification when restock crosses threshold', async () => {
    prisma.product.findUnique.mockResolvedValue({ name: 'Sugar 1kg', sku: 'GRO-001' });
    prisma.notification.findFirst.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }]);
    prisma.notification.createMany.mockResolvedValue({ count: 1 });

    const raised = await notifyOverstockIfNeeded({
      productId: 'p-1',
      before: 20,
      after: 250,
      reorderLevel: 10,
      reorderQuantity: 50,
    });

    expect(raised).toBe(1);
    expect(prisma.notification.createMany.mock.calls[0][0].data[0]).toMatchObject({
      type: 'WARNING',
      link: '/inventory',
      title: 'Overstock alert: Sugar 1kg (GRO-001)',
    });
  });
});
