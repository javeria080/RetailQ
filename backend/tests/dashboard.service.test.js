jest.mock('../src/config/db', () => ({ prisma: {} }));
jest.mock('../src/config/env', () => ({ STORE_TIMEZONE: 'Asia/Karachi' }));

const { aggregatePeakHours, getLocalHour } = require('../src/modules/dashboard/dashboard.service');

describe('Dashboard peak hours aggregation', () => {
  it('maps UTC timestamps cleanly to store-local hours across 0..23', () => {
    // 12:30Z in Asia/Karachi (+05:00) is 17:30 -> hour 17
    expect(getLocalHour('2026-11-28T12:30:00.000Z', 'Asia/Karachi')).toBe(17);

    const { peakHours, peakSummary } = aggregatePeakHours({
      salesRows: [
        { bucket: '2026-11-28T12:00:00.000Z', revenue: 1500, orders: 4 },
        { bucket: '2026-11-28T05:00:00.000Z', revenue: 400, orders: 1 },
      ],
      trackingRows: [
        { videoId: 'v1', enteredAt: new Date('2026-11-28T12:15:00.000Z') },
        { videoId: 'v1', enteredAt: new Date('2026-11-28T12:20:00.000Z') },
      ],
      visitorRows: [
        { videoId: 'v1', date: new Date('2026-11-28T12:00:00.000Z'), totalVisitors: 99 },
        { videoId: 'v2', date: new Date('2026-11-28T13:00:00.000Z'), totalVisitors: 5 },
      ],
      timeZone: 'Asia/Karachi',
    });

    expect(peakHours).toHaveLength(24);
    expect(peakHours[17].salesRevenue).toBe(1500);
    expect(peakHours[17].footfall).toBe(2); // v1 used trackingRows, skipped fallback duplicate
    expect(peakHours[18].footfall).toBe(5); // v2 had no trackingRows -> used visitor fallback
    expect(peakSummary.peakSalesHour.hour).toBe(17);
    expect(peakSummary.peakFootfallHour.hour).toBe(18);
  });
});
