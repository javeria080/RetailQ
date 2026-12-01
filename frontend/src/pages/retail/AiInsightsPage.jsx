/**
 * RETAILQ - AI Insights Page
 * Single page surfacing all 6 ai-service features:
 *   - Sales Forecasting & Inventory Prediction (Overview tab charts +
 *     inventory alerts, backed by the existing `forecasts` /
 *     `business_insights` tables)
 *   - Customer Segmentation (RFM + KMeans)
 *   - Product Recommendation (item-based collaborative filtering)
 *   - Sales Anomaly Detection (IsolationForest + rules; flags
 *     statistically UNUSUAL transactions for human review — never a
 *     confirmed fraud claim)
 *   - Business Insights (statistical trend analysis)
 * "Retrain All" (ADMIN/MANAGER only) calls the Node backend, which
 * calls the Python ai-service to retrain every model and re-run
 * every prediction (see backend/src/modules/ai-insights). It can take
 * minutes, so it runs as a background job: the request returns a job id
 * immediately and this page polls it, showing live progress (the same
 * shape the Import Center and Videos pages use).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LinearProgress,
  Tabs,
  Tab,
  Button,
  Chip,
  IconButton,
  Tooltip,
  CircularProgress,
  FormControl,
  Select,
  MenuItem,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import InsightsIcon from '@mui/icons-material/Insights';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import GroupsIcon from '@mui/icons-material/Groups';
import GppMaybeIcon from '@mui/icons-material/GppMaybe';
import toast from 'react-hot-toast';

import useAuth from '../../hooks/useAuth';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import RemoteAutocomplete from '../../components/common/RemoteAutocomplete.jsx';
import { aiInsightsApi, customerSegmentsApi, productRecommendationsApi, salesAnomaliesApi, mlModelsApi } from '../../api/ai.api';
import { productsApi } from '../../api/retail.api';
import {
  formatCurrency,
  formatDateTime,
  formatModelName,
  segmentChipColor,
  anomalySeverityChipColor,
} from '../../utils/retailConstants';

import ChartCard from '../../components/dashboard/ChartCard.jsx';
import KpiCard from '../../components/dashboard/KpiCard.jsx';
import SalesForecastChart from '../../components/dashboard/SalesForecastChart.jsx';
import SegmentDistributionChart from '../../components/dashboard/SegmentDistributionChart.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import ExportMenuButton from '../../components/common/ExportMenuButton.jsx';
import { fetchAllPages } from '../../utils/fetchAllPages';

// Labels for the model keys the backend's Retrain All job reports.
const TRAIN_MODEL_LABELS = {
  'sales-forecast': 'Sales forecast',
  inventory: 'Inventory prediction',
  segmentation: 'Customer segmentation',
  recommendations: 'Product recommendations',
  anomalies: 'Anomaly detection',
  insights: 'Business insights',
};
const TRAIN_POLL_INTERVAL_MS = 2000;
const TRAIN_MAX_POLL_FAILURES = 5;

const TABS = ['Overview', 'Customer Segments', 'Recommendations', 'Sales Anomalies', 'Model Registry'];

function AiInsightsPage() {
  const { hasPermission } = useAuth();
  const { isDark } = useThemeMode();
  const canTrigger = hasPermission('ai-insights:update');

  const [tab, setTab] = useState(0);
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [retrainingAll, setRetrainingAll] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const { data } = await aiInsightsApi.getSummary();
      setSummary(data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load AI insights summary');
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // ---- Retrain All: start a background job, then poll it ----
  const [trainJob, setTrainJob] = useState(null);
  const pollTimer = useRef(null);
  const pollFailures = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollTimer.current) clearInterval(pollTimer.current);
    pollTimer.current = null;
  }, []);

  useEffect(() => stopPolling, [stopPolling]); // stop polling if the page is left

  const finishTraining = useCallback(
    (job) => {
      stopPolling();
      setRetrainingAll(false);
      const failed = Object.entries(job.results || {}).filter(([, r]) => !r.success);
      if (job.status === 'COMPLETED') {
        toast.success('All AI models retrained successfully');
      } else {
        const names = failed.map(([key]) => TRAIN_MODEL_LABELS[key] || key).join(', ');
        const firstMsg = failed[0]?.[1]?.message;
        toast.error(
          `${failed.length} of ${job.total} AI models failed to retrain${names ? ` (${names})` : ''}` +
            (firstMsg ? `: ${firstMsg}` : '. Check the ai-service logs.')
        );
      }
      loadSummary();
    },
    [loadSummary, stopPolling]
  );

  const pollJob = useCallback(
    async (jobId) => {
      try {
        const { data } = await aiInsightsApi.getJob(jobId);
        pollFailures.current = 0;
        setTrainJob(data.data);
        if (data.data.status !== 'RUNNING') finishTraining(data.data);
      } catch (err) {
        pollFailures.current += 1;
        const gone = err.response?.status === 404; // job expired, or the server restarted
        if (gone || pollFailures.current >= TRAIN_MAX_POLL_FAILURES) {
          stopPolling();
          setRetrainingAll(false);
          setTrainJob(null);
          toast.error(gone ? 'Lost track of the retraining job (the server may have restarted). Refresh to see the latest results.' : 'Could not read retraining progress.');
          loadSummary();
        }
      }
    },
    [finishTraining, loadSummary, stopPolling]
  );

  const handleRetrainAll = async () => {
    setRetrainingAll(true);
    pollFailures.current = 0;
    try {
      const { data } = await aiInsightsApi.trainAll();
      const job = data.data;
      setTrainJob(job);
      if (job.status !== 'RUNNING') {
        finishTraining(job);
        return;
      }
      stopPolling();
      pollTimer.current = setInterval(() => pollJob(job.id), TRAIN_POLL_INTERVAL_MS);
    } catch (err) {
      setRetrainingAll(false);
      toast.error(err.response?.data?.message || 'Failed to trigger AI retraining');
    }
  };

  const trainProgressPct = trainJob && trainJob.total ? Math.round((trainJob.completed / trainJob.total) * 100) : 0;

  const forecastChartData = (summary?.salesForecast || []).map((row) => ({
    label: new Date(row.periodStart).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
    predictedValue: Number(row.predictedValue),
    lowerBound: row.lowerBound != null ? Number(row.lowerBound) : null,
    upperBound: row.upperBound != null ? Number(row.upperBound) : null,
    confidenceScore: row.confidenceScore,
  }));

  const segmentChartData = (summary?.customerSegmentation?.segmentCounts || []).map((s) => ({
    segment: s.segment,
    label: s.segment.replace(/_/g, ' '),
    count: s.count,
  }));

  const next30DayForecast = forecastChartData.reduce((sum, r) => sum + r.predictedValue, 0);
  const customersSegmented = segmentChartData.reduce((sum, r) => sum + r.count, 0);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">AI Insights</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Sales forecasting, inventory prediction, customer segmentation, product recommendations, sales anomaly detection and
            business insights - powered by the ai-service (Prophet, XGBoost, scikit-learn).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip title="Refresh">
            <IconButton onClick={loadSummary} disabled={loadingSummary}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          {canTrigger && (
            <Button
              variant="contained"
              className="whitespace-nowrap shrink-0"
              startIcon={retrainingAll ? <CircularProgress size={16} color="inherit" /> : <RefreshIcon />}
              onClick={handleRetrainAll}
              disabled={retrainingAll}
            >
              Retrain All Models
            </Button>
          )}
        </div>
      </div>

      {trainJob && (
        <div className="mb-5 p-4 rounded-2xl border border-primary-100 bg-primary-50/50 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-medium text-gray-700 dark:text-slate-200">
              {retrainingAll
                ? trainJob.current
                  ? `Retraining ${trainJob.completed + 1} of ${trainJob.total}: ${TRAIN_MODEL_LABELS[trainJob.current] || trainJob.current}`
                  : `Retraining models (${trainJob.completed} of ${trainJob.total} done)`
                : `Last Retrain Run — ${trainJob.status} (${trainJob.completed} of ${trainJob.total})`}
            </span>
            <span className="text-gray-500 dark:text-slate-400">{trainProgressPct}%</span>
          </div>
          {retrainingAll && <LinearProgress variant="determinate" value={trainProgressPct} />}
          {Object.keys(trainJob.results || {}).length > 0 && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.entries(trainJob.results).map(([key, res]) => (
                <div
                  key={key}
                  className={`p-2.5 rounded-lg border text-xs ${
                    res.success
                      ? 'border-green-200 bg-green-50/60 text-green-800 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-300'
                      : 'border-red-200 bg-red-50/60 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold mb-0.5">
                    <span>{TRAIN_MODEL_LABELS[key] || key}</span>
                    <span>{res.success ? 'READY' : 'FAILED'}</span>
                  </div>
                  {!res.success && res.message && <p className="opacity-90 break-words">{res.message}</p>}
                </div>
              ))}
            </div>
          )}
          {retrainingAll && (
            <p className="text-xs text-gray-400 dark:text-slate-500 mt-2">
              This runs in the background and can take a few minutes. You can keep using the app; results appear here when it finishes.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <KpiCard
          icon={InsightsIcon}
          label="Predicted Revenue (next 30d)"
          value={formatCurrency(next30DayForecast)}
          accent="purple"
          loading={loadingSummary}
        />
        <KpiCard
          icon={Inventory2Icon}
          label="Products Needing Reorder"
          value={summary?.inventory?.productsNeedingReorder ?? 0}
          sub={`${summary?.inventory?.productsForecasted ?? 0} forecasted · ${summary?.inventory?.productsOverstocked ?? 0} overstocked`}
          accent="amber"
          loading={loadingSummary}
        />
        <KpiCard icon={GroupsIcon} label="Customers Segmented" value={customersSegmented} accent="blue" loading={loadingSummary} />
        <KpiCard
          icon={GppMaybeIcon}
          label="Unreviewed High-Severity Anomalies"
          value={summary?.anomalyDetection?.unreviewedHighPriority ?? 0}
          sub="Statistically unusual sales, not confirmed fraud"
          accent="red"
          loading={loadingSummary}
        />
      </div>

      <Tabs value={tab} onChange={(e, v) => setTab(v)} className="mb-4" variant="scrollable" scrollButtons="auto">
        {TABS.map((label) => (
          <Tab key={label} label={label} />
        ))}
      </Tabs>

      {tab === 0 && (
        <OverviewTab
          summary={summary}
          loading={loadingSummary}
          isDark={isDark}
          forecastChartData={forecastChartData}
          segmentChartData={segmentChartData}
        />
      )}
      {tab === 1 && <CustomerSegmentsTab />}
      {tab === 2 && <RecommendationsTab />}
      {tab === 3 && <SalesAnomaliesTab canReview={canTrigger} />}
      {tab === 4 && <ModelRegistryTab />}
    </div>
  );
}

function OverviewTab({ summary, loading, isDark, forecastChartData, segmentChartData }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <ChartCard
        title="Sales Forecast (Prophet + XGBoost)"
        subtitle="Predicted daily revenue"
        loading={loading}
        empty={!forecastChartData.length}
        emptyLabel="No sales forecast yet - retrain models to generate one."
      >
        <SalesForecastChart data={forecastChartData} isDark={isDark} />
      </ChartCard>

      <ChartCard
        title="Customer Segments (RFM + KMeans)"
        subtitle="Segment distribution"
        loading={loading}
        empty={!segmentChartData.length}
        emptyLabel="No customer segments yet - retrain models to generate them."
      >
        <SegmentDistributionChart data={segmentChartData} isDark={isDark} />
      </ChartCard>

      <ChartCard
        title="Latest Business Insights"
        subtitle="Statistical trend & performance analysis"
        loading={loading}
        empty={!summary?.businessInsights?.length && !summary?.inventory?.overstockInsights?.length}
        emptyLabel="No business insights yet."
        className="lg:col-span-2"
      >
        <div className="space-y-3">
          {(summary?.inventory?.overstockInsights || []).map((insight) => (
            <div key={insight.id} className="border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-sm text-gray-800 dark:text-slate-100">{insight.title}</p>
                <Chip size="small" color="warning" label="OVERSTOCK" />
              </div>
              <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">{insight.description}</p>
            </div>
          ))}
          {(summary?.businessInsights || []).map((insight) => (
            <div key={insight.id} className="border border-gray-100 dark:border-slate-700 rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-sm text-gray-800 dark:text-slate-100">{insight.title}</p>
                <Chip size="small" label={insight.type.replace(/_/g, ' ')} />
              </div>
              <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{insight.description}</p>
            </div>
          ))}
        </div>
      </ChartCard>
    </div>
  );
}

function CustomerSegmentsTab() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [segmentFilter, setSegmentFilter] = useState('');

  useEffect(() => {
    setLoading(true);
    customerSegmentsApi
      .list({ page, limit, segment: segmentFilter || undefined, sortBy: 'monetary', sortOrder: 'desc' })
      .then(({ data }) => {
        setRows(data.data || []);
        setMeta(data.meta || { total: 0, page: 1, limit });
      })
      .catch((err) => toast.error(err.response?.data?.message || 'Failed to load customer segments'))
      .finally(() => setLoading(false));
  }, [page, limit, segmentFilter]);

  const columns = [
    { key: 'customer', label: 'Customer', render: (row) => row.customer?.fullName || 'Unknown' },
    {
      key: 'segment',
      label: 'Segment',
      render: (row) => <Chip size="small" color={segmentChipColor(row.segment)} label={row.segment.replace(/_/g, ' ')} />,
    },
    { key: 'recency', label: 'Recency (days)', sortable: true },
    { key: 'frequency', label: 'Frequency', sortable: true },
    { key: 'monetary', label: 'Monetary', sortable: true, render: (row) => formatCurrency(row.monetary) },
    { key: 'generatedAt', label: 'Last Scored', render: (row) => formatDateTime(row.generatedAt) },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      loading={loading}
      searchable={false}
      search=""
      onSearchChange={() => {}}
      sortBy="monetary"
      sortOrder="desc"
      onSortChange={() => {}}
      page={meta.page || page}
      limit={limit}
      total={meta.total || 0}
      onPageChange={setPage}
      onLimitChange={(v) => {
        setLimit(v);
        setPage(1);
      }}
      emptyLabel="No customers have been segmented yet - retrain models to generate segments."
      toolbarExtra={
        <div className="flex items-center gap-2 flex-wrap">
          <FormControl size="small" className="w-48">
            <Select
              displayEmpty
              value={segmentFilter}
              onChange={(e) => {
                setSegmentFilter(e.target.value);
                setPage(1);
              }}
            >
              <MenuItem value="">All Segments</MenuItem>
              {['CHAMPIONS', 'LOYAL_CUSTOMERS', 'POTENTIAL_LOYALIST', 'NEW_CUSTOMERS', 'AT_RISK', 'CANT_LOSE', 'HIBERNATING', 'LOST'].map(
                (s) => (
                  <MenuItem key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </MenuItem>
                )
              )}
            </Select>
          </FormControl>
          <ExportMenuButton
            size="small"
            columns={[
              { key: 'customer', label: 'Customer', exportValue: (row) => row.customer?.fullName || 'Unknown' },
              { key: 'segment', label: 'Segment' },
              { key: 'recency', label: 'Recency (days)' },
              { key: 'frequency', label: 'Frequency' },
              { key: 'monetary', label: 'Monetary', exportValue: (row) => Number(row.monetary ?? 0) },
              { key: 'generatedAt', label: 'Last Scored', exportValue: (row) => formatDateTime(row.generatedAt) },
            ]}
            fetchRows={() =>
              fetchAllPages(customerSegmentsApi.list, { segment: segmentFilter || undefined, sortBy: 'monetary', sortOrder: 'desc' }, { maxPages: 25 })
            }
            fileName="customer-segments"
            sheetName="Customer Segments"
            disabled={!rows.length}
          />
        </div>
      }
    />
  );
}

function RecommendationsTab() {
  const [selectedProduct, setSelectedProduct] = useState(null);
  const productId = selectedProduct ? selectedProduct.id : '';
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!productId) {
      setRows([]);
      return;
    }
    setLoading(true);
    productRecommendationsApi
      .forProduct(productId, 10)
      .then(({ data }) => setRows(data.data || []))
      .catch((err) => toast.error(err.response?.data?.message || 'Failed to load recommendations'))
      .finally(() => setLoading(false));
  }, [productId]);

  return (
    <ChartCard
      title="Customers who bought this also bought"
      subtitle="Item-based collaborative filtering (cosine similarity)"
      loading={false}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="w-full sm:w-80">
          <RemoteAutocomplete
            size="small"
            label="Product"
            placeholder="Search products..."
            listFn={productsApi.list}
            value={selectedProduct}
            onChange={setSelectedProduct}
            getOptionLabel={(p) => `${p.name} (${p.sku})`}
          />
        </div>
        {rows.length > 0 && (
          <ExportMenuButton
            size="small"
            columns={[
              { key: 'rank', label: 'Rank' },
              { key: 'productName', label: 'Recommended Product', exportValue: (r) => r.recommendedProduct?.name || 'Unknown' },
              { key: 'sku', label: 'SKU', exportValue: (r) => r.recommendedProduct?.sku || '' },
              { key: 'score', label: 'Similarity %', exportValue: (r) => Number((Number(r.score || 0) * 100).toFixed(1)) },
            ]}
            rows={rows}
            fileName="product-recommendations"
            sheetName="Recommendations"
          />
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <CircularProgress size={26} />
        </div>
      ) : !productId ? (
        <p className="text-sm text-gray-400">Select a product to see its recommendations.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400">No recommendations yet for this product - retrain models to generate them.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex items-center justify-between border border-gray-100 dark:border-slate-700 rounded-lg p-3"
            >
              <div>
                <p className="font-medium text-sm text-gray-800 dark:text-slate-100">
                  #{row.rank} - {row.recommendedProduct?.name || 'Unknown product'}
                </p>
                <p className="text-xs text-gray-400">{row.recommendedProduct?.sku}</p>
              </div>
              <Chip size="small" label={`${(Number(row.score) * 100).toFixed(0)}% similarity`} />
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}

function SalesAnomaliesTab({ canReview }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [severityFilter, setSeverityFilter] = useState('');

  const fetchRows = useCallback(() => {
    setLoading(true);
    salesAnomaliesApi
      .list({ page, limit, severity: severityFilter || undefined, sortBy: 'anomalyScore', sortOrder: 'desc' })
      .then(({ data }) => {
        setRows(data.data || []);
        setMeta(data.meta || { total: 0, page: 1, limit });
      })
      .catch((err) => toast.error(err.response?.data?.message || 'Failed to load sales anomalies'))
      .finally(() => setLoading(false));
  }, [page, limit, severityFilter]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const handleReview = async (id) => {
    try {
      await salesAnomaliesApi.review(id);
      toast.success('Anomaly marked as reviewed');
      fetchRows();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update anomaly');
    }
  };

  const columns = [
    { key: 'invoice', label: 'Invoice', render: (row) => row.sale?.invoiceNumber || '—' },
    { key: 'grandTotal', label: 'Amount', render: (row) => formatCurrency(row.sale?.grandTotal) },
    {
      key: 'severity',
      label: 'Severity',
      render: (row) => <Chip size="small" color={anomalySeverityChipColor(row.severity)} label={row.severity} />,
    },
    { key: 'anomalyScore', label: 'Score', sortable: true, render: (row) => `${Number(row.anomalyScore).toFixed(0)}/100` },
    {
      key: 'reasons',
      label: 'Why it was flagged',
      render: (row) => (Array.isArray(row.reasons) ? row.reasons.map((r) => r.reason).join('; ') : '—'),
    },
    { key: 'detectedAt', label: 'Detected', render: (row) => formatDateTime(row.detectedAt) },
    {
      key: 'status',
      label: 'Status',
      render: (row) =>
        row.isReviewed ? <Chip size="small" color="success" label="Reviewed" /> : <Chip size="small" label="Pending Review" />,
    },
  ];

  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-slate-500 mb-3">
        These are statistically unusual transactions worth a second look — flagged patterns, not confirmed fraud. A
        human reviewer makes the actual call.
      </p>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        searchable={false}
        search=""
        onSearchChange={() => {}}
        sortBy="anomalyScore"
        sortOrder="desc"
        onSortChange={() => {}}
        page={meta.page || page}
        limit={limit}
        total={meta.total || 0}
        onPageChange={setPage}
        onLimitChange={(v) => {
          setLimit(v);
          setPage(1);
        }}
        emptyLabel="No sales anomalies - run anomaly detection to scan recent sales."
        toolbarExtra={
          <div className="flex items-center gap-2 flex-wrap">
            <FormControl size="small" className="w-48">
              <Select
                displayEmpty
                value={severityFilter}
                onChange={(e) => {
                  setSeverityFilter(e.target.value);
                  setPage(1);
                }}
              >
                <MenuItem value="">All Severities</MenuItem>
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
                  <MenuItem key={s} value={s}>
                    {s}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <ExportMenuButton
              size="small"
              columns={[
                { key: 'invoice', label: 'Invoice', exportValue: (row) => row.sale?.invoiceNumber || '—' },
                { key: 'grandTotal', label: 'Amount', exportValue: (row) => Number(row.sale?.grandTotal ?? 0) },
                { key: 'severity', label: 'Severity' },
                { key: 'anomalyScore', label: 'Score', exportValue: (row) => Number(row.anomalyScore ?? 0) },
                { key: 'reasons', label: 'Reasons', exportValue: (row) => (Array.isArray(row.reasons) ? row.reasons.map((r) => r.reason).join('; ') : '') },
                { key: 'detectedAt', label: 'Detected', exportValue: (row) => formatDateTime(row.detectedAt) },
                { key: 'status', label: 'Status', exportValue: (row) => (row.isReviewed ? 'Reviewed' : 'Pending Review') },
              ]}
              fetchRows={() =>
                fetchAllPages(salesAnomaliesApi.list, { severity: severityFilter || undefined, sortBy: 'anomalyScore', sortOrder: 'desc' }, { maxPages: 25 })
              }
              fileName="sales-anomalies"
              sheetName="Sales Anomalies"
              disabled={!rows.length}
            />
          </div>
        }
        actions={
          canReview
            ? (row) =>
                !row.isReviewed && (
                  <Tooltip title="Mark reviewed">
                    <IconButton size="small" color="success" onClick={() => handleReview(row.id)}>
                      <CheckCircleOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )
            : null
        }
      />
    </div>
  );
}

function humanizeMetricKey(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMetricsBadges(metrics) {
  if (!metrics || typeof metrics !== 'object') return '—';
  const items = [];
  if (metrics.method) items.push(`Method: ${String(metrics.method).replace(/_/g, ' ')}`);
  if (metrics.wape != null) items.push(`WAPE: ${Number(metrics.wape).toFixed(1)}%`);
  if (metrics.mae != null) items.push(`MAE: ${Number(metrics.mae).toFixed(1)}`);
  if (metrics.rmse != null) items.push(`RMSE: ${Number(metrics.rmse).toFixed(1)}`);
  if (metrics.silhouette != null) items.push(`Silhouette: ${Number(metrics.silhouette).toFixed(2)}`);
  if (metrics.silhouetteScore != null) items.push(`Silhouette Score: ${Number(metrics.silhouetteScore).toFixed(2)}`);
  if (metrics.foldsEvaluated != null) items.push(`Folds: ${metrics.foldsEvaluated}`);
  if (metrics.anomaliesFlagged != null) items.push(`Flagged: ${metrics.anomaliesFlagged}`);
  if (metrics.excludedAnomalousSales != null) items.push(`Excluded Anomalies: ${metrics.excludedAnomalousSales}`);
  if (metrics.rulesStored != null) items.push(`Pairs: ${metrics.rulesStored}`);
  if (metrics.insightsStored != null) items.push(`Insights: ${metrics.insightsStored}`);
  if (metrics.insightsGenerated != null) items.push(`Insights Generated: ${metrics.insightsGenerated}`);
  if (metrics.customersSegmented != null) items.push(`Customers Segmented: ${metrics.customersSegmented}`);
  if (!items.length) {
    Object.entries(metrics)
      .slice(0, 4)
      .forEach(([k, v]) => {
        if (v !== null && typeof v !== 'object') items.push(`${humanizeMetricKey(k)}: ${v}`);
      });
  }
  return (
    <div className="flex flex-wrap gap-1 py-0.5">
      {items.map((label) => (
        <Chip key={label} size="small" variant="outlined" label={label} className="!text-[11px] !h-5" />
      ))}
    </div>
  );
}

function ModelRegistryTab() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    mlModelsApi
      .list({ limit: 50, sortBy: 'updatedAt', sortOrder: 'desc' })
      .then(({ data }) => setRows(data.data || []))
      .catch((err) => toast.error(err.response?.data?.message || 'Failed to load model registry'))
      .finally(() => setLoading(false));
  }, []);

  const columns = [
    {
      key: 'name',
      label: 'Model',
      render: (row) => <span className="font-medium">{formatModelName(row.name)}</span>,
      exportValue: (row) => formatModelName(row.name),
    },
    { key: 'version', label: 'Version' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <Chip
          size="small"
          color={row.status === 'READY' ? 'success' : row.status === 'FAILED' ? 'error' : 'warning'}
          label={row.status}
        />
      ),
    },
    { key: 'trainingRows', label: 'Training Rows' },
    { key: 'metrics', label: 'Evaluation Metrics', render: (row) => formatMetricsBadges(row.metrics) },
    { key: 'trainedAt', label: 'Trained At', render: (row) => formatDateTime(row.trainedAt) },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      loading={loading}
      searchable={false}
      search=""
      onSearchChange={() => {}}
      sortBy="trainedAt"
      sortOrder="desc"
      onSortChange={() => {}}
      page={1}
      limit={50}
      total={rows.length}
      onPageChange={() => {}}
      onLimitChange={() => {}}
      emptyLabel="No models trained yet."
      toolbarExtra={
        <ExportMenuButton
          size="small"
          columns={[
            { key: 'name', label: 'Model' },
            { key: 'version', label: 'Version' },
            { key: 'status', label: 'Status' },
            { key: 'trainingRows', label: 'Training Rows' },
            { key: 'metrics', label: 'Metrics', exportValue: (r) => (r.metrics ? JSON.stringify(r.metrics) : '') },
            { key: 'trainedAt', label: 'Trained At', exportValue: (r) => formatDateTime(r.trainedAt) },
          ]}
          rows={rows}
          fileName="ml-models"
          sheetName="Model Registry"
          disabled={!rows.length}
        />
      }
    />
  );
}

export default AiInsightsPage;
