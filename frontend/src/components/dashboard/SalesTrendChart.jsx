/**
 * RETAILQ - Sales Trends Chart
 * Interactive dual-metric (revenue + order count) chart over the
 * selected date range, computed from live Sale records. Clicking a
 * legend entry toggles that series — genuine chart interactivity, not
 * just tooltips.
 */
import { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { formatCurrency } from '../../utils/retailConstants';

function SalesTrendChart({ data, isDark }) {
  const [hidden, setHidden] = useState({});

  const gridColor = isDark ? '#334155' : '#e5e7eb';
  const axisColor = isDark ? '#94a3b8' : '#6b7280';

  const toggle = (dataKey) => setHidden((prev) => ({ ...prev, [dataKey]: !prev[dataKey] }));

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.35} />
            <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: axisColor }} axisLine={{ stroke: gridColor }} tickLine={false} />
        <YAxis
          yAxisId="revenue"
          tick={{ fontSize: 12, fill: axisColor }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => `${Math.round(v / 1000)}k`}
        />
        <YAxis yAxisId="orders" orientation="right" tick={{ fontSize: 12, fill: axisColor }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            border: `1px solid ${gridColor}`,
            borderRadius: 8,
            fontSize: 13,
          }}
          labelStyle={{ color: isDark ? '#e2e8f0' : '#1f2937' }}
          formatter={(value, name, item) =>
            item?.dataKey === 'revenue' || name === 'Revenue'
              ? [formatCurrency(value), 'Revenue']
              : [value, 'Orders']
          }
        />
        <Legend
          onClick={(e) => toggle(e.dataKey)}
          wrapperStyle={{ fontSize: 13, cursor: 'pointer' }}
          formatter={(value) => <span style={{ color: isDark ? '#cbd5e1' : '#374151' }}>{value}</span>}
        />
        <Area
          yAxisId="revenue"
          type="monotone"
          dataKey="revenue"
          name="Revenue"
          stroke="#7c3aed"
          fill="url(#revenueFill)"
          strokeWidth={2}
          hide={!!hidden.revenue}
        />
        <Line
          yAxisId="orders"
          type="monotone"
          dataKey="orders"
          name="Orders"
          stroke="#10b981"
          strokeWidth={2}
          dot={false}
          hide={!!hidden.orders}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export default SalesTrendChart;
