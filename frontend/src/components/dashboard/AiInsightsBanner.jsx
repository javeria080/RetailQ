/**
 * RETAILQ - AI Insights Banner
 * The dashboard's gradient "AI Insights" preview card - shows the
 * most recent Business Insight records (real database rows, same
 * data source as pages/retail/BusinessInsightsPage.jsx and the "AI
 * Business Insights" tab on the AI Insights page). Purely a
 * presentational summary; the full list lives at /business-insights.
 */
import { Link as RouterLink } from 'react-router-dom';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import { Skeleton } from '@mui/material';
import { formatDateTime } from '../../utils/retailConstants';

const TYPE_ICON = {
  SALES_TREND: TrendingUpOutlinedIcon,
  INVENTORY_ALERT: WarningAmberOutlinedIcon,
  CUSTOMER_BEHAVIOR: InsightsOutlinedIcon,
  REVENUE_ANALYSIS: TrendingUpOutlinedIcon,
  PRODUCT_PERFORMANCE: InsightsOutlinedIcon,
};

function AiInsightsBanner({ insights, loading, lastUpdated }) {
  return (
    <div className="rounded-2xl bg-primary-gradient p-5 sm:p-6 text-white relative overflow-hidden">
      <div className="pointer-events-none absolute -top-10 -right-10 w-56 h-56 rounded-full bg-white/10 blur-2xl" />

      <div className="flex items-center justify-between mb-4 relative z-10">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
            <AutoAwesomeIcon sx={{ fontSize: 18 }} />
          </span>
          <h3 className="font-semibold">AI Insights</h3>
        </div>
        {lastUpdated && <span className="text-xs text-primary-100/80">Updated {formatDateTime(lastUpdated)}</span>}
      </div>

      <div className="space-y-2 relative z-10">
        {loading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((n) => (
              <Skeleton
                key={n}
                variant="rounded"
                height={42}
                sx={{ bgcolor: 'rgba(255,255,255,0.14)', borderRadius: 2.5 }}
              />
            ))}
          </div>
        ) : insights.length === 0 ? (
          <p className="text-sm text-primary-100/90 py-4">
            No insights generated yet.{' '}
            <RouterLink to="/ai-insights" className="underline">
              Generate some
            </RouterLink>{' '}
            from real sales &amp; inventory data.
          </p>
        ) : (
          insights.map((insight) => {
            const Icon = TYPE_ICON[insight.type] || InsightsOutlinedIcon;
            return (
              <div key={insight.id} className="flex items-start gap-2.5 bg-white/10 rounded-xl px-3.5 py-2.5">
                <Icon sx={{ fontSize: 18 }} className="mt-0.5 shrink-0" />
                <p className="text-sm text-white/95 leading-snug">{insight.description}</p>
              </div>
            );
          })
        )}
      </div>

      <RouterLink
        to="/ai-insights"
        className="inline-block mt-4 text-xs font-medium text-primary-100 hover:text-white underline relative z-10"
      >
        View all AI Insights →
      </RouterLink>
    </div>
  );
}

export default AiInsightsBanner;
