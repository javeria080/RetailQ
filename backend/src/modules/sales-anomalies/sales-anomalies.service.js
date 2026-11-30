/**
 * RETAILQ - Sales Anomaly Service
 * `saleId` / `reviewedById` are plain FKs (see prisma/schema.prisma
 * "AI INSIGHTS MODULE" note), so this batch-fetches sale + reviewer
 * details the same way customer-segments.service.js does for
 * customers.
 *
 * IMPORTANT (framing): a row here means "this sale looks statistically
 * unusual" - it is a POTENTIAL ANOMALY worth a human look, never a
 * confirmed instance of fraud. Keep that distinction in any message
 * text added to this file.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./sales-anomalies.repository');
const { prisma } = require('../../config/db');
const ApiError = require('../../common/ApiError');
const logger = require('../../config/logger');
const { ROLES } = require('../../config/constants');
const notificationService = require('../notifications/notifications.service');

const baseService = new BaseService(repository, {
  entityName: 'Sales Anomaly',
  filterableFields: ['severity', 'isReviewed'],
  sortableFields: ['anomalyScore', 'detectedAt', 'createdAt'],
  defaultSort: { anomalyScore: 'desc' },
  booleanFields: ['isReviewed'],
});

async function attachSaleAndReviewer(rows) {
  const saleIds = [...new Set(rows.map((r) => r.saleId))];
  const reviewerIds = [...new Set(rows.map((r) => r.reviewedById).filter(Boolean))];

  const [sales, reviewers] = await Promise.all([
    prisma.sale.findMany({
      where: { id: { in: saleIds } },
      select: { id: true, invoiceNumber: true, grandTotal: true, saleDate: true, status: true, paymentMethod: true, customerId: true },
    }),
    reviewerIds.length
      ? prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, fullName: true, email: true } })
      : Promise.resolve([]),
  ]);

  const salesById = new Map(sales.map((s) => [s.id, s]));
  const reviewersById = new Map(reviewers.map((u) => [u.id, u]));

  return rows.map((r) => ({
    ...r,
    sale: salesById.get(r.saleId) || null,
    reviewedBy: r.reviewedById ? reviewersById.get(r.reviewedById) || null : null,
  }));
}

class SalesAnomalyService {
  async list(query) {
    const { data, meta } = await baseService.list(query);
    return { data: await attachSaleAndReviewer(data), meta };
  }

  async getById(id) {
    const record = await baseService.getById(id);
    const [withDetails] = await attachSaleAndReviewer([record]);
    return withDetails;
  }

  /**
   * IDs of the CRITICAL, still-unreviewed anomalies right now. Taken
   * BEFORE a detection run so notifyNewCritical() can tell which ones the
   * run newly raised (comparing IDs - not timestamps - avoids any clock
   * skew between this server and the ai-service/database).
   * @returns {Promise<Set<string>|null>} null if the snapshot could not be taken
   */
  async snapshotCriticalIds() {
    try {
      const rows = await prisma.salesAnomaly.findMany({
        where: { severity: 'CRITICAL', isReviewed: false },
        select: { id: true },
      });
      return new Set(rows.map((r) => r.id));
    } catch (err) {
      logger.error(`[sales-anomalies] Could not snapshot critical anomalies: ${err.message}`);
      return null;
    }
  }

  /**
   * After a detection run: notifies ADMIN + MANAGER users (ONE summary
   * notification, not one per row) about CRITICAL anomalies that were not
   * in `previousCriticalIds`. Failure-safe; skipped when no snapshot exists
   * (otherwise every existing CRITICAL row would look "new").
   *
   * Framing: these are potentially unusual sales for a human to review,
   * never a claim of confirmed fraud.
   * @returns {Promise<number>} how many new critical anomalies were reported
   */
  async notifyNewCritical(previousCriticalIds) {
    if (!previousCriticalIds) return 0;

    try {
      const current = await prisma.salesAnomaly.findMany({
        where: { severity: 'CRITICAL', isReviewed: false },
        select: { id: true, saleId: true, anomalyScore: true },
        orderBy: { anomalyScore: 'desc' },
      });
      const fresh = current.filter((a) => !previousCriticalIds.has(a.id));
      if (!fresh.length) return 0;

      const sales = await prisma.sale.findMany({
        where: { id: { in: fresh.slice(0, 5).map((a) => a.saleId) } },
        select: { id: true, invoiceNumber: true },
      });
      const invoiceBySaleId = new Map(sales.map((s) => [s.id, s.invoiceNumber]));
      const examples = fresh
        .slice(0, 5)
        .map((a) => invoiceBySaleId.get(a.saleId))
        .filter(Boolean)
        .join(', ');

      const n = fresh.length;
      await notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
        title: `${n} new critical sales anomal${n === 1 ? 'y' : 'ies'} flagged`,
        message:
          `The latest anomaly scan flagged ${n} sale${n === 1 ? '' : 's'} as critically unusual compared with normal sales patterns` +
          `${examples ? ` (e.g. ${examples})` : ''}. ` +
          'These are potential anomalies worth a human look, not confirmed problems - review them in AI Insights.',
        type: 'ALERT',
      });
      return n;
    } catch (err) {
      logger.error(`[sales-anomalies] Failed to raise critical-anomaly notification: ${err.message}`);
      return 0;
    }
  }

  /** PATCH /sales-anomalies/:id/review - analyst marks an anomaly as reviewed. */
  async review(id, reviewerId) {
    const existing = await repository.findById(id);
    if (!existing) throw ApiError.notFound('Sales anomaly not found');

    const updated = await prisma.salesAnomaly.update({
      where: { id },
      data: { isReviewed: true, reviewedById: reviewerId, reviewedAt: new Date() },
    });
    const [withDetails] = await attachSaleAndReviewer([updated]);
    return withDetails;
  }
}

module.exports = new SalesAnomalyService();
