/**
 * RETAILQ - Dashboard Service
 * Read-only server-side aggregation across Core Retail, Imports, AI Insights,
 * and Computer Vision tables. Supports custom startDate/endDate or rolling
 * day presets without client-side 500-sale pagination caps.
 */
const { prisma } = require('../../config/db');
const env = require('../../config/env');

function getLocalHour(ts, timeZone = env.STORE_TIMEZONE || 'UTC') {
  const dt = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(dt.getTime())) return 0;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(dt);
    const hr = Number(parts.find((p) => p.type === 'hour')?.value);
    if (Number.isInteger(hr) && hr >= 0 && hr <= 23) return hr;
  } catch (_err) {
    // Fallback cleanly if STORE_TIMEZONE is unset or unrecognized
  }
  return dt.getUTCHours();
}

function aggregatePeakHours({ salesRows = [], trackingRows = [], visitorRows = [], timeZone = env.STORE_TIMEZONE || 'UTC' } = {}) {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    salesRevenue: 0,
    salesOrders: 0,
    footfall: 0,
  }));

  for (const r of salesRows) {
    const h = getLocalHour(r.bucket || r.saleDate, timeZone);
    buckets[h].salesRevenue = Math.round((buckets[h].salesRevenue + Number(r.revenue || r.grandTotal || 0)) * 100) / 100;
    buckets[h].salesOrders += Number(r.orders || 1);
  }

  const videoIdsWithTracks = new Set();
  for (const t of trackingRows) {
    if (t.videoId) videoIdsWithTracks.add(t.videoId);
    const h = getLocalHour(t.enteredAt, timeZone);
    buckets[h].footfall += 1;
  }

  for (const v of visitorRows) {
    if (v.videoId && videoIdsWithTracks.has(v.videoId)) continue;
    const h = getLocalHour(v.date, timeZone);
    buckets[h].footfall += Number(v.totalVisitors || 0);
  }

  const peakSales = buckets.reduce((best, cur) => (cur.salesRevenue > best.salesRevenue ? cur : best), buckets[0]);
  const peakFootfall = buckets.reduce((best, cur) => (cur.footfall > best.footfall ? cur : best), buckets[0]);

  return {
    peakHours: buckets,
    peakSummary: {
      peakSalesHour: peakSales.salesRevenue > 0 ? peakSales : null,
      peakFootfallHour: peakFootfall.footfall > 0 ? peakFootfall : null,
      storeTimeZone: timeZone,
    },
  };
}

function resolveDateRange({ startDate, endDate, days } = {}) {
  let start = startDate ? new Date(startDate) : null;
  let end = endDate ? new Date(endDate) : null;
  if (start && Number.isNaN(start.getTime())) start = null;
  if (end && Number.isNaN(end.getTime())) end = null;

  if (!start || !end) {
    const windowDays = Math.min(Math.max(Number(days) || 14, 1), 365);
    end = end || new Date();
    start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (windowDays - 1));
  }

  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(23, 59, 59, 999);
  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }
  return { start, end };
}

class DashboardService {
  async getInventoryStats() {
    const [trackedProducts, outOfStockCount, lowStockRows] = await Promise.all([
      prisma.inventory.count(),
      prisma.inventory.count({ where: { quantity: 0 } }),
      prisma.$queryRaw`
        SELECT COUNT(*) AS low_cnt
        FROM inventory
        WHERE quantity <= reorder_level
      `,
    ]);
    const lowStockCount = Number(lowStockRows?.[0]?.low_cnt || 0);
    return { trackedProducts, lowStockCount, outOfStockCount };
  }

  async getStats(user = null, rangeOpts = {}) {
    const { start, end } = resolveDateRange(rangeOpts);

    if (user?.role === 'CASHIER') {
      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);

      const [totalProducts, inventoryStats, myCompletedSales, mySalesAgg, myTodaySales, myTodayAgg, myRecentSales] =
        await Promise.all([
          prisma.product.count({ where: { isActive: true } }),
          this.getInventoryStats(),
          prisma.sale.count({ where: { userId: user.id, status: 'COMPLETED' } }),
          prisma.sale.aggregate({ where: { userId: user.id, status: 'COMPLETED' }, _sum: { grandTotal: true } }),
          prisma.sale.count({ where: { userId: user.id, status: 'COMPLETED', saleDate: { gte: startOfToday } } }),
          prisma.sale.aggregate({
            where: { userId: user.id, status: 'COMPLETED', saleDate: { gte: startOfToday } },
            _sum: { grandTotal: true },
          }),
          prisma.sale.findMany({
            where: { userId: user.id },
            take: 8,
            orderBy: { saleDate: 'desc' },
            include: { customer: true },
          }),
        ]);

      return {
        role: 'CASHIER',
        totals: {
          products: totalProducts,
          myCompletedSales,
          myRevenue: Number(mySalesAgg._sum.grandTotal || 0),
          myTodaySales,
          myTodayRevenue: Number(myTodayAgg._sum.grandTotal || 0),
        },
        inventory: inventoryStats,
        myRecentSales: myRecentSales.map((s) => ({
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          customerName: s.customer?.fullName || 'Walk-in',
          grandTotal: Number(s.grandTotal),
          saleDate: s.saleDate,
          status: s.status,
          paymentMethod: s.paymentMethod,
        })),
      };
    }

    const periodFilter = { status: 'COMPLETED', saleDate: { gte: start, lte: end } };

    const [
      totalProducts,
      totalCategories,
      totalSuppliers,
      totalCustomers,
      totalSalesCount,
      salesAggregate,
      periodSalesCount,
      periodSalesAgg,
      inventoryStats,
      recentImports,
      recentSales,
      totalUsers,
      activeUsers,
      auditLogsCount,
      readyModelsCount,
      latestSalesForecasts,
      segmentedCustomers,
      unreviewedAnomalies,
      salesTrendRaw,
      salesHourlyRaw,
      topCategoriesRaw,
      topProductsRaw,
      stockByCategoryRaw,
      profitRaw,
      visitorAgg,
      queueAgg,
      videosAnalyzed,
      trackingFootfallRows,
      visitorFallbackRows,
      recentAuditLogs,
      mlModelsLeaderboard,
    ] = await Promise.all([
      prisma.product.count({ where: { isActive: true } }),
      prisma.category.count({ where: { isActive: true } }),
      prisma.supplier.count({ where: { isActive: true } }),
      prisma.customer.count({ where: { isActive: true } }),
      prisma.sale.count({ where: { status: 'COMPLETED' } }),
      prisma.sale.aggregate({ where: { status: 'COMPLETED' }, _sum: { grandTotal: true } }),
      prisma.sale.count({ where: periodFilter }),
      prisma.sale.aggregate({ where: periodFilter, _sum: { grandTotal: true } }),
      this.getInventoryStats(),
      prisma.importLog.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          status: true,
          fileName: true,
          importedRows: true,
          skippedRows: true,
          failedRows: true,
          createdAt: true,
        },
      }),
      prisma.sale.findMany({
        take: 5,
        orderBy: { saleDate: 'desc' },
        include: { customer: true },
      }),
      user?.role === 'ADMIN' ? prisma.user.count() : Promise.resolve(null),
      user?.role === 'ADMIN' ? prisma.user.count({ where: { status: 'ACTIVE' } }) : Promise.resolve(null),
      user?.role === 'ADMIN' ? prisma.auditLog.count() : Promise.resolve(null),
      user?.role === 'ADMIN' ? prisma.mLModel.count({ where: { status: 'READY' } }) : Promise.resolve(null),
      prisma.forecast.findMany({
        where: { type: 'SALES_FORECAST', productId: null },
        orderBy: { periodStart: 'asc' },
        take: 30,
        select: { periodStart: true, predictedValue: true, confidenceScore: true },
      }),
      prisma.customerSegment.count(),
      prisma.salesAnomaly.count({ where: { isReviewed: false, severity: { in: ['HIGH', 'CRITICAL'] } } }),
      prisma.$queryRaw`
        SELECT DATE_FORMAT(sale_date, '%Y-%m-%d') AS day,
               ROUND(SUM(grand_total), 2) AS revenue,
               COUNT(*) AS orders
        FROM sales
        WHERE status = 'COMPLETED' AND sale_date >= ${start} AND sale_date <= ${end}
        GROUP BY DATE_FORMAT(sale_date, '%Y-%m-%d')
        ORDER BY day ASC
      `,
      prisma.$queryRaw`
        SELECT DATE_FORMAT(sale_date, '%Y-%m-%dT%H:00:00.000Z') AS bucket,
               ROUND(SUM(grand_total), 2) AS revenue,
               COUNT(*) AS orders
        FROM sales
        WHERE status = 'COMPLETED' AND sale_date >= ${start} AND sale_date <= ${end}
        GROUP BY DATE_FORMAT(sale_date, '%Y-%m-%dT%H:00:00.000Z')
      `,
      prisma.$queryRaw`
        SELECT COALESCE(c.name, 'Uncategorized') AS name,
               ROUND(SUM(si.subtotal), 2) AS value
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE s.status = 'COMPLETED' AND s.sale_date >= ${start} AND s.sale_date <= ${end}
        GROUP BY COALESCE(c.name, 'Uncategorized')
        ORDER BY value DESC
        LIMIT 6
      `,
      prisma.$queryRaw`
        SELECT p.name AS name,
               ROUND(SUM(si.subtotal), 2) AS revenue,
               SUM(si.quantity) AS units
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        WHERE s.status = 'COMPLETED' AND s.sale_date >= ${start} AND s.sale_date <= ${end}
        GROUP BY p.id, p.name
        ORDER BY revenue DESC
        LIMIT 8
      `,
      prisma.$queryRaw`
        SELECT COALESCE(c.name, 'Uncategorized') AS category,
               SUM(i.quantity) AS units
        FROM inventory i
        JOIN products p ON p.id = i.product_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.is_active = true
        GROUP BY COALESCE(c.name, 'Uncategorized')
        ORDER BY units DESC
        LIMIT 8
      `,
      prisma.$queryRaw`
        SELECT ROUND(SUM(si.subtotal), 2) AS item_revenue,
               ROUND(SUM(si.quantity * p.cost_price), 2) AS item_cost
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        WHERE s.status = 'COMPLETED' AND s.sale_date >= ${start} AND s.sale_date <= ${end}
      `,
      prisma.visitorAnalytics.aggregate({
        _sum: { totalVisitors: true },
        _avg: { avgDwellTimeSeconds: true },
      }),
      prisma.queueAnalytics.aggregate({
        _max: { maxQueueLength: true },
        _avg: { avgWaitTimeSeconds: true },
      }),
      prisma.video.count({ where: { status: 'PROCESSED' } }),
      prisma.trackingAnalytics.findMany({
        take: 2500,
        orderBy: { enteredAt: 'desc' },
        select: { videoId: true, enteredAt: true },
      }),
      prisma.visitorAnalytics.findMany({
        take: 500,
        orderBy: { date: 'desc' },
        select: { videoId: true, date: true, totalVisitors: true },
      }),
      user?.role === 'ADMIN' || user?.role === 'MANAGER'
        ? prisma.auditLog.findMany({
            take: 10,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              action: true,
              entity: true,
              ipAddress: true,
              createdAt: true,
              user: { select: { fullName: true, role: true } },
            },
          })
        : Promise.resolve([]),
      user?.role === 'ADMIN'
        ? prisma.mLModel.findMany({
            take: 6,
            orderBy: { createdAt: 'desc' },
            select: { id: true, name: true, version: true, status: true, metrics: true, trainedAt: true },
          })
        : Promise.resolve([]),
    ]);

    const { peakHours, peakSummary } = aggregatePeakHours({
      salesRows: salesHourlyRaw,
      trackingRows: trackingFootfallRows,
      visitorRows: visitorFallbackRows,
      timeZone: env.STORE_TIMEZONE || 'UTC',
    });

    const forecastedRevenue30d = latestSalesForecasts.reduce((sum, f) => sum + Number(f.predictedValue || 0), 0);
    const periodRevenue = Number(periodSalesAgg._sum.grandTotal || 0);
    const itemRevenue = Number(profitRaw?.[0]?.item_revenue || 0);
    const itemCost = Number(profitRaw?.[0]?.item_cost || 0);
    const grossProfit = Math.round((itemRevenue - itemCost) * 100) / 100;
    const grossMarginPct = itemRevenue > 0 ? Math.round(((itemRevenue - itemCost) / itemRevenue) * 1000) / 10 : 0;

    return {
      role: user?.role || 'ADMIN',
      period: {
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        salesCount: periodSalesCount,
        revenue: periodRevenue,
      },
      totals: {
        products: totalProducts,
        categories: totalCategories,
        suppliers: totalSuppliers,
        customers: totalCustomers,
        completedSales: totalSalesCount,
        revenue: Number(salesAggregate._sum.grandTotal || 0),
        grossProfit,
        grossMarginPct,
        ...(user?.role === 'ADMIN' ? { users: totalUsers, activeUsers } : {}),
      },
      ...(user?.role === 'ADMIN'
        ? {
            system: {
              auditLogs: auditLogsCount,
              readyModels: readyModelsCount,
              recentAuditLogs,
              mlModelsLeaderboard,
            },
          }
        : {}),
      aiSummary: {
        forecastedRevenue30d: Math.round(forecastedRevenue30d * 100) / 100,
        segmentedCustomers,
        unreviewedAnomalies,
      },
      cvSummary: {
        videosAnalyzed,
        totalVisitors: Number(visitorAgg._sum.totalVisitors || 0),
        avgDwellTimeSeconds: Math.round(Number(visitorAgg._avg.avgDwellTimeSeconds || 0)),
        peakQueueLength: Number(queueAgg._max.maxQueueLength || 0),
        avgQueueWaitSeconds: Math.round(Number(queueAgg._avg.avgWaitTimeSeconds || 0)),
      },
      peakSummary,
      charts: {
        salesTrend: salesTrendRaw.map((r) => ({
          day: r.day,
          revenue: Number(r.revenue || 0),
          orders: Number(r.orders || 0),
        })),
        peakHours,
        topCategories: topCategoriesRaw.map((r) => ({
          name: r.name,
          value: Number(r.value || 0),
        })),
        topProducts: topProductsRaw.map((r) => ({
          name: r.name,
          revenue: Number(r.revenue || 0),
          units: Number(r.units || 0),
        })),
        stockByCategory: stockByCategoryRaw.map((r) => ({
          category: r.category,
          units: Number(r.units || 0),
        })),
      },
      inventory: inventoryStats,
      recentImports,
      recentActivity: recentAuditLogs,
      recentSales: recentSales.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        customerName: s.customer?.fullName || 'Walk-in',
        grandTotal: Number(s.grandTotal),
        saleDate: s.saleDate,
        status: s.status,
      })),
    };
  }
}

module.exports = Object.assign(new DashboardService(), { aggregatePeakHours, getLocalHour });
