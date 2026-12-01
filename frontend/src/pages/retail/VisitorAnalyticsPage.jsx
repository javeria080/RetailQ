/**
 * RETAILQ - Visitor Analytics Page
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@mui/material';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { visitorAnalyticsApi, videosApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import { formatDate } from '../../utils/retailConstants';

function VisitorAnalyticsPage() {
  const { isDark } = useThemeMode();
  const { options: videoOptions } = useSelectOptions(videosApi.list, { labelKey: 'title' });
  const [summaryRows, setSummaryRows] = useState([]);

  useEffect(() => {
    visitorAnalyticsApi.list({ limit: 50 }).then((r) => setSummaryRows(r.data?.data || [])).catch(() => {});
  }, []);

  const totalVisitors = summaryRows.reduce((s, r) => s + Number(r.totalVisitors || 0), 0);
  const avgDwell = summaryRows.length
    ? (summaryRows.reduce((s, r) => s + Number(r.avgDwellTimeSeconds || 0), 0) / summaryRows.length).toFixed(1)
    : '0.0';
  const chartData = summaryRows
    .slice(0, 12)
    .reverse()
    .map((r) => {
      const sourceLabel = (r.video?.cameraLocation || r.video?.title || 'CCTV').split('—')[0].trim();
      const shortDay = r.date
        ? new Date(r.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
        : '';
      return {
        name: shortDay ? `${sourceLabel} (${shortDay})` : sourceLabel,
        visitors: Number(r.totalVisitors || 0),
        dwell: Number(r.avgDwellTimeSeconds || 0),
      };
    });

  const config = {
    title: 'Visitor Analytics',
    description: 'Foot traffic counts and dwell time derived from real CCTV video analysis.',
    resource: 'visitor-analytics',
    entityLabel: 'Visitor Analytics Record',
    api: visitorAnalyticsApi,
    defaultSortBy: 'date',
    hideCreateButton: true,
    headerExtra: () => (
      <Button component={RouterLink} to="/videos" variant="outlined" startIcon={<VideocamOutlinedIcon />}>
        Analyze CCTV Video
      </Button>
    ),
    emptyValues: {
      videoId: '',
      date: '',
      totalVisitors: 0,
      newVisitors: 0,
      returningVisitors: 0,
      avgDwellTimeSeconds: 0,
    },
    columns: [
      { key: 'video', label: 'Video Source', render: (row) => row.video?.title || '—' },
      { key: 'date', label: 'Date', sortable: true, render: (row) => formatDate(row.date) },
      { key: 'totalVisitors', label: 'Total Visitors', sortable: true },
      { key: 'newVisitors', label: 'New' },
      { key: 'returningVisitors', label: 'Returning' },
      { key: 'avgDwellTimeSeconds', label: 'Avg Dwell (s)' },
    ],
    formFields: [
      { name: 'videoId', label: 'Video Source', type: 'select', options: videoOptions, fullWidth: true },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'totalVisitors', label: 'Total Visitors', type: 'number', min: 0 },
      { name: 'newVisitors', label: 'New Visitors', type: 'number', min: 0 },
      { name: 'returningVisitors', label: 'Returning Visitors', type: 'number', min: 0 },
      { name: 'avgDwellTimeSeconds', label: 'Avg Dwell Time (s)', type: 'number', min: 0 },
    ],
    beforeSubmit: (values) => ({
      ...values,
      videoId: values.videoId || null,
      totalVisitors: Number(values.totalVisitors || 0),
      newVisitors: Number(values.newVisitors || 0),
      returningVisitors: Number(values.returningVisitors || 0),
      avgDwellTimeSeconds: Number(values.avgDwellTimeSeconds || 0),
    }),
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Recorded Visitor Count</p>
          <p className="text-xl font-bold mt-1">{totalVisitors}</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Average Dwell Time</p>
          <p className="text-xl font-bold mt-1">{avgDwell}s</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400">Analyzed Camera Sessions</p>
          <p className="text-xl font-bold mt-1">{summaryRows.length}</p>
        </div>
      </div>
      {chartData.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100 mb-3">Visitor Count vs. Avg Dwell Time</h2>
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
                dataKey="visitors"
                name="Visitors"
                fill="#7c3aed"
                radius={[6, 6, 0, 0]}
                barSize={24}
                isAnimationActive={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="dwell"
                name="Avg Dwell (s)"
                stroke="#10b981"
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

export default VisitorAnalyticsPage;
