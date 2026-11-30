/**
 * RETAILQ - Stock by Category Chart
 * Current on-hand quantity aggregated by category, from live
 * Inventory + Category records.
 */
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const COLORS = ['#4f46e5', '#6366f1', '#10b981', '#06b6d4', '#8b5cf6'];

function StockByCategoryChart({ data, isDark }) {
  const gridColor = isDark ? '#334155' : '#e5e7eb';
  const axisColor = isDark ? '#94a3b8' : '#6b7280';

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 11, fill: axisColor }}
          axisLine={{ stroke: gridColor }}
          tickLine={false}
          interval={0}
          angle={-20}
          textAnchor="end"
          height={50}
        />
        <YAxis tick={{ fontSize: 12, fill: axisColor }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            border: `1px solid ${gridColor}`,
            borderRadius: 8,
            fontSize: 13,
          }}
          formatter={(value) => [value, 'Units in Stock']}
        />
        <Bar dataKey="quantity" name="Units in Stock" radius={[6, 6, 0, 0]} barSize={28}>
          {data.map((entry, index) => (
            <Cell key={entry.categoryId} fill={COLORS[index % COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export default StockByCategoryChart;
