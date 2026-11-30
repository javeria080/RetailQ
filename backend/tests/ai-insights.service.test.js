/**
 * RETAILQ - AI Insights Service Tests
 * "Retrain All" must return a job immediately (not block for minutes),
 * report progress, run models in sequence, and never double-start.
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/db', () => ({ prisma: {} }));
jest.mock('../src/modules/ai-insights/ai.client', () => ({
  trainSalesForecast: jest.fn(),
  predictSalesForecast: jest.fn(),
  predictInventory: jest.fn(),
  trainSegmentation: jest.fn(),
  trainRecommendations: jest.fn(),
  detectAnomalies: jest.fn(),
  generateInsights: jest.fn(),
}));
jest.mock('../src/modules/sales-anomalies/sales-anomalies.service', () => ({
  snapshotCriticalIds: jest.fn(),
  notifyNewCritical: jest.fn(),
}));
jest.mock('../src/modules/inventory/inventory.alerts', () => ({
  snapshotForecastAlertTitles: jest.fn(),
  notifyNewForecastStockouts: jest.fn(),
}));

const aiClient = require('../src/modules/ai-insights/ai.client');
const salesAnomalyService = require('../src/modules/sales-anomalies/sales-anomalies.service');
const inventoryAlerts = require('../src/modules/inventory/inventory.alerts');
const { registry } = require('../src/modules/ai-insights/ai-insights.jobs');
const aiInsightsService = require('../src/modules/ai-insights/ai-insights.service');

const MODEL_KEYS = ['sales-forecast', 'inventory', 'segmentation', 'recommendations', 'anomalies', 'insights'];

/** Waits (without fake timers) until a job leaves RUNNING. */
async function waitForJob(job) {
  for (let i = 0; i < 200 && job.status === 'RUNNING'; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setImmediate(resolve));
  }
  return job;
}

function stubAllClientCallsToSucceed() {
  aiClient.trainSalesForecast.mockResolvedValue({});
  aiClient.predictSalesForecast.mockResolvedValue({});
  aiClient.predictInventory.mockResolvedValue({});
  aiClient.trainSegmentation.mockResolvedValue({});
  aiClient.trainRecommendations.mockResolvedValue({});
  aiClient.detectAnomalies.mockResolvedValue({});
  aiClient.generateInsights.mockResolvedValue({});
}

// Jobs run in the background; let any a test left running finish so they
// can't bleed mock calls into the next test.
afterEach(async () => {
  for (const job of [...registry.jobs.values()]) {
    // eslint-disable-next-line no-await-in-loop
    await waitForJob(job);
  }
});

beforeEach(() => {
  jest.resetAllMocks();
  registry.jobs.clear();
  stubAllClientCallsToSucceed();
  salesAnomalyService.snapshotCriticalIds.mockResolvedValue(new Set(['old']));
  salesAnomalyService.notifyNewCritical.mockResolvedValue(0);
  inventoryAlerts.snapshotForecastAlertTitles.mockResolvedValue(new Set(['Reorder recommended: Old']));
  inventoryAlerts.notifyNewForecastStockouts.mockResolvedValue(0);
});

describe('startTrainAll', () => {
  it('returns a RUNNING job immediately, before any model has finished', () => {
    const { job, alreadyRunning } = aiInsightsService.startTrainAll();

    expect(alreadyRunning).toBe(false);
    expect(job.status).toBe('RUNNING');
    expect(job.total).toBe(6);
    expect(job.models).toEqual(MODEL_KEYS);
  });

  it('runs every model and finishes COMPLETED', async () => {
    const { job } = aiInsightsService.startTrainAll();
    await waitForJob(job);

    expect(job.status).toBe('COMPLETED');
    expect(job.completed).toBe(6);
    expect(Object.keys(job.results)).toEqual(MODEL_KEYS);
    expect(job.finishedAt).toBeTruthy();
  });

  it('keeps going and ends PARTIAL when one model fails', async () => {
    aiClient.trainSegmentation.mockRejectedValue(new Error('not enough customers'));

    const { job } = aiInsightsService.startTrainAll();
    await waitForJob(job);

    expect(job.status).toBe('PARTIAL');
    expect(job.completed).toBe(6);
    expect(job.results.segmentation).toEqual({ success: false, message: 'not enough customers' });
    expect(job.results.insights.success).toBe(true);
  });

  it('does not start a second job while one is running', () => {
    const first = aiInsightsService.startTrainAll();
    const second = aiInsightsService.startTrainAll();

    expect(second.alreadyRunning).toBe(true);
    expect(second.job.id).toBe(first.job.id);
  });

  it('notifies about NEW critical anomalies after the anomaly scan', async () => {
    const { job } = aiInsightsService.startTrainAll();
    await waitForJob(job);

    expect(salesAnomalyService.snapshotCriticalIds).toHaveBeenCalledTimes(1);
    expect(salesAnomalyService.notifyNewCritical).toHaveBeenCalledWith(new Set(['old']));
    expect(inventoryAlerts.snapshotForecastAlertTitles).toHaveBeenCalledTimes(1);
    expect(inventoryAlerts.notifyNewForecastStockouts).toHaveBeenCalledWith(new Set(['Reorder recommended: Old']));
  });
});

describe('getJob', () => {
  it('returns the job by id', () => {
    const { job } = aiInsightsService.startTrainAll();

    expect(aiInsightsService.getJob(job.id)).toBe(job);
  });

  it('throws 404 for an unknown or expired job', () => {
    expect(() => aiInsightsService.getJob('missing')).toThrow('Training job not found');
  });
});
