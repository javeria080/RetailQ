import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { formatCurrency } from '../../utils/retailConstants';

function PeakHoursChart({ data = [], isDark = false }) {
  const axisTick = { fontSize: 11, fill: isDark ? '#94a3b8' : '#6b7280' };
  const gridStroke = isDark ? '#334155' : '#e5e7eb';

  return (
    <ResponsiveContainer width="100%" height={270}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
        <XAxis dataKey="label" tick={axisTick} interval={2} />
        <YAxis
          yAxisId="left"
          tick={axisTick}
          width={60}
          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
        />
        <YAxis yAxisId="right" orientation="right" tick={axisTick} width={40} allowDecimals={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            borderColor: gridStroke,
            borderRadius: 10,
            fontSize: 12,
          }}
          formatter={(value, name) =>
            name === 'Sales Revenue' ? formatCurrency(value) : [`${value} visitors`, 'Footfall']
          }
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar
          yAxisId="left"
          dataKey="salesRevenue"
          name="Sales Revenue"
          fill="#7c3aed"
          radius={[4, 4, 0, 0]}
          barSize={14}
          isAnimationActive={false}
        />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="footfall"
          name="Visitor Footfall"
          stroke="#10b981"
          strokeWidth={2}
          dot={{ r: 2.5 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export default PeakHoursChart;
