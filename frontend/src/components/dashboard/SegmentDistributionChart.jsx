/**
 * RETAILQ - Customer Segment Distribution Chart (donut)
 * Segment counts come from the ai-service's RFM + KMeans Customer
 * Segmentation module (see ai-service/app/ml/customer_segmentation.py).
 */
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const SEGMENT_COLORS = {
  CHAMPIONS: '#10b981',
  LOYAL_CUSTOMERS: '#7c3aed',
  POTENTIAL_LOYALIST: '#6366f1',
  NEW_CUSTOMERS: '#06b6d4',
  AT_RISK: '#f59e0b',
  CANT_LOSE: '#f97316',
  HIBERNATING: '#64748b',
  LOST: '#ef4444',
};

function SegmentDistributionChart({ data, isDark }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie data={data} dataKey="count" nameKey="label" innerRadius={55} outerRadius={90} paddingAngle={2} strokeWidth={0}>
          {data.map((entry) => (
            <Cell key={entry.segment} fill={SEGMENT_COLORS[entry.segment] || '#94a3b8'} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            border: `1px solid ${isDark ? '#334155' : '#e5e7eb'}`,
            borderRadius: 8,
            fontSize: 13,
          }}
          formatter={(value, name) => [`${value} customers`, name]}
        />
        <Legend
          layout="vertical"
          align="right"
          verticalAlign="middle"
          iconSize={8}
          wrapperStyle={{ fontSize: 12, color: isDark ? '#cbd5e1' : '#374151' }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export default SegmentDistributionChart;
