/**
 * RETAILQ - AI Sales Forecast Chart
 * Renders the predicted daily revenue curve (ai-service Sales
 * Forecasting: Prophet + XGBoost ensemble, see
 * ai-service/app/ml/sales_forecasting.py) with a shaded confidence
 * band derived from each day's confidenceScore.
 */
import { ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { formatCurrency } from '../../utils/retailConstants';

function SalesForecastChart({ data, isDark }) {
  const gridColor = isDark ? '#334155' : '#e5e7eb';
  const axisColor = isDark ? '#94a3b8' : '#6b7280';

  const chartData = (data || []).map((row) => {
    const lo = row.lowerBound != null ? Number(row.lowerBound) : null;
    const hi = row.upperBound != null ? Number(row.upperBound) : null;
    return {
      ...row,
      confidenceBand: lo != null && hi != null && Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : undefined,
    };
  });
  const hasConfidenceBand = chartData.some((row) => Array.isArray(row.confidenceBand));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.35} />
            <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: axisColor }} axisLine={{ stroke: gridColor }} tickLine={false} />
        <YAxis
          tick={{ fontSize: 12, fill: axisColor }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => `${Math.round(v / 1000)}k`}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: isDark ? '#1e293b' : '#ffffff',
            border: `1px solid ${gridColor}`,
            borderRadius: 8,
            fontSize: 13,
          }}
          labelStyle={{ color: isDark ? '#e2e8f0' : '#1f2937' }}
          formatter={(value, _name, item) => {
            if (item?.dataKey === 'confidenceBand' && Array.isArray(value)) {
              return [`${formatCurrency(value[0])} – ${formatCurrency(value[1])}`, '80% Confidence Band'];
            }
            const confidence = item?.payload?.confidenceScore;
            const suffix = confidence != null ? ` · Confidence ${Math.round(Number(confidence) * (Number(confidence) <= 1 ? 100 : 1))}%` : '';
            return [`${formatCurrency(value)}${suffix}`, 'Predicted Revenue'];
          }}
        />
        {hasConfidenceBand && (
          <Area
            type="monotone"
            dataKey="confidenceBand"
            name="80% Confidence Band"
            stroke="none"
            fill="#7c3aed"
            fillOpacity={isDark ? 0.18 : 0.12}
            isAnimationActive={false}
          />
        )}
        <Area
          type="monotone"
          dataKey="predictedValue"
          name="Predicted Revenue"
          stroke="#7c3aed"
          fill="url(#forecastFill)"
          strokeWidth={2}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export default SalesForecastChart;
