/**
 * RETAILQ Frontend - Core Retail Management Constants
 * Enum option lists (mirroring backend/prisma/schema.prisma enums)
 * and small formatting helpers shared by every retail management page.
 * Kept separate from utils/constants.js (Auth & RBAC) to leave that
 * file untouched.
 */

export const SALE_STATUS_OPTIONS = [
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'VOIDED', label: 'Voided' },
  { value: 'PENDING', label: 'Pending' },
];

export const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD', label: 'Card' },
  { value: 'MOBILE_WALLET', label: 'Mobile Wallet' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
];

export const BUSINESS_INSIGHT_TYPE_OPTIONS = [
  { value: 'SALES_TREND', label: 'Sales Trend' },
  { value: 'INVENTORY_ALERT', label: 'Inventory Alert' },
  { value: 'INVENTORY_OVERSTOCK', label: 'Overstock Alert' },
  { value: 'CUSTOMER_BEHAVIOR', label: 'Customer Behavior' },
  { value: 'REVENUE_ANALYSIS', label: 'Revenue Analysis' },
  { value: 'PRODUCT_PERFORMANCE', label: 'Product Performance' },
];

export const FORECAST_TYPE_OPTIONS = [
  { value: 'DEMAND_FORECAST', label: 'Demand Forecast' },
  { value: 'SALES_FORECAST', label: 'Sales Forecast' },
  { value: 'REVENUE_FORECAST', label: 'Revenue Forecast' },
  { value: 'INVENTORY_FORECAST', label: 'Inventory Forecast' },
];

export const NOTIFICATION_TYPE_OPTIONS = [
  { value: 'INFO', label: 'Info' },
  { value: 'WARNING', label: 'Warning' },
  { value: 'ALERT', label: 'Alert' },
  { value: 'SUCCESS', label: 'Success' },
];

export const REPORT_TYPE_OPTIONS = [
  { value: 'SALES_REPORT', label: 'Sales Report' },
  { value: 'INVENTORY_REPORT', label: 'Inventory Report' },
  { value: 'FINANCIAL_REPORT', label: 'Financial Report' },
  { value: 'ANALYTICS_REPORT', label: 'Analytics Report' },
  { value: 'CUSTOM', label: 'Custom' },
];

export const VIDEO_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'PROCESSED', label: 'Processed' },
  { value: 'FAILED', label: 'Failed' },
];

export const TRACKING_OBJECT_TYPE_OPTIONS = [
  { value: 'PERSON', label: 'Person' },
  { value: 'CART', label: 'Cart' },
  { value: 'STAFF', label: 'Staff' },
  { value: 'UNKNOWN', label: 'Unknown' },
];

export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  return `PKR ${num.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatUtcDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeWithSeconds(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || seconds === '') return '—';
  const total = Math.max(0, Math.round(Number(seconds)));
  if (Number.isNaN(total)) return '—';
  if (total < 60) return `${total}s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

export function formatPaymentMethod(value) {
  if (!value) return '—';
  const match = PAYMENT_METHOD_OPTIONS.find((opt) => opt.value === value);
  if (match) return match.label;
  return String(value)
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatModelName(name) {
  if (!name) return '—';
  const map = {
    sales_forecast: 'Sales Forecast Model',
    sales_forecast_prophet: 'Sales Forecast (Prophet)',
    sales_forecast_xgboost: 'Sales Forecast (XGBoost)',
    inventory_prediction: 'Inventory Demand Model',
    customer_segmentation: 'Customer Segmentation (RFM + KMeans)',
    product_recommendation: 'Product Recommendation (CF)',
    product_recommendations: 'Product Recommendations (CF)',
    sales_anomaly_detection: 'Sales Anomaly Detection (Isolation Forest)',
    anomaly_detection: 'Sales Anomaly Detection',
    business_insights: 'Business Insights Analyzer',
  };
  if (map[name]) return map[name];
  return String(name)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function StatusChipColor(status) {
  const map = {
    COMPLETED: 'success',
    PROCESSED: 'success',
    SUCCESS: 'success',
    ACTIVE: 'success',
    PENDING: 'warning',
    PROCESSING: 'warning',
    WARNING: 'warning',
    REFUNDED: 'info',
    INFO: 'info',
    VOIDED: 'default',
    FAILED: 'error',
    ALERT: 'error',
    INACTIVE: 'default',
    ROLLED_BACK: 'default',
  };
  return map[status] || 'default';
}

// ---- Sales Import Center ----
export const IMPORT_TYPE_OPTIONS = [
  { value: 'PRODUCTS', label: 'Products' },
  { value: 'CUSTOMERS', label: 'Customers' },
  { value: 'INVENTORY', label: 'Inventory' },
  { value: 'SALES', label: 'Sales' },
];

// ---- AI Insights Module ----
export const CUSTOMER_SEGMENT_OPTIONS = [
  { value: 'CHAMPIONS', label: 'Champions' },
  { value: 'LOYAL_CUSTOMERS', label: 'Loyal Customers' },
  { value: 'POTENTIAL_LOYALIST', label: 'Potential Loyalist' },
  { value: 'NEW_CUSTOMERS', label: 'New Customers' },
  { value: 'AT_RISK', label: 'At Risk' },
  { value: 'CANT_LOSE', label: "Can't Lose" },
  { value: 'HIBERNATING', label: 'Hibernating' },
  { value: 'LOST', label: 'Lost' },
];

export const ANOMALY_SEVERITY_OPTIONS = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
];

export const ML_MODEL_STATUS_OPTIONS = [
  { value: 'TRAINING', label: 'Training' },
  { value: 'READY', label: 'Ready' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'STALE', label: 'Stale' },
];

export function segmentChipColor(segment) {
  const map = {
    CHAMPIONS: 'success',
    LOYAL_CUSTOMERS: 'success',
    POTENTIAL_LOYALIST: 'info',
    NEW_CUSTOMERS: 'info',
    AT_RISK: 'warning',
    CANT_LOSE: 'warning',
    HIBERNATING: 'default',
    LOST: 'error',
  };
  return map[segment] || 'default';
}

// Severity color for a POTENTIAL anomaly, never a confirmed-fraud claim.
export function anomalySeverityChipColor(severity) {
  const map = { LOW: 'success', MEDIUM: 'warning', HIGH: 'error', CRITICAL: 'error' };
  return map[severity] || 'default';
}
