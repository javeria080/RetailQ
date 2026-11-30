/**
 * RETAILQ - Notification Trigger Tests
 * The app now CREATES notifications for: new critical anomalies and
 * videos finishing / failing processing (low-stock and import outcomes are
 * covered in inventory.alerts.test.js / imports.service.test.js).
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({
  prisma: {
    salesAnomaly: { findMany: jest.fn() },
    sale: { findMany: jest.fn() },
    video: {},
    user: {},
  },
}));
jest.mock('../src/modules/notifications/notifications.service', () => ({ notifyRoles: jest.fn() }));
jest.mock('../src/modules/videos/cv.client', () => ({}));

const { prisma } = require('../src/config/db');
const notificationService = require('../src/modules/notifications/notifications.service');
const salesAnomalyService = require('../src/modules/sales-anomalies/sales-anomalies.service');
const videoService = require('../src/modules/videos/videos.service');

beforeEach(() => {
  jest.resetAllMocks();
  notificationService.notifyRoles.mockResolvedValue(2);
});

describe('critical anomaly notifications', () => {
  it('snapshots the IDs of unreviewed CRITICAL anomalies', async () => {
    prisma.salesAnomaly.findMany.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);

    const ids = await salesAnomalyService.snapshotCriticalIds();

    expect(ids).toEqual(new Set(['a1', 'a2']));
    expect(prisma.salesAnomaly.findMany).toHaveBeenCalledWith({
      where: { severity: 'CRITICAL', isReviewed: false },
      select: { id: true },
    });
  });

  it('returns null if the snapshot fails (so nothing is wrongly reported as new)', async () => {
    prisma.salesAnomaly.findMany.mockRejectedValue(new Error('db'));

    await expect(salesAnomalyService.snapshotCriticalIds()).resolves.toBeNull();
  });

  it('sends ONE summary notification for the anomalies that are new since the snapshot', async () => {
    prisma.salesAnomaly.findMany.mockResolvedValue([
      { id: 'new-1', saleId: 's1', anomalyScore: 95 },
      { id: 'old-1', saleId: 's2', anomalyScore: 90 },
      { id: 'new-2', saleId: 's3', anomalyScore: 88 },
    ]);
    prisma.sale.findMany.mockResolvedValue([
      { id: 's1', invoiceNumber: 'INV-1' },
      { id: 's3', invoiceNumber: 'INV-3' },
    ]);

    const reported = await salesAnomalyService.notifyNewCritical(new Set(['old-1']));

    expect(reported).toBe(2);
    expect(notificationService.notifyRoles).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({
        type: 'ALERT',
        title: '2 new critical sales anomalies flagged',
        message: expect.stringContaining('INV-1, INV-3'),
      })
    );
  });

  it('frames anomalies as potential, never as confirmed fraud', async () => {
    prisma.salesAnomaly.findMany.mockResolvedValue([{ id: 'n', saleId: 's1', anomalyScore: 99 }]);
    prisma.sale.findMany.mockResolvedValue([]);

    await salesAnomalyService.notifyNewCritical(new Set());

    const payload = notificationService.notifyRoles.mock.calls[0][1];
    expect(payload.message).toContain('not confirmed');
    expect(payload.message.toLowerCase()).not.toContain('fraud');
    expect(payload.title).toBe('1 new critical sales anomaly flagged');
  });

  it('sends nothing when no critical anomaly is new', async () => {
    prisma.salesAnomaly.findMany.mockResolvedValue([{ id: 'old-1', saleId: 's1', anomalyScore: 90 }]);

    await expect(salesAnomalyService.notifyNewCritical(new Set(['old-1']))).resolves.toBe(0);
    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });

  it('does nothing without a snapshot (otherwise every existing row would look new)', async () => {
    await expect(salesAnomalyService.notifyNewCritical(null)).resolves.toBe(0);
    expect(prisma.salesAnomaly.findMany).not.toHaveBeenCalled();
    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });
});

describe('video processing notifications', () => {
  const video = (status, extra = {}) => ({ title: 'Entrance cam', status, originalFileName: 'cam.mp4', ...extra });

  it('notifies ADMIN + MANAGER when a video first becomes PROCESSED', async () => {
    await videoService.notifyVideoTerminalState(video('PROCESSING'), video('PROCESSED'));

    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({ type: 'SUCCESS', title: expect.stringContaining('Entrance cam') })
    );
  });

  it('raises an ALERT, including the reason, when processing fails', async () => {
    await videoService.notifyVideoTerminalState(video('PROCESSING'), video('FAILED', { processingError: 'corrupt file' }));

    expect(notificationService.notifyRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      expect.objectContaining({ type: 'ALERT', message: expect.stringContaining('corrupt file') })
    );
  });

  it('stays silent on repeated polls of an already-finished video', async () => {
    await videoService.notifyVideoTerminalState(video('PROCESSED'), video('PROCESSED'));

    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });

  it('stays silent for non-terminal transitions', async () => {
    await videoService.notifyVideoTerminalState(video('PENDING'), video('PROCESSING'));

    expect(notificationService.notifyRoles).not.toHaveBeenCalled();
  });
});
