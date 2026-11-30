/**
 * RETAILQ - Inventory Trends Chart
 * Daily stock movement: units sold (outflow, from live Sale line
 * items) vs units restocked (inflow, from completed INVENTORY import
 * batches). When the viewer can't see import logs (e.g. CASHIER),
 * `showInflow` is false and this renders the outflow bars alone.
 */
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

function InventoryTrendChart({ data, isDark, showInflow }) {
  const gridColor = isDark ? '#334155' : '#e5e7eb';
  const axisColor = isDark ? '#94a3b8' : '#6b7280';

  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: axisColor }} axisLine={{ stroke: gridColor }} tickLine={false} />
        <YAxis tick={{ fontSize: 12, fill: axisColor }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            border: `1px solid ${gridColor}`,
            borderRadius: 8,
            fontSize: 13,
          }}
        />
        <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: isDark ? '#cbd5e1' : '#374151' }}>{v}</span>} />
        <Bar dataKey="unitsSold" name="Units Sold" fill="#f59e0b" radius={[4, 4, 0, 0]} barSize={14} />
        {showInflow && (
          <Line type="monotone" dataKey="unitsRestocked" name="Units Restocked" stroke="#10b981" strokeWidth={2} dot={false} />
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export default InventoryTrendChart;
