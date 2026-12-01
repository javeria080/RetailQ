/**
 * RETAILQ - BI Dashboard KPI Card
 */
import { Skeleton, LinearProgress } from '@mui/material';

const ACCENTS = {
  purple: {
    icon: 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-500/10',
    tint: 'bg-primary-50/70 dark:bg-primary-500/10 border-primary-100 dark:border-primary-500/20',
  },
  blue: {
    icon: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10',
    tint: 'bg-sky-50/70 dark:bg-sky-500/10 border-sky-100 dark:border-sky-500/20',
  },
  green: {
    icon: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10',
    tint: 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20',
  },
  amber: {
    icon: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10',
    tint: 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-100 dark:border-amber-500/20',
  },
  red: {
    icon: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10',
    tint: 'bg-red-50/70 dark:bg-red-500/10 border-red-100 dark:border-red-500/20',
  },
  slate: {
    icon: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700/40',
    tint: 'bg-slate-50 dark:bg-slate-700/30 border-slate-200 dark:border-slate-600/40',
  },
};

function KpiCard({ icon: Icon, label, value, sub, accent = 'purple', loading, tinted = false, progress }) {
  const palette = ACCENTS[accent] || ACCENTS.purple;

  return (
    <div
      className={`min-w-0 h-full flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-colors ${
        tinted
          ? palette.tint
          : 'bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-sm text-gray-500 dark:text-slate-400 truncate">{label}</p>
        {Icon && (
          <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${palette.icon}`}>
            <Icon fontSize="small" />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton variant="text" width="70%" height={36} />
      ) : (
        <p className="text-xl xl:text-2xl font-bold text-gray-900 dark:text-slate-100 truncate">{value}</p>
      )}
      {sub && !loading && <p className="text-xs text-gray-400 dark:text-slate-500 mt-1 truncate">{sub}</p>}
      {typeof progress === 'number' && !loading && (
        <LinearProgress
          variant="determinate"
          value={Math.min(100, Math.max(0, progress))}
          sx={{
            mt: 1.5,
            height: 6,
            borderRadius: 999,
            bgcolor: 'action.hover',
            '& .MuiLinearProgress-bar': { borderRadius: 999 },
          }}
          color={accent === 'red' ? 'error' : accent === 'amber' ? 'warning' : accent === 'green' ? 'success' : 'primary'}
        />
      )}
    </div>
  );
}

export default KpiCard;
