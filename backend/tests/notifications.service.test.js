/**
 * RETAILQ - Notification Service Tests
 * The helpers other modules use to actually CREATE notifications.
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({
  prisma: {
    notification: { createMany: jest.fn() },
    user: { findMany: jest.fn() },
  },
}));

const { prisma } = require('../src/config/db');
const notificationService = require('../src/modules/notifications/notifications.service');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.notification.createMany.mockResolvedValue({ count: 0 });
});

describe('notifyUsers', () => {
  it('creates one notification per distinct recipient', async () => {
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    const count = await notificationService.notifyUsers(['u1', 'u2', 'u1', null], { title: 'Hi', message: 'There', type: 'SUCCESS' });

    expect(count).toBe(2);
    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        { userId: 'u1', title: 'Hi', message: 'There', type: 'SUCCESS' },
        { userId: 'u2', title: 'Hi', message: 'There', type: 'SUCCESS' },
      ],
    });
  });

  it('falls back to INFO for an unknown type', async () => {
    await notificationService.notifyUsers(['u1'], { title: 'Hi', message: 'There', type: 'BOGUS' });

    expect(prisma.notification.createMany.mock.calls[0][0].data[0].type).toBe('INFO');
  });

  it('does nothing without recipients', async () => {
    await expect(notificationService.notifyUsers([], { title: 'Hi', message: 'There' })).resolves.toBe(0);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  it('swallows database errors (a missing alert must not break the caller)', async () => {
    prisma.notification.createMany.mockRejectedValue(new Error('boom'));

    await expect(notificationService.notifyUsers(['u1'], { title: 'Hi', message: 'There' })).resolves.toBe(0);
  });
});

describe('notifyRoles', () => {
  it('notifies every ACTIVE user holding one of the roles', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'admin-1' }, { id: 'mgr-1' }]);
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    const count = await notificationService.notifyRoles(['ADMIN', 'MANAGER'], { title: 'T', message: 'M', type: 'ALERT' });

    expect(count).toBe(2);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { role: { in: ['ADMIN', 'MANAGER'] }, status: 'ACTIVE' },
      select: { id: true },
    });
    expect(prisma.notification.createMany.mock.calls[0][0].data).toHaveLength(2);
  });

  it('swallows recipient-lookup errors', async () => {
    prisma.user.findMany.mockRejectedValue(new Error('boom'));

    await expect(notificationService.notifyRoles(['ADMIN'], { title: 'T', message: 'M' })).resolves.toBe(0);
  });
});
