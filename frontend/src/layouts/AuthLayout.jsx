/**
 * RETAILQ - Auth Layout
 * Split-screen layout for Login / Forgot Password / Reset Password:
 * a purple "AI Vision" hero panel on the left (hidden on small
 * screens), and the page-specific form content (via <Outlet/>) on
 * a plain white panel on the right.
 */
import { Outlet } from 'react-router-dom';
import { IconButton, Tooltip } from '@mui/material';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import Logo from '../components/common/Logo.jsx';
import { useThemeMode } from '../context/ThemeModeContext.jsx';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import ShowChartOutlinedIcon from '@mui/icons-material/ShowChartOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import GpsFixedOutlinedIcon from '@mui/icons-material/GpsFixedOutlined';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';

const FEATURE_PILLS = [
  { icon: VisibilityOutlinedIcon, label: 'Real-time visitor detection' },
  { icon: ShowChartOutlinedIcon, label: 'Sales demand forecast' },
  { icon: ScheduleOutlinedIcon, label: 'Dwell time analytics' },
  { icon: MapOutlinedIcon, label: 'Store heatmap' },
  { icon: GpsFixedOutlinedIcon, label: 'Product placement AI' },
];

function AuthLayout() {
  const { isDark, toggleMode } = useThemeMode();

  return (
    <div className="min-h-screen flex flex-col lg:grid lg:grid-cols-[46%_54%] bg-white dark:bg-slate-900">
      {/* Hero panel */}
      <div className="hidden lg:flex lg:min-h-screen relative overflow-hidden bg-hero-gradient text-white flex-col justify-between p-10 xl:p-12">
        {/* Decorative ambient glow, standing in for the store-footage backdrop */}
        <div className="pointer-events-none absolute inset-0 opacity-70">
          <div className="absolute -top-24 -right-16 w-96 h-96 rounded-full bg-primary-400/30 blur-3xl" />
          <div className="absolute bottom-10 -left-20 w-80 h-80 rounded-full bg-fuchsia-400/20 blur-3xl" />
          <div className="absolute top-1/3 left-1/3 w-64 h-64 rounded-full bg-white/10 blur-3xl" />
        </div>

        <div className="relative z-10">
          <Logo variant="light" />

          <div className="mt-14">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-primary-100 backdrop-blur-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-primary-200" />
              AI Computer Vision Platform
            </span>

            <h1 className="mt-6 text-4xl xl:text-[2.75rem] font-bold leading-tight tracking-tight">
              See what your cameras <span className="text-primary-200">already know</span>
            </h1>

            <p className="mt-4 text-primary-100/90 text-base leading-relaxed max-w-md">
              Upload your store footage and instantly unlock visitor counts, dwell times, heatmaps, and
              AI-powered product demand forecasts.
            </p>

            <div className="mt-7 flex flex-wrap gap-2">
              {FEATURE_PILLS.map((pill) => (
                <span
                  key={pill.label}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-xs text-primary-50 backdrop-blur-sm"
                >
                  <pill.icon sx={{ fontSize: 14 }} />
                  {pill.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-end gap-3">
          <div className="flex-1 rounded-2xl bg-white/10 border border-white/10 backdrop-blur-sm p-4">
            <p className="text-[11px] tracking-wide text-primary-200/90 uppercase">Forecasting &amp; Inventory</p>
            <p className="mt-1.5 text-lg font-semibold flex items-center gap-1.5">
              <TrendingUpOutlinedIcon sx={{ fontSize: 18 }} />
              Prophet + XGBoost Pipeline
            </p>
            <p className="text-xs text-primary-200/80 mt-0.5">Demand horizons, reorder alerts &amp; overstock insights</p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/10 backdrop-blur-sm p-4 text-center min-w-[116px]">
            <p className="text-[11px] tracking-wide text-primary-200/90 uppercase">Store Vision</p>
            <p className="mt-1 text-lg font-bold">CV + POS</p>
            <p className="text-xs text-primary-200/80">Unified Analytics</p>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="relative flex-1 min-w-0 min-h-screen flex flex-col justify-center items-center px-6 sm:px-10 py-12 bg-white dark:bg-slate-900">
        <div className="absolute top-4 right-4">
          <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <IconButton onClick={toggleMode} size="small" aria-label="Toggle theme">
              {isDark ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        </div>
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8">
            <Logo />
          </div>
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export default AuthLayout;
