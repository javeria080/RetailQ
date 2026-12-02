/**
 * RETAILQ - Role-Based Business Intelligence Dashboard
 * Renders dedicated dashboards for ADMIN (system + full retail overview),
 * MANAGER (sales/inventory/AI/reports operations), and CASHIER (personal
 * POS activity + product/stock lookup, no admin or sensitive analytics).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { ToggleButton, ToggleButtonGroup, IconButton, Tooltip, Chip, Button, TextField } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import GppMaybeIcon from '@mui/icons-material/GppMaybe';
import PointOfSaleOutlinedIcon from '@mui/icons-material/PointOfSaleOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import toast from 'react-hot-toast';

import useAuth from '../../hooks/useAuth';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import { useChatAssistant } from '../../context/ChatAssistantContext.jsx';
import dashboardApi from '../../api/dashboard.api';
import { salesApi, inventoryApi, notificationsApi, businessInsightsApi } from '../../api/retail.api';
import importsApi from '../../api/imports.api';
import fetchAllPages from '../../utils/fetchAllPages';
import { formatCurrency, formatDateTime, formatPaymentMethod, StatusChipColor } from '../../utils/retailConstants';
import { subscribeDataChanged } from '../../utils/appEvents';
import {
  buildInventoryOutflowTrend,
  buildInventoryInflowTrend,
  mergeInventoryTrend,
  buildLowStockList,
} from '../../utils/dashboardAnalytics';

import KpiCard from '../../components/dashboard/KpiCard.jsx';
import ChartCard from '../../components/dashboard/ChartCard.jsx';
import SalesTrendChart from '../../components/dashboard/SalesTrendChart.jsx';
import PeakHoursChart from '../../components/dashboard/PeakHoursChart.jsx';
import TopCategoriesChart from '../../components/dashboard/TopCategoriesChart.jsx';
import TopProductsChart from '../../components/dashboard/TopProductsChart.jsx';
import InventoryTrendChart from '../../components/dashboard/InventoryTrendChart.jsx';
import StockByCategoryChart from '../../components/dashboard/StockByCategoryChart.jsx';
import LowStockTable from '../../components/dashboard/LowStockTable.jsx';
import RecentImportsList from '../../components/dashboard/RecentImportsList.jsx';
import NotificationsList from '../../components/dashboard/NotificationsList.jsx';
import AiInsightsBanner from '../../components/dashboard/AiInsightsBanner.jsx';
import { getQuickQuestionsForRole } from '../../components/assistant/ChatWidget.jsx';

const TREND_WINDOWS = [7, 14, 30];

function formatShortDay(isoDay) {
  if (!isoDay) return '';
  const d = new Date(`${isoDay}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? isoDay
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function CashierDashboard({ user, stats, inventoryRows, notifications, loading, refreshing, lastUpdated, onRefresh }) {
  const inStockCount = inventoryRows.filter((r) => r.quantity > r.reorderLevel).length;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">
            Cashier POS Workspace — {user?.fullName?.split(' ')[0]}
          </h1>
          <p className="text-gray-500 dark:text-slate-400 text-sm mt-1">
            Ring up customer orders, check live product stock availability, and review your personal sales.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button component={RouterLink} to="/sales" variant="contained" startIcon={<PointOfSaleOutlinedIcon />}>
            Record New Sale
          </Button>
          <Tooltip title="Refresh dashboard">
            <IconButton onClick={onRefresh} disabled={refreshing || loading} size="small">
              <RefreshIcon fontSize="small" className={refreshing ? 'animate-spin' : ''} />
            </IconButton>
          </Tooltip>
        </div>
      </div>

      {lastUpdated && (
        <p className="text-xs text-gray-400 dark:text-slate-500 -mt-4 mb-6">Last updated {formatDateTime(lastUpdated)}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          icon={ReceiptLongIcon}
          label="My Completed Sales"
          value={stats?.totals?.myCompletedSales ?? 0}
          sub={`${stats?.totals?.myTodaySales ?? 0} today`}
          accent="blue"
          tinted
          loading={loading}
        />
        <KpiCard
          icon={AttachMoneyIcon}
          label="My Sales Value"
          value={formatCurrency(stats?.totals?.myRevenue)}
          sub={`Today: ${formatCurrency(stats?.totals?.myTodayRevenue)}`}
          accent="green"
          loading={loading}
        />
        <KpiCard
          icon={Inventory2Icon}
          label="Catalog Products"
          value={stats?.totals?.products ?? 0}
          sub={`${inStockCount} well stocked`}
          accent="purple"
          loading={loading}
        />
        <KpiCard
          icon={WarningAmberIcon}
          label="Low / Out of Stock"
          value={stats?.inventory?.lowStockCount ?? 0}
          sub={`${stats?.inventory?.outOfStockCount ?? 0} out of stock`}
          accent={stats?.inventory?.lowStockCount ? 'amber' : 'slate'}
          loading={loading}
        />
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <Button component={RouterLink} to="/products" variant="outlined" size="small">
          Browse Product Prices
        </Button>
        <Button component={RouterLink} to="/inventory" variant="outlined" size="small">
          Check Stock Availability
        </Button>
        <Button component={RouterLink} to="/customers" variant="outlined" size="small">
          Manage Customers
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <ChartCard
          title="My Recent Sales"
          subtitle="Your latest personal point-of-sale transactions"
          loading={loading}
          empty={!loading && !(stats?.myRecentSales || []).length}
          emptyLabel="You haven't recorded any sales yet."
        >
          <div className="divide-y divide-gray-100 dark:divide-slate-700">
            {(stats?.myRecentSales || []).map((sale) => (
              <div key={sale.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium text-gray-800 dark:text-slate-100">{sale.invoiceNumber}</p>
                  <p className="text-xs text-gray-400">
                    {sale.customerName} · {formatPaymentMethod(sale.paymentMethod)} · {formatDateTime(sale.saleDate)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-800 dark:text-slate-100">{formatCurrency(sale.grandTotal)}</p>
                  <Chip size="small" label={sale.status} color={StatusChipColor(sale.status)} />
                </div>
              </div>
            ))}
          </div>
        </ChartCard>

        <ChartCard
          title="Notifications"
          subtitle="Alerts for your account"
          loading={loading}
          empty={!loading && !notifications.length}
          emptyLabel="You're all caught up."
        >
          <NotificationsList notifications={notifications} />
        </ChartCard>
      </div>

      <ChartCard
        title="Inventory Availability Watch"
        subtitle="Items currently low or out of stock — check before ringing up large orders"
        loading={loading}
        empty={!loading && !buildLowStockList(inventoryRows).length}
        emptyLabel="All products are currently in stock."
      >
        <LowStockTable rows={buildLowStockList(inventoryRows).slice(0, 8)} />
      </ChartCard>
    </div>
  );
}

function Dashboard() {
  const { user, hasPermission } = useAuth();
  const { isDark } = useThemeMode();
  const { askQuickQuestion } = useChatAssistant();

  const isAdmin = user?.role === 'ADMIN';
  const isCashier = user?.role === 'CASHIER';
  const canReadImports = hasPermission('imports:read');
  const canReadInsights = hasPermission('business-insights:read');

  const [stats, setStats] = useState(null);
  const [sales, setSales] = useState([]);
  const [inventoryRows, setInventoryRows] = useState([]);
  const [importLogs, setImportLogs] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [businessInsights, setBusinessInsights] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [rangeMode, setRangeMode] = useState('preset'); // 'preset' | 'custom'
  const [trendDays, setTrendDays] = useState(14);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const buildStatsQuery = useCallback(() => {
    if (rangeMode === 'custom' && customStart && customEnd) {
      return { startDate: customStart, endDate: customEnd };
    }
    return { days: trendDays };
  }, [rangeMode, customStart, customEnd, trendDays]);

  const loadAll = useCallback(async () => {
    try {
      const statsParams = buildStatsQuery();
      const [statsRes, invRows, notificationRows] = await Promise.all([
        dashboardApi.getStats(statsParams),
        fetchAllPages(inventoryApi.list, {}, { maxPages: isCashier ? 3 : 5 }),
        fetchAllPages(
          notificationsApi.list,
          { userId: user?.id, sortBy: 'createdAt', sortOrder: 'desc' },
          { maxPages: 1, pageSize: 8 }
        ),
      ]);

      setStats(statsRes.data.data);
      setInventoryRows(invRows);
      setNotifications(notificationRows);

      if (!isCashier) {
        const [salesRows, logRows, insightRows] = await Promise.all([
          fetchAllPages(
            salesApi.list,
            {
              status: 'COMPLETED',
              sortBy: 'saleDate',
              sortOrder: 'desc',
              ...(statsParams.startDate ? { startDate: statsParams.startDate } : {}),
              ...(statsParams.endDate ? { endDate: statsParams.endDate } : {}),
            },
            { maxPages: 5 }
          ),
          canReadImports
            ? fetchAllPages(importsApi.listLogs, { type: 'INVENTORY', status: 'COMPLETED' }, { maxPages: 3 })
            : Promise.resolve([]),
          canReadInsights
            ? businessInsightsApi.list({ sortBy: 'generatedAt', sortOrder: 'desc', limit: 3 })
            : Promise.resolve({ data: { data: [] } }),
        ]);
        setSales(salesRows);
        setImportLogs(logRows);
        setBusinessInsights(insightRows.data.data || []);
      }

      setLastUpdated(new Date());
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load dashboard data');
      return false;
    }
  }, [user?.id, isCashier, canReadImports, canReadInsights, buildStatsQuery]);

  useEffect(() => {
    setLoading(true);
    loadAll().finally(() => setLoading(false));
  }, [loadAll]);

  useEffect(() => {
    return subscribeDataChanged(() => loadAll(), { ignoreUrls: ['/notifications'] });
  }, [loadAll]);

  const handleRefresh = async () => {
    setRefreshing(true);
    const ok = await loadAll();
    setRefreshing(false);
    if (ok) toast.success('Dashboard refreshed');
  };

  const salesTrend = useMemo(
    () =>
      (stats?.charts?.salesTrend || []).map((row) => ({
        label: formatShortDay(row.day),
        revenue: Number(row.revenue || 0),
        orders: Number(row.orders || 0),
      })),
    [stats?.charts?.salesTrend]
  );

  const effectiveDays = useMemo(() => {
    if (rangeMode === 'custom' && customStart && customEnd) {
      const diff = Math.round((new Date(customEnd) - new Date(customStart)) / (1000 * 60 * 60 * 24)) + 1;
      return Math.min(Math.max(diff || 14, 1), 90);
    }
    return trendDays;
  }, [rangeMode, customStart, customEnd, trendDays]);

  const outflowTrend = useMemo(() => buildInventoryOutflowTrend(sales, effectiveDays), [sales, effectiveDays]);
  const inflowTrend = useMemo(() => buildInventoryInflowTrend(importLogs, effectiveDays), [importLogs, effectiveDays]);
  const inventoryTrend = useMemo(() => mergeInventoryTrend(outflowTrend, inflowTrend), [outflowTrend, inflowTrend]);

  const topProducts = useMemo(
    () =>
      (stats?.charts?.topProducts || []).map((p, idx) => ({
        productId: `${p.name}-${idx}`,
        name: p.name,
        revenue: Number(p.revenue || 0),
        units: Number(p.units || 0),
      })),
    [stats?.charts?.topProducts]
  );

  const topCategories = useMemo(
    () =>
      (stats?.charts?.topCategories || []).map((c, idx) => ({
        categoryId: `${c.name}-${idx}`,
        name: c.name,
        revenue: Number(c.value || 0),
      })),
    [stats?.charts?.topCategories]
  );

  const stockByCategory = useMemo(
    () =>
      (stats?.charts?.stockByCategory || []).map((s, idx) => ({
        categoryId: `${s.category}-${idx}`,
        name: s.category,
        quantity: Number(s.units || 0),
      })),
    [stats?.charts?.stockByCategory]
  );

  const lowStockList = useMemo(() => buildLowStockList(inventoryRows), [inventoryRows]);

  if (isCashier) {
    return (
      <CashierDashboard
        user={user}
        stats={stats}
        inventoryRows={inventoryRows}
        notifications={notifications}
        loading={loading}
        refreshing={refreshing}
        lastUpdated={lastUpdated}
        onRefresh={handleRefresh}
      />
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">
            {isAdmin ? 'Admin System Overview' : 'Manager Operations & Analytics'} — {user?.fullName?.split(' ')[0]}
          </h1>
          <p className="text-gray-500 dark:text-slate-400 text-sm mt-1">
            {isAdmin
              ? 'Full platform governance: users & roles, retail operations, AI model training, CV analytics, and system audit logs.'
              : 'Operational analytics: revenue performance, inventory monitoring, AI predictions, and business reports.'}
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-nowrap">
            <ToggleButtonGroup
              size="small"
              value={rangeMode === 'custom' ? 'custom' : trendDays}
              exclusive
              onChange={(_e, val) => {
                if (!val) return;
                if (val === 'custom') {
                  setRangeMode('custom');
                  if (!customStart) setCustomStart(stats?.period?.startDate || '');
                  if (!customEnd) setCustomEnd(stats?.period?.endDate || '');
                } else {
                  setRangeMode('preset');
                  setTrendDays(val);
                }
              }}
            >
              {TREND_WINDOWS.map((d) => (
                <ToggleButton key={d} value={d} className="!text-xs !px-3 whitespace-nowrap">
                  {d}D
                </ToggleButton>
              ))}
              <ToggleButton value="custom" className="!text-xs !px-3 whitespace-nowrap">
                Custom
              </ToggleButton>
            </ToggleButtonGroup>
            <Tooltip title="Refresh dashboard" placement="bottom">
              <IconButton onClick={handleRefresh} disabled={refreshing || loading} size="small" aria-label="Refresh dashboard">
                <RefreshIcon fontSize="small" className={refreshing ? 'animate-spin' : ''} />
              </IconButton>
            </Tooltip>
          </div>
          {rangeMode === 'custom' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <TextField
                size="small"
                type="date"
                label="From"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                InputLabelProps={{ shrink: true }}
                className="w-36"
              />
              <TextField
                size="small"
                type="date"
                label="To"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                InputLabelProps={{ shrink: true }}
                className="w-36"
              />
            </div>
          )}
        </div>
      </div>

      {lastUpdated && (
        <p className="text-xs text-gray-400 dark:text-slate-500 -mt-4 mb-4">Last updated {formatDateTime(lastUpdated)}</p>
      )}

      {/* Role-specific Quick Navigation */}
      <div className="flex flex-wrap gap-2 mb-6">
        {isAdmin ? (
          <>
            <Button component={RouterLink} to="/users" variant="contained" size="small" startIcon={<ManageAccountsOutlinedIcon />}>
              Users & Roles
            </Button>
            <Button component={RouterLink} to="/audit-logs" variant="outlined" size="small">
              Audit Logs
            </Button>
            <Button component={RouterLink} to="/ai-insights" variant="outlined" size="small" startIcon={<AutoAwesomeOutlinedIcon />}>
              AI Models & Training
            </Button>
            <Button component={RouterLink} to="/imports" variant="outlined" size="small">
              Sales Import Center
            </Button>
            <Button component={RouterLink} to="/reports" variant="outlined" size="small">
              Reports
            </Button>
          </>
        ) : (
          <>
            <Button component={RouterLink} to="/ai-insights" variant="contained" size="small" startIcon={<AutoAwesomeOutlinedIcon />}>
              AI Insights & Forecasts
            </Button>
            <Button component={RouterLink} to="/inventory" variant="outlined" size="small">
              Monitor Inventory
            </Button>
            <Button component={RouterLink} to="/reports" variant="outlined" size="small">
              Business Reports
            </Button>
            <Button component={RouterLink} to="/videos" variant="outlined" size="small">
              CV Analytics
            </Button>
          </>
        )}
      </div>

      {/* ---- Role-Differentiated KPI Row ---- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4 mb-6">
        <KpiCard
          icon={AttachMoneyIcon}
          label="Period Revenue"
          value={formatCurrency(stats?.period?.revenue ?? stats?.totals?.revenue)}
          sub={`All-time: ${formatCurrency(stats?.totals?.revenue)}`}
          accent="green"
          tinted
          loading={loading}
        />
        <KpiCard
          icon={TrendingUpOutlinedIcon}
          label="Gross Profit"
          value={formatCurrency(stats?.totals?.grossProfit)}
          sub={`Margin: ${stats?.totals?.grossMarginPct ?? 0}%`}
          accent="purple"
          loading={loading}
        />
        <KpiCard
          icon={ReceiptLongIcon}
          label="Sales"
          value={stats?.period?.salesCount ?? stats?.totals?.completedSales ?? 0}
          sub={`${stats?.totals?.completedSales ?? 0} lifetime`}
          accent="blue"
          loading={loading}
        />
        {isAdmin ? (
          <KpiCard
            icon={ManageAccountsOutlinedIcon}
            label="Active Users"
            value={stats?.totals?.activeUsers ?? 0}
            sub={`${stats?.totals?.users ?? 0} total · ${stats?.system?.readyModels ?? 0} ML ready`}
            accent="purple"
            loading={loading}
          />
        ) : (
          <KpiCard
            icon={AutoAwesomeOutlinedIcon}
            label="30d Forecast"
            value={formatCurrency(stats?.aiSummary?.forecastedRevenue30d)}
            sub={`${stats?.aiSummary?.segmentedCustomers ?? 0} segmented`}
            accent="purple"
            loading={loading}
          />
        )}
        {isAdmin ? (
          <KpiCard
            icon={PeopleAltIcon}
            label="Customers"
            value={stats?.totals?.customers ?? 0}
            sub={`${stats?.system?.auditLogs ?? 0} audit events`}
            accent="blue"
            loading={loading}
          />
        ) : (
          <KpiCard
            icon={GppMaybeIcon}
            label="Open Anomalies"
            value={stats?.aiSummary?.unreviewedAnomalies ?? 0}
            sub="High/Critical review"
            accent={stats?.aiSummary?.unreviewedAnomalies ? 'red' : 'slate'}
            loading={loading}
          />
        )}
        <KpiCard
          icon={WarningAmberIcon}
          label="Low Stock"
          value={stats?.inventory?.lowStockCount ?? 0}
          sub={`${stats?.inventory?.outOfStockCount ?? 0} out of stock`}
          accent={stats?.inventory?.lowStockCount ? 'amber' : 'slate'}
          tinted={!!stats?.inventory?.lowStockCount}
          loading={loading}
        />
      </div>

      {/* ---- CV Store Traffic & Queue Watch ---- */}
      <div className="mb-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 flex items-center justify-center">
            <VideocamOutlinedIcon />
          </span>
          <div>
            <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">Store Computer Vision Summary</p>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {stats?.cvSummary?.videosAnalyzed ?? 0} analyzed footage clip(s) · {stats?.cvSummary?.totalVisitors ?? 0} detected visitors · Avg dwell{' '}
              {stats?.cvSummary?.avgDwellTimeSeconds ?? 0}s
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Chip
            size="small"
            color={(stats?.cvSummary?.peakQueueLength ?? 0) >= 4 ? 'warning' : 'default'}
            label={`Peak Queue: ${stats?.cvSummary?.peakQueueLength ?? 0} people (avg wait ${stats?.cvSummary?.avgQueueWaitSeconds ?? 0}s)`}
          />
          <Button component={RouterLink} to="/videos" size="small" variant="outlined">
            Videos
          </Button>
          <Button component={RouterLink} to="/heatmap-analytics" size="small" variant="outlined">
            Heatmaps
          </Button>
        </div>
      </div>

      {/* ---- Ask RETAILQ AI ---- */}
      <div className="mb-6">
        <div className="bg-gradient-to-r from-primary-600 to-primary-700 rounded-xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <SmartToyIcon />
            </div>
            <div>
              <p className="font-semibold">Ask RETAILQ AI</p>
              <p className="text-xs text-primary-100">
                LangChain + FAISS powered assistant — answers grounded in your live data
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {getQuickQuestionsForRole(user?.role).map((q) => (
              <Chip
                key={q}
                label={q}
                size="small"
                onClick={() => askQuickQuestion(q)}
                clickable
                className="!bg-white/15 !text-white hover:!bg-white/25"
              />
            ))}
          </div>
        </div>
      </div>

      {canReadInsights && (
        <div className="mb-6">
          <AiInsightsBanner insights={businessInsights} loading={loading} lastUpdated={lastUpdated} />
        </div>
      )}

      {/* ---- Sales Trend + Top Categories ---- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <ChartCard
          title="Sales Trends"
          subtitle={`Revenue & order count (${stats?.period?.startDate || ''} to ${stats?.period?.endDate || ''})`}
          loading={loading}
          empty={!loading && !salesTrend.length}
          emptyLabel="No completed sales in this range."
          className="lg:col-span-2"
        >
          <SalesTrendChart data={salesTrend} isDark={isDark} />
        </ChartCard>

        <ChartCard
          title="Top Categories"
          subtitle="By revenue in selected period"
          loading={loading}
          empty={!loading && !topCategories.length}
        >
          <TopCategoriesChart data={topCategories} isDark={isDark} />
        </ChartCard>
      </div>

      {/* ---- Top Products + Inventory Movement + Stock by Category ---- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <ChartCard
          title="Top Selling Products"
          subtitle="By revenue in selected period"
          loading={loading}
          empty={!loading && !topProducts.length}
        >
          <TopProductsChart data={topProducts} isDark={isDark} />
        </ChartCard>

        <ChartCard
          title="Inventory Trends"
          subtitle={`Units sold vs. restocked — ${effectiveDays} days`}
          loading={loading}
          empty={!loading && !inventoryTrend.some((d) => d.unitsSold || d.unitsRestocked)}
        >
          <InventoryTrendChart data={inventoryTrend} isDark={isDark} showInflow={canReadImports} />
        </ChartCard>

        <ChartCard
          title="Stock by Category"
          subtitle="Current units on hand (active products)"
          loading={loading}
          empty={!loading && !stockByCategory.length}
        >
          <StockByCategoryChart data={stockByCategory} isDark={isDark} />
        </ChartCard>
      </div>

      {/* ---- Peak Hours (Sales Revenue + CCTV Footfall by Store Hour) ---- */}
      <div className="mb-6">
        <ChartCard
          title="Peak Hours Analysis (00:00 – 23:00)"
          subtitle={
            stats?.peakSummary?.peakSalesHour || stats?.peakSummary?.peakFootfallHour
              ? `Store timezone: ${stats.peakSummary.storeTimeZone} · ` +
                [
                  stats.peakSummary.peakSalesHour &&
                    `Busiest Sales: ${stats.peakSummary.peakSalesHour.label} (${formatCurrency(
                      stats.peakSummary.peakSalesHour.salesRevenue
                    )})`,
                  stats.peakSummary.peakFootfallHour &&
                    `Peak Footfall: ${stats.peakSummary.peakFootfallHour.label} (${stats.peakSummary.peakFootfallHour.footfall} visitors)`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Hourly sales revenue & store footfall across store hours'
          }
          loading={loading}
          empty={!loading && !(stats?.charts?.peakHours || []).some((h) => h.salesRevenue > 0 || h.footfall > 0)}
          emptyLabel="No hourly sales or video footfall recorded in this range."
        >
          <PeakHoursChart data={stats?.charts?.peakHours || []} isDark={isDark} />
        </ChartCard>
      </div>

      {/* ---- Admin Governance Strip (Admin only) ---- */}
      {isAdmin && stats?.system && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <ChartCard
            title="Recent Security Audit Trail"
            subtitle="Latest system actions across users, auth & sales"
            action={
              <Button component={RouterLink} to="/audit-logs" size="small" startIcon={<SecurityOutlinedIcon />}>
                Full Audit Log
              </Button>
            }
            loading={loading}
            empty={!loading && !(stats.system.recentAuditLogs || []).length}
          >
            <div className="divide-y divide-gray-100 dark:divide-slate-700">
              {(stats.system.recentAuditLogs || []).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-800 dark:text-slate-100">
                      {log.action.replace(/_/g, ' ')} {log.entity ? `(${log.entity})` : ''}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {log.user?.fullName || 'System'} · {log.ipAddress || 'local'}
                    </p>
                  </div>
                  <span className="text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </ChartCard>

          <ChartCard
            title="ML Models Leaderboard"
            subtitle="Registered models from AI service runs"
            action={
              <Button component={RouterLink} to="/ai-insights" size="small" startIcon={<AutoAwesomeOutlinedIcon />}>
                AI Console
              </Button>
            }
            loading={loading}
            empty={!loading && !(stats.system.mlModelsLeaderboard || []).length}
          >
            <div className="divide-y divide-gray-100 dark:divide-slate-700">
              {(stats.system.mlModelsLeaderboard || []).map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-800 dark:text-slate-100">
                      {m.name} <span className="text-xs text-gray-500 dark:text-slate-400">{m.version}</span>
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {m.metrics?.method ? `Method: ${m.metrics.method}` : 'Trained'}{' '}
                      {m.metrics?.wape != null ? `· WAPE ${Number(m.metrics.wape).toFixed(1)}%` : ''}
                    </p>
                  </div>
                  <Chip size="small" label={m.status} color={StatusChipColor(m.status)} />
                </div>
              ))}
            </div>
          </ChartCard>
        </div>
      )}

      {/* ---- Low Stock ---- */}
      <div className="mb-6">
        <ChartCard
          title="Low Stock Alerts"
          subtitle="Products at or below their reorder level"
          loading={loading}
          empty={!loading && !lowStockList.length}
          emptyLabel="Everything is well stocked"
        >
          <LowStockTable rows={lowStockList.slice(0, 8)} />
        </ChartCard>
      </div>

      {/* ---- Recent Activity (Manager View) ---- */}
      {!isAdmin && (
        <div className="mb-6">
          <ChartCard
            title="Recent Store Activity"
            subtitle="Last 10 sales, inventory, catalog & report actions"
            loading={loading}
            empty={!loading && !(stats?.recentActivity || []).length}
            emptyLabel="No recent activity recorded yet."
          >
            <div className="divide-y divide-gray-100 dark:divide-slate-700">
              {(stats?.recentActivity || []).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-800 dark:text-slate-100">
                      {log.action.replace(/_/g, ' ')} {log.entity ? `(${log.entity})` : ''}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {log.user?.fullName || 'System'}
                    </p>
                  </div>
                  <span className="text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </ChartCard>
        </div>
      )}

      {/* ---- Recent Imports + Notifications ---- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Recent Imports"
          subtitle="Latest Sales Import Center batches"
          loading={loading}
          empty={!loading && !stats?.recentImports?.length}
          emptyLabel="No imports yet — visit the Sales Import Center to bring in your first dataset."
        >
          <RecentImportsList imports={stats?.recentImports || []} />
        </ChartCard>

        <ChartCard
          title="Notifications"
          subtitle="Latest alerts for your account"
          loading={loading}
          empty={!loading && !notifications.length}
          emptyLabel="You're all caught up."
        >
          <NotificationsList notifications={notifications} />
        </ChartCard>
      </div>
    </div>
  );
}

export default Dashboard;
