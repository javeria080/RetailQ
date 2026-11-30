/**
 * RETAILQ - AI Insights Service
 * Orchestration layer for the 6 AI/ML features. `triggerTraining()`
 * calls the ai-service to (re)train + write predictions; `getSummary()`
 * reads everything back out via Prisma for the dashboard widget. This
 * mirrors dashboard.service.js's pattern of querying `prisma` directly
 * for read-only cross-table aggregation.
 */
const { prisma } = require('../../config/db');
const ApiError = require('../../common/ApiError');
const logger = require('../../config/logger');
const aiClient = require('./ai.client');
const salesAnomalyService = require('../sales-anomalies/sales-anomalies.service');
const inventoryAlerts = require('../inventory/inventory.alerts');
const { registry: jobRegistry } = require('./ai-insights.jobs');

const TRAINABLE_MODELS = {
  'sales-forecast': (opts) => aiClient.trainSalesForecast(opts.productId).then(() => aiClient.predictSalesForecast(opts.productId, opts.horizonDays)),
  inventory: async (opts) => {
    const beforeTitles = await inventoryAlerts.snapshotForecastAlertTitles();
    const result = await aiClient.predictInventory(opts.horizonDays);
    await inventoryAlerts.notifyNewForecastStockouts(beforeTitles);
    return result;
  },
  segmentation: () => aiClient.trainSegmentation(),
  recommendations: (opts) => aiClient.trainRecommendations(opts.topN),
  // After a scan, tell ADMIN/MANAGER users about any NEW critical anomalies.
  anomalies: async () => {
    const criticalBefore = await salesAnomalyService.snapshotCriticalIds();
    const result = await aiClient.detectAnomalies();
    await salesAnomalyService.notifyNewCritical(criticalBefore);
    return result;
  },
  insights: () => aiClient.generateInsights(),
};

class AiInsightsService {
  async trigger(model, opts = {}) {
    const job = TRAINABLE_MODELS[model];
    if (!job) {
      throw ApiError.badRequest(
        `Unknown AI model "${model}". Valid values: ${Object.keys(TRAINABLE_MODELS).join(', ')}`
      );
    }
    return job(opts);
  }

  /**
   * Starts "Retrain All" as a background job and returns IMMEDIATELY with
   * the job (id, progress) - poll getJob(id) for progress/results. If a
   * Retrain All is already running, that job is returned instead of
   * starting a second, overlapping run.
   */
  startTrainAll(opts = {}) {
    const running = jobRegistry.findRunning();
    if (running) return { job: running, alreadyRunning: true };

    const job = jobRegistry.create(Object.keys(TRAINABLE_MODELS));

    // Not awaited on purpose (same pattern as the Import Center).
    this.runTrainAll(job, opts).catch((err) => {
      logger.error(`[ai-insights] Unhandled error in train-all job ${job.id}: ${err.message}`);
    });

    return { job, alreadyRunning: false };
  }

  async runTrainAll(job, opts = {}) {
    try {
      for (const model of job.models) {
        jobRegistry.markStarted(job, model);
        try {
          // eslint-disable-next-line no-await-in-loop
          jobRegistry.recordResult(job, model, { success: true, data: await this.trigger(model, opts) });
        } catch (err) {
          jobRegistry.recordResult(job, model, { success: false, message: err.message });
        }
      }
    } finally {
      jobRegistry.finish(job);
    }
  }

  getJob(id) {
    const job = jobRegistry.get(id);
    if (!job) throw ApiError.notFound('Training job not found (it may have expired)');
    return job;
  }

  /** Runs every model sequentially and resolves with all results (blocking; used by tests/scripts). */
  async triggerAll(opts = {}) {
    const results = {};
    for (const model of Object.keys(TRAINABLE_MODELS)) {
      try {
        results[model] = { success: true, data: await this.trigger(model, opts) };
      } catch (err) {
        results[model] = { success: false, message: err.message };
      }
    }
    return results;
  }

  async getSummary() {
    const [
      salesForecast,
      inventoryForecastCount,
      inventoryAlerts,
      inventoryOverstockCount,
      overstockInsights,
      segmentCounts,
      recommendationCoverage,
      anomalyCounts,
      unreviewedCriticalAnomalies,
      latestInsights,
      models,
    ] = await Promise.all([
      prisma.forecast.findMany({
        where: { type: 'SALES_FORECAST', productId: null },
        orderBy: { periodStart: 'asc' },
        take: 60,
        select: { periodStart: true, predictedValue: true, lowerBound: true, upperBound: true, confidenceScore: true },
      }),
      prisma.forecast.count({ where: { type: 'INVENTORY_FORECAST' } }),
      prisma.businessInsight.count({ where: { type: 'INVENTORY_ALERT' } }),
      prisma.businessInsight.count({ where: { type: 'INVENTORY_OVERSTOCK' } }),
      prisma.businessInsight.findMany({
        where: { type: 'INVENTORY_OVERSTOCK' },
        orderBy: { metricValue: 'desc' },
        take: 8,
      }),
      prisma.customerSegment.groupBy({ by: ['segment'], _count: { _all: true } }),
      prisma.productRecommendation.findMany({ select: { productId: true }, distinct: ['productId'] }),
      prisma.salesAnomaly.groupBy({ by: ['severity'], _count: { _all: true } }),
      prisma.salesAnomaly.count({ where: { isReviewed: false, severity: { in: ['HIGH', 'CRITICAL'] } } }),
      prisma.businessInsight.findMany({
        where: { type: { in: ['SALES_TREND', 'REVENUE_ANALYSIS', 'PRODUCT_PERFORMANCE', 'CUSTOMER_BEHAVIOR'] } },
        orderBy: { generatedAt: 'desc' },
        take: 8,
      }),
      prisma.mLModel.findMany({ orderBy: { updatedAt: 'desc' }, take: 12 }),
    ]);

    return {
      salesForecast,
      inventory: {
        productsForecasted: inventoryForecastCount,
        productsNeedingReorder: inventoryAlerts,
        productsOverstocked: inventoryOverstockCount,
        overstockInsights,
      },
      customerSegmentation: {
        segmentCounts: segmentCounts.map((s) => ({ segment: s.segment, count: s._count._all })),
      },
      productRecommendations: {
        productsCovered: recommendationCoverage.length,
      },
      anomalyDetection: {
        // Framing: these are POTENTIAL anomalies flagged for review,
        // never a claim of confirmed fraud.
        severityCounts: anomalyCounts.map((a) => ({ severity: a.severity, count: a._count._all })),
        unreviewedHighPriority: unreviewedCriticalAnomalies,
      },
      businessInsights: latestInsights,
      models,
    };
  }
}

module.exports = new AiInsightsService();
