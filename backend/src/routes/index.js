/**
 * RETAILQ - Central API Router
 * All module routers are mounted here. Future modules (Inventory,
 * Sales, CV, AI Insights, Reports...) MUST register here without
 * altering existing mount paths.
 */
const express = require('express');
const authRoutes = require('../modules/auth/auth.routes');
const userRoutes = require('../modules/users/user.routes');
const auditLogRoutes = require('../modules/audit-logs/audit-logs.routes');

// ---- Core Retail Management Module Routes ----
const categoryRoutes = require('../modules/categories/categories.routes');
const supplierRoutes = require('../modules/suppliers/suppliers.routes');
const productRoutes = require('../modules/products/products.routes');
const inventoryRoutes = require('../modules/inventory/inventory.routes');
const customerRoutes = require('../modules/customers/customers.routes');
const saleRoutes = require('../modules/sales/sales.routes');
const saleItemRoutes = require('../modules/sale-items/sale-items.routes');
const businessInsightRoutes = require('../modules/business-insights/business-insights.routes');
const forecastRoutes = require('../modules/forecasts/forecasts.routes');
const notificationRoutes = require('../modules/notifications/notifications.routes');
const reportRoutes = require('../modules/reports/reports.routes');
const videoRoutes = require('../modules/videos/videos.routes');
const visitorAnalyticsRoutes = require('../modules/visitor-analytics/visitor-analytics.routes');
const heatmapAnalyticsRoutes = require('../modules/heatmap-analytics/heatmap-analytics.routes');
const queueAnalyticsRoutes = require('../modules/queue-analytics/queue-analytics.routes');
const trackingAnalyticsRoutes = require('../modules/tracking-analytics/tracking-analytics.routes');

// ---- Sales Import Center Module Routes ----
const importRoutes = require('../modules/imports/imports.routes');
const dashboardRoutes = require('../modules/dashboard/dashboard.routes');

// ---- AI Insights Module Routes ----
const aiInsightsRoutes = require('../modules/ai-insights/ai-insights.routes');
const aiAssistantRoutes = require('../modules/ai-assistant/ai-assistant.routes');
const customerSegmentRoutes = require('../modules/customer-segments/customer-segments.routes');
const productRecommendationRoutes = require('../modules/product-recommendations/product-recommendations.routes');
const salesAnomalyRoutes = require('../modules/sales-anomalies/sales-anomalies.routes');
const mlModelRoutes = require('../modules/ml-models/ml-models.routes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    statusCode: 200,
    message: 'RETAILQ API is healthy',
    timestamp: new Date().toISOString(),
  });
});

// ---- Module Routes ----
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/audit-logs', auditLogRoutes);

// ---- Core Retail Management Module ----
router.use('/categories', categoryRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/products', productRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/customers', customerRoutes);
router.use('/sales', saleRoutes);
router.use('/sale-items', saleItemRoutes);
router.use('/business-insights', businessInsightRoutes);
router.use('/forecasts', forecastRoutes);
router.use('/notifications', notificationRoutes);
router.use('/reports', reportRoutes);
router.use('/videos', videoRoutes);
router.use('/visitor-analytics', visitorAnalyticsRoutes);
router.use('/heatmap-analytics', heatmapAnalyticsRoutes);
router.use('/queue-analytics', queueAnalyticsRoutes);
router.use('/tracking-analytics', trackingAnalyticsRoutes);

// ---- Sales Import Center Module ----
router.use('/imports', importRoutes);
router.use('/dashboard', dashboardRoutes);

// ---- AI Insights Module ----
router.use('/ai-insights', aiInsightsRoutes);
router.use('/ai-assistant', aiAssistantRoutes);
router.use('/customer-segments', customerSegmentRoutes);
router.use('/product-recommendations', productRecommendationRoutes);
router.use('/sales-anomalies', salesAnomalyRoutes);
router.use('/ml-models', mlModelRoutes);

// Future modules mount here, e.g.:
// router.use('/cv', cvRoutes);

module.exports = router;
