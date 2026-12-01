/**
 * RETAILQ - Videos Service Fallback & Visitor Analytics Normalization Tests
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/modules/videos/cv.client', () => ({
  getJobResult: jest.fn(),
  getPreviewFrame: jest.fn(),
}));
jest.mock('../src/modules/videos/videos.repository', () => ({
  findById: jest.fn(),
}));
jest.mock('../src/config/db', () => ({
  prisma: {
    video: {},
    cameraSource: {},
    notification: {},
    visitorAnalytics: { findMany: jest.fn() },
    heatmapAnalytics: { findMany: jest.fn() },
    queueAnalytics: { findMany: jest.fn() },
    trackingAnalytics: { findMany: jest.fn() },
  },
}));

const { prisma } = require('../src/config/db');
const cvClient = require('../src/modules/videos/cv.client');
const videosRepository = require('../src/modules/videos/videos.repository');
const videosService = require('../src/modules/videos/videos.service');
const visitorAnalyticsService = require('../src/modules/visitor-analytics/visitor-analytics.service');
const ApiError = require('../src/common/ApiError');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('VideosService CV 404 resilience', () => {
  it('falls back to MySQL analytics when cv-service job JSON returns 404', async () => {
    videosRepository.findById.mockResolvedValue({
      id: 'vid-1',
      title: 'retail_store_cctv_demo',
      cvJobId: 'job-missing',
      status: 'PROCESSED',
      processingStage: 'completed',
      heatmapGrid: [[1, 2]],
      mostActiveZone: 'Checkout',
    });
    cvClient.getJobResult.mockRejectedValue(new ApiError(404, "Processing job 'job-missing' was not found"));
    prisma.visitorAnalytics.findMany.mockResolvedValue([
      { totalVisitors: 9, newVisitors: 9, returningVisitors: 0, avgDwellTimeSeconds: 22 },
    ]);
    prisma.heatmapAnalytics.findMany.mockResolvedValue([
      { zoneName: 'Checkout', intensityScore: 84.5, avgDwellSeconds: 18 },
    ]);
    prisma.queueAnalytics.findMany.mockResolvedValue([
      { queueName: 'Checkout Queue', avgWaitTimeSeconds: 30, maxQueueLength: 3 },
    ]);
    prisma.trackingAnalytics.findMany.mockResolvedValue([
      { trackId: '1', objectType: 'PERSON', zonesVisited: 'Entrance, Checkout', dwellSeconds: 12, path: [{ x: 0.2, y: 0.5 }] },
    ]);

    const res = await videosService.getProcessingResult('vid-1');

    expect(res.fromDatabaseCache).toBe(true);
    expect(res.job.analytics.totalVisitors).toBe(9);
    expect(res.job.analytics.heatmapGrid).toEqual([[1, 2]]);
    expect(res.job.analytics.zones).toHaveLength(1);
    expect(res.job.analytics.tracks[0].zonesVisited).toEqual(['Entrance', 'Checkout']);
  });

  it('returns null instead of throwing 404 when preview-frame is missing on cv-service', async () => {
    videosRepository.findById.mockResolvedValue({ id: 'vid-1', cvJobId: 'job-missing' });
    cvClient.getPreviewFrame.mockRejectedValue(new ApiError(404, 'CV service returned an error'));

    const buf = await videosService.getPreviewFrame('vid-1');

    expect(buf).toBeNull();
  });
});

describe('VisitorAnalyticsService consistency', () => {
  it('ensures totalVisitors >= newVisitors + returningVisitors in mapped records', () => {
    const out = visitorAnalyticsService.mapOut({
      id: 'va-1',
      totalVisitors: 86,
      newVisitors: 39,
      returningVisitors: 101,
    });
    expect(out.totalVisitors).toBe(140);
  });
});
