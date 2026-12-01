/**
 * RETAILQ - Queue Analytics Page
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Chip } from '@mui/material';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { queueAnalyticsApi, videosApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import { formatDate } from '../../utils/retailConstants';

function QueueAnalyticsPage() {
  const { isDark } = useThemeMode();
  const { options: videoOptions } = useSelectOptions(videosApi.list, { labelKey: 'title' });
  const [queues, setQueues] = useState([]);

  useEffect(() => {
    queueAnalyticsApi.list({ limit: 50 }).then((r) => setQueues(r.data?.data || [])).catch(() => {});
  }, []);

  const maxQueue = queues.reduce((m, q) => Math.max(m, Number(q.maxQueueLength || 0)), 0);
  const avgWait = queues.length
    ? (queues.reduce((s, q) => s + Number(q.avgWaitTimeSeconds || 0), 0) / queues.length).toFixed(1)
    : '0.0';
  const chartData = queues
    .slice(0, 12)
    .reverse()
    .map((q) => {
      const baseLabel = (q.queueName || q.video?.title || 'Checkout Queue').split('—')[0].replace(/\s+Queue$/i, '').trim();
      const shortDay = q.date
        ? new Date(q.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
        : '';
      return {
        name: shortDay ? `${baseLabel} (${shortDay})` : baseLabel,
        maxLength: Number(q.maxQueueLength || 0),
        avgWait: Number(q.avgWaitTimeSeconds || 0),
      };
    });

  const config = {
    title: 'Queue Analytics',
    description: 'Checkout queue wait times and lengths derived from processed CCTV footage.',
    resource: 'queue-analytics',
    entityLabel: 'Queue Analytics Record',
    api: queueAnalyticsApi,
    defaultSortBy: 'date',
    hideCreateButton: true,
    headerExtra: () => (
      <Button component={RouterLink} to="/videos" variant="outlined" startIcon={<VideocamOutlinedIcon />}>
        Analyze CCTV Video
      </Button>
    ),
    emptyValues: { videoId: '', queueName: '', avgWaitTimeSeconds: 0, maxQueueLength: 0, date: '' },
    columns: [
      { key: 'video', label: 'Video Source', render: (row) => row.video?.title || '—' },
      { key: 'queueName', label: 'Queue', sortable: true },
      { key: 'avgWaitTimeSeconds', label: 'Avg Wait (s)', sortable: true },
      { key: 'maxQueueLength', label: 'Max Length', sortable: true },
      { key: 'date', label: 'Date', sortable: true, render: (row) => formatDate(row.date) },
    ],
    formFields: [
      { name: 'videoId', label: 'Video Source', type: 'select', options: videoOptions, fullWidth: true },
      { name: 'queueName', label: 'Queue Name', type: 'text', required: true, fullWidth: true },
      { name: 'avgWaitTimeSeconds', label: 'Avg Wait Time (s)', type: 'number', min: 0 },
      { name: 'maxQueueLength', label: 'Max Queue Length', type: 'number', min: 0 },
      { name: 'date', label: 'Date', type: 'date', required: true },
    ],
    beforeSubmit: (values) => ({
      ...values,
      videoId: values.videoId || null,
      avgWaitTimeSeconds: Number(values.avgWaitTimeSeconds || 0),
      maxQueueLength: Number(values.maxQueueLength || 0),
    }),
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-gray-500 dark:text-slate-400">Peak Queue Length</p>
            <p className="text-xl font-bold mt-1">{maxQueue} people</p>
          </div>
          {maxQueue >= 4 && <Chip size="small" color="warning" label="Congestion >= 4" />}
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Average Wait Time</p>
          <p className="text-xl font-bold mt-1">{avgWait}s</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Monitored Queue Records</p>
          <p className="text-xl font-bold mt-1">{queues.length}</p>
        </div>
      </div>
      {chartData.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100 mb-3">Queue Length vs. Wait Time Trend</h2>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={chartData} margin={{ bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e5e7eb'} vertical={false} />
              <XAxis
                dataKey="name"
                interval={0}
                angle={-20}
                textAnchor="end"
                height={56}
                tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#6b7280' }}
              />
              <YAxis yAxisId="left" tick={{ fontSize: 12, fill: isDark ? '#94a3b8' : '#6b7280' }} />
              <YAxis yAxisId="right" orientation="right" unit="s" tick={{ fontSize: 12, fill: isDark ? '#94a3b8' : '#6b7280' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#1e293b' : '#fff',
                  borderColor: isDark ? '#334155' : '#e5e7eb',
                  borderRadius: 8,
                }}
              />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="maxLength"
                name="Peak Queue (people)"
                fill="#f59e0b"
                radius={[6, 6, 0, 0]}
                barSize={24}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="avgWait"
                name="Avg Wait (s)"
                stroke="#7c3aed"
                strokeWidth={2}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <ResourcePage config={config} />
    </div>
  );
}

export default QueueAnalyticsPage;
