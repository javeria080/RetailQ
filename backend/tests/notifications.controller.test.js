/**
 * RETAILQ - Notification Controller Tests
 * Notifications are personal: now that the app creates real alerts, one
 * user (e.g. a cashier) must never see another user's.
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({ prisma: { notification: {}, user: {} } }));
jest.mock('../src/modules/notifications/notifications.service', () => ({
  list: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const service = require('../src/modules/notifications/notifications.service');
const controller = require('../src/modules/notifications/notifications.controller');

const cashier = { id: 'cashier-1', role: 'CASHIER' };
const manager = { id: 'manager-1', role: 'MANAGER' };
const admin = { id: 'admin-1', role: 'ADMIN' };

function mockRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

/**
 * asyncHandler does not return its promise - it hands a rejection to next()
 * - so wait until the handler either responds or calls next(error).
 */
function run(handler, req) {
  return new Promise((resolve) => {
    const res = mockRes();
    res.json = jest.fn().mockImplementation(() => {
      resolve({ res, error: undefined });
      return res;
    });
    const next = jest.fn().mockImplementation((error) => resolve({ res, error }));
    handler({ query: {}, params: {}, body: {}, ...req }, res, next);
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  service.list.mockResolvedValue({ data: [], meta: {} });
  service.update.mockResolvedValue({ id: 'n1' });
  service.create.mockResolvedValue({ id: 'n1' });
  service.remove.mockResolvedValue(true);
});

describe('list', () => {
  it("always scopes a non-admin to their own notifications, ignoring a supplied userId", async () => {
    await run(controller.list, { user: cashier, query: { userId: 'manager-1' } });

    expect(service.list).toHaveBeenCalledWith({ userId: 'cashier-1' });
  });

  it('scopes a manager to their own notifications too', async () => {
    await run(controller.list, { user: manager, query: {} });

    expect(service.list).toHaveBeenCalledWith({ userId: 'manager-1' });
  });

  it('lets an admin look at another user by passing userId', async () => {
    await run(controller.list, { user: admin, query: { userId: 'cashier-1' } });

    expect(service.list).toHaveBeenCalledWith({ userId: 'cashier-1' });
  });

  it("defaults an admin to their own notifications when no userId is given", async () => {
    await run(controller.list, { user: admin, query: {} });

    expect(service.list).toHaveBeenCalledWith({ userId: 'admin-1' });
  });
});

describe('single-record access', () => {
  it("hides someone else's notification from a non-admin with a 404", async () => {
    service.getById.mockResolvedValue({ id: 'n1', userId: 'manager-1' });

    const { error } = await run(controller.getOne, { user: cashier, params: { id: 'n1' } });

    expect(error).toMatchObject({ statusCode: 404 });
  });

  it('returns the notification to its owner', async () => {
    service.getById.mockResolvedValue({ id: 'n1', userId: 'cashier-1' });

    const { res, error } = await run(controller.getOne, { user: cashier, params: { id: 'n1' } });

    expect(error).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('lets an admin read any notification', async () => {
    service.getById.mockResolvedValue({ id: 'n1', userId: 'manager-1' });

    const { error } = await run(controller.getOne, { user: admin, params: { id: 'n1' } });

    expect(error).toBeUndefined();
  });

  it("does not let a non-admin update or delete another user's notification", async () => {
    service.getById.mockResolvedValue({ id: 'n1', userId: 'manager-1' });

    const updated = await run(controller.update, { user: cashier, params: { id: 'n1' }, body: { isRead: true } });
    const removed = await run(controller.remove, { user: cashier, params: { id: 'n1' } });

    expect(updated.error).toMatchObject({ statusCode: 404 });
    expect(removed.error).toMatchObject({ statusCode: 404 });
    expect(service.update).not.toHaveBeenCalled();
    expect(service.remove).not.toHaveBeenCalled();
  });

  it('lets an owner mark their notification read, but not re-address it to someone else', async () => {
    service.getById.mockResolvedValue({ id: 'n1', userId: 'cashier-1' });

    await run(controller.update, { user: cashier, params: { id: 'n1' }, body: { isRead: true, userId: 'admin-1' } });

    expect(service.update).toHaveBeenCalledWith('n1', { isRead: true });
  });
});

describe('create', () => {
  it('forces a non-admin to create notifications for themselves only', async () => {
    await run(controller.create, { user: cashier, body: { userId: 'admin-1', title: 'x', message: 'y' } });

    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'cashier-1' }));
  });

  it('lets an admin address a notification to another user', async () => {
    await run(controller.create, { user: admin, body: { userId: 'cashier-1', title: 'x', message: 'y' } });

    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'cashier-1' }));
  });
});
