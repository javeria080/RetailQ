/**
 * RETAILQ - BI Dashboard Chart/Widget Card
 * Common Paper shell (title, optional subtitle/action, loading &
 * empty states) wrapping every chart/table/list widget on the
 * dashboard, so they're visually consistent and responsive.
 */
import { Button, Skeleton } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';

function ChartCard({
  title,
  subtitle,
  action,
  loading,
  error,
  onRetry,
  empty,
  emptyLabel = 'No data yet.',
  className = '',
  children,
}) {
  return (
    <div
      className={`bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 p-5 transition-colors flex flex-col ${className}`}
    >
      <div className="flex items-start justify-between mb-4 gap-2">
        <div>
          <h3 className="font-semibold text-gray-800 dark:text-slate-100">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>

      <div className="flex-1 min-h-0">
        {loading ? (
          <div className="space-y-3 py-2">
            <Skeleton variant="rounded" height={200} sx={{ borderRadius: 3 }} />
            <div className="flex gap-3">
              <Skeleton variant="text" width="35%" />
              <Skeleton variant="text" width="25%" />
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full py-8 text-center gap-2">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            {onRetry && (
              <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={onRetry}>
                Retry
              </Button>
            )}
          </div>
        ) : empty ? (
          <div className="flex items-center justify-center h-full py-10 text-sm text-gray-500 dark:text-slate-400">
            {emptyLabel}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export default ChartCard;
