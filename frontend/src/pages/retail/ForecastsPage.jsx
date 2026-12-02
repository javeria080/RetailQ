/**
 * RETAILQ - Forecasts Page
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Chip } from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import ChartCard from '../../components/dashboard/ChartCard.jsx';
import SalesForecastChart from '../../components/dashboard/SalesForecastChart.jsx';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import { forecastsApi, productsApi } from '../../api/retail.api';
import { FORECAST_TYPE_OPTIONS, formatCurrency, formatDate } from '../../utils/retailConstants';
import { subscribeDataChanged } from '../../utils/appEvents';

const productLabel = (p) => `${p.name} (${p.sku})`;

function ForecastsPage() {
  const { isDark } = useThemeMode();
  const [salesForecastRows, setSalesForecastRows] = useState([]);
  const [inventoryForecastCount, setInventoryForecastCount] = useState(0);

  useEffect(() => {
    const loadForecastCharts = () => {
      Promise.all([
        forecastsApi.list({ type: 'SALES_FORECAST', limit: 60, sortBy: 'periodStart', sortOrder: 'asc' }),
        forecastsApi.list({ type: 'INVENTORY_FORECAST', limit: 1 }),
      ])
        .then(([salesRes, invRes]) => {
          setSalesForecastRows(salesRes.data?.data || []);
          setInventoryForecastCount(invRes.data?.meta?.total ?? (invRes.data?.data || []).length);
        })
        .catch(() => {});
    };
    loadForecastCharts();
    return subscribeDataChanged(loadForecastCharts, { ignoreUrls: ['/notifications'] });
  }, []);

  const chartData = salesForecastRows
    .filter((row) => !row.productId)
    .map((row) => ({
      label: new Date(row.periodStart).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      predictedValue: Number(row.predictedValue),
      lowerBound: row.lowerBound != null ? Number(row.lowerBound) : null,
      upperBound: row.upperBound != null ? Number(row.upperBound) : null,
      confidenceScore: row.confidenceScore != null ? Number(row.confidenceScore) : null,
    }));
  const projectedTotal = chartData.reduce((sum, r) => sum + r.predictedValue, 0);

  const config = {
    title: 'Forecasts',
    description: 'AI-predicted demand, sales, revenue, and inventory needs from the ai-service.',
    resource: 'forecasts',
    entityLabel: 'Forecast',
    api: forecastsApi,
    defaultSortBy: 'periodStart',
    hideCreateButton: true,
    headerExtra: () => (
      <Button component={RouterLink} to="/ai-insights" variant="outlined" startIcon={<AutoAwesomeOutlinedIcon />}>
        Retrain Forecast Models
      </Button>
    ),
    emptyValues: {
      type: 'DEMAND_FORECAST',
      productId: '',
      periodStart: '',
      periodEnd: '',
      predictedValue: '',
      confidenceScore: '',
    },
    columns: [
      { key: 'type', label: 'Type', render: (row) => <Chip size="small" label={row.type.replace(/_/g, ' ')} /> },
      { key: 'product', label: 'Product', render: (row) => row.product?.name || 'All Products' },
      {
        key: 'predictedValue',
        label: 'Predicted Value',
        sortable: true,
        render: (row) => {
          if (row.predictedValue === null || row.predictedValue === undefined) return '—';
          if (row.type === 'SALES_FORECAST' || row.type === 'REVENUE_FORECAST') {
            return formatCurrency(row.predictedValue);
          }
          return `${Number(row.predictedValue).toLocaleString('en-PK', { maximumFractionDigits: 1 })} units`;
        },
      },
      {
        key: 'confidenceScore',
        label: 'Confidence',
        sortable: true,
        render: (row) =>
          row.confidenceScore != null ? `${Number(row.confidenceScore).toFixed(0)}%` : '—',
        exportValue: (row) =>
          row.confidenceScore != null ? `${Number(row.confidenceScore).toFixed(0)}%` : '',
      },
      { key: 'periodStart', label: 'From', render: (row) => formatDate(row.periodStart) },
      { key: 'periodEnd', label: 'To', render: (row) => formatDate(row.periodEnd) },
    ],
    formFields: [
      { name: 'type', label: 'Forecast Type', type: 'select', required: true, options: FORECAST_TYPE_OPTIONS, fullWidth: true },
      {
        name: 'productId',
        label: 'Product',
        type: 'autocomplete',
        listFn: productsApi.list,
        getFn: productsApi.get,
        getOptionLabel: productLabel,
        placeholder: 'All products',
        fullWidth: true,
      },
      { name: 'periodStart', label: 'Period Start', type: 'date', required: true },
      { name: 'periodEnd', label: 'Period End', type: 'date', required: true },
      { name: 'predictedValue', label: 'Predicted Value', type: 'number', required: true, step: '0.01' },
      { name: 'confidenceScore', label: 'Confidence Score (%)', type: 'number', min: 0, max: 100, step: '0.01' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      productId: values.productId || null,
      predictedValue: Number(values.predictedValue),
      confidenceScore: values.confidenceScore === '' ? 0 : Number(values.confidenceScore),
    }),
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Projected Revenue Horizon</p>
          <p className="text-xl font-bold mt-1">{formatCurrency(projectedTotal)}</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Sales Forecast Days</p>
          <p className="text-xl font-bold mt-1">{chartData.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Products with Inventory Forecast</p>
          <p className="text-xl font-bold mt-1">{inventoryForecastCount}</p>
        </div>
      </div>

      {chartData.length > 0 && (
        <ChartCard title="Revenue Forecast Curve" subtitle="Daily predicted revenue from ai-service">
          <SalesForecastChart data={chartData} isDark={isDark} />
        </ChartCard>
      )}

      <ResourcePage config={config} />
    </div>
  );
}

export default ForecastsPage;
