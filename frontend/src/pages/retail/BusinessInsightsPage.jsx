/**
 * RETAILQ - Business Insights Page
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Chip } from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { businessInsightsApi } from '../../api/retail.api';
import { BUSINESS_INSIGHT_TYPE_OPTIONS, formatCurrency, formatDate } from '../../utils/retailConstants';
import { subscribeDataChanged } from '../../utils/appEvents';

function formatInsightMetric(row) {
  if (row.metricValue === null || row.metricValue === undefined || row.metricValue === '') return '—';
  const num = Number(row.metricValue);
  if (Number.isNaN(num)) return String(row.metricValue);
  if (row.type === 'PRODUCT_PERFORMANCE') return formatCurrency(num);
  if (row.type === 'INVENTORY_OVERSTOCK' || row.type === 'INVENTORY_ALERT') {
    return `${Math.round(num)} units`;
  }
  return `${num.toFixed(1)}%`;
}

const config = {
  title: 'Business Insights',
  description: 'AI-generated observations about sales trends, inventory alerts, and customer behavior.',
  resource: 'business-insights',
  entityLabel: 'Insight',
  api: businessInsightsApi,
  defaultSortBy: 'generatedAt',
  hideCreateButton: true,
  headerExtra: () => (
    <Button component={RouterLink} to="/ai-insights" variant="outlined" startIcon={<AutoAwesomeOutlinedIcon />}>
      Regenerate via AI
    </Button>
  ),
  emptyValues: {
    title: '',
    type: 'SALES_TREND',
    description: '',
    metricValue: '',
    periodStart: '',
    periodEnd: '',
  },
  columns: [
    { key: 'title', label: 'Title', sortable: true },
    {
      key: 'type',
      label: 'Type',
      render: (row) => <Chip size="small" label={row.type.replace(/_/g, ' ')} />,
    },
    {
      key: 'metricValue',
      label: 'Metric',
      render: (row) => formatInsightMetric(row),
      exportValue: (row) => formatInsightMetric(row),
    },
    { key: 'periodStart', label: 'Period Start', render: (row) => formatDate(row.periodStart) },
    { key: 'periodEnd', label: 'Period End', render: (row) => formatDate(row.periodEnd) },
  ],
  formFields: [
    { name: 'title', label: 'Title', type: 'text', required: true, fullWidth: true },
    { name: 'type', label: 'Type', type: 'select', required: true, options: BUSINESS_INSIGHT_TYPE_OPTIONS },
    { name: 'metricValue', label: 'Metric Value', type: 'number', step: '0.01' },
    { name: 'description', label: 'Description', type: 'textarea', required: true, fullWidth: true },
    { name: 'periodStart', label: 'Period Start', type: 'date', required: true },
    { name: 'periodEnd', label: 'Period End', type: 'date', required: true },
  ],
  beforeSubmit: (values) => ({
    ...values,
    metricValue: values.metricValue === '' ? null : Number(values.metricValue),
  }),
};

function BusinessInsightsPage() {
  const [highlights, setHighlights] = useState([]);

  useEffect(() => {
    const loadHighlights = () => {
      businessInsightsApi
        .list({ limit: 6, sortBy: 'generatedAt', sortOrder: 'desc' })
        .then((res) => setHighlights(res.data?.data || []))
        .catch(() => {});
    };
    loadHighlights();
    return subscribeDataChanged(loadHighlights, { ignoreUrls: ['/notifications'] });
  }, []);

  return (
    <div className="space-y-5">
      {highlights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {highlights.slice(0, 6).map((item) => (
            <div key={item.id} className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <Chip
                  size="small"
                  label={item.type.replace(/_/g, ' ')}
                  color={item.type === 'INVENTORY_ALERT' ? 'error' : item.type === 'INVENTORY_OVERSTOCK' ? 'warning' : 'primary'}
                />
                <span className="text-xs text-gray-400">{formatDate(item.generatedAt)}</span>
              </div>
              <p className="font-semibold text-sm text-gray-800 dark:text-slate-100">{item.title}</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">{item.description}</p>
            </div>
          ))}
        </div>
      )}
      <ResourcePage config={config} />
    </div>
  );
}

export default BusinessInsightsPage;
