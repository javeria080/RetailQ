/**
 * RETAILQ - Sidebar Navigation
 * Future modules add their nav items to `navGroups` below. Which roles can
 * see (and open) each item is NOT repeated here: it comes from
 * routes/routeAccess.js, the same map the route guards use.
 *
 * Responsive: on large screens (Tailwind `lg`, 1024px+) it is a fixed
 * left column; below that it becomes a slide-in MUI Drawer that
 * MainLayout opens from a hamburger button.
 */
import { NavLink } from 'react-router-dom';
import { Drawer, useMediaQuery } from '@mui/material';
import useAuth from '../../hooks/useAuth';
import Logo from './Logo.jsx';
import { rolesForRoute } from '../../routes/routeAccess.js';
import { ROLE_LABELS } from '../../utils/constants';

import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import WarehouseOutlinedIcon from '@mui/icons-material/WarehouseOutlined';
import PointOfSaleOutlinedIcon from '@mui/icons-material/PointOfSaleOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined';
import ShowChartOutlinedIcon from '@mui/icons-material/ShowChartOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import GpsFixedOutlinedIcon from '@mui/icons-material/GpsFixedOutlined';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';

const navGroups = [
  {
    label: null,
    items: [{ label: 'Dashboard', path: '/dashboard', icon: DashboardOutlinedIcon }],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Categories', path: '/categories', icon: CategoryOutlinedIcon },
      { label: 'Products', path: '/products', icon: Inventory2OutlinedIcon },
      { label: 'Suppliers', path: '/suppliers', icon: LocalShippingOutlinedIcon },
      { label: 'Inventory', path: '/inventory', icon: WarehouseOutlinedIcon },
    ],
  },
  {
    label: 'Sales',
    items: [
      { label: 'Sales', path: '/sales', icon: PointOfSaleOutlinedIcon },
      { label: 'Sale Items', path: '/sale-items', icon: ReceiptLongOutlinedIcon },
      { label: 'Customers', path: '/customers', icon: PeopleAltOutlinedIcon },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { label: 'AI Insights', path: '/ai-insights', icon: AutoAwesomeOutlinedIcon },
      { label: 'Business Insights', path: '/business-insights', icon: LightbulbOutlinedIcon },
      { label: 'Forecasts', path: '/forecasts', icon: ShowChartOutlinedIcon },
      { label: 'Reports', path: '/reports', icon: AssessmentOutlinedIcon },
      { label: 'Notifications', path: '/notifications', icon: NotificationsOutlinedIcon },
    ],
  },
  {
    label: 'CCTV Analytics',
    items: [
      { label: 'Videos', path: '/videos', icon: VideocamOutlinedIcon },
      { label: 'Visitor Analytics', path: '/visitor-analytics', icon: GroupOutlinedIcon },
      { label: 'Heatmap Analytics', path: '/heatmap-analytics', icon: MapOutlinedIcon },
      { label: 'Queue Analytics', path: '/queue-analytics', icon: ScheduleOutlinedIcon },
      { label: 'Tracking Analytics', path: '/tracking-analytics', icon: GpsFixedOutlinedIcon },
    ],
  },
  {
    label: 'Data Management',
    items: [{ label: 'Sales Import Center', path: '/imports', icon: CloudUploadOutlinedIcon }],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users & Roles', path: '/users', icon: ManageAccountsOutlinedIcon },
      { label: 'Audit Log', path: '/audit-logs', icon: HistoryOutlinedIcon },
    ],
  },
];

/** The visual sidebar (logo, role-filtered links, profile card). Shared by the desktop column and the mobile drawer. */
function SidebarContent({ onNavigate }) {
  const { user, logout } = useAuth();
  const initial = user?.fullName?.charAt(0)?.toUpperCase() || '?';

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="h-16 flex items-center px-5 border-b border-gray-100 dark:border-slate-700 shrink-0">
        <Logo size="sm" showTagline />
      </div>

      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => rolesForRoute(item.path).includes(user?.role));
          if (!visibleItems.length) return null;

          return (
            <div key={group.label || 'root'}>
              {group.label && (
                <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-slate-500">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition ${
                        isActive
                          ? 'bg-primary-gradient text-white shadow-sm shadow-primary-900/10'
                          : 'text-gray-600 hover:bg-primary-50 dark:text-slate-300 dark:hover:bg-slate-700/60'
                      }`
                    }
                  >
                    <item.icon sx={{ fontSize: 19 }} />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-gray-100 dark:border-slate-700">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <div className="w-9 h-9 shrink-0 rounded-full bg-primary-gradient text-white flex items-center justify-center font-semibold text-sm">
            {initial}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800 dark:text-slate-100 truncate">{user?.fullName}</p>
            <p className="text-xs text-gray-400 dark:text-slate-500 truncate">{ROLE_LABELS[user?.role] || user?.role}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full mt-1 flex items-center gap-2 px-2 py-2 rounded-lg text-sm text-gray-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400 transition"
        >
          <LogoutOutlinedIcon sx={{ fontSize: 18 }} />
          Sign out
        </button>
      </div>
    </div>
  );
}

// Matches Tailwind's `lg` breakpoint, where the fixed column takes over from the drawer.
const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * @param {boolean}  mobileOpen   whether the small-screen drawer is open
 * @param {Function} onMobileClose called to close the drawer (backdrop click, Esc, or picking a link)
 */
function Sidebar({ mobileOpen = false, onMobileClose = () => {} }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY, { noSsr: true });

  if (isDesktop) {
    return (
      <aside className="w-64 shrink-0 flex flex-col bg-white dark:bg-slate-800 border-r border-gray-200 dark:border-slate-700 transition-colors">
        <SidebarContent />
      </aside>
    );
  }

  return (
    <Drawer
      open={mobileOpen}
      onClose={onMobileClose}
      ModalProps={{ keepMounted: false }}
      PaperProps={{ className: 'w-64 max-w-[85vw] !bg-white dark:!bg-slate-800 !bg-none' }}
    >
      <SidebarContent onNavigate={onMobileClose} />
    </Drawer>
  );
}

export default Sidebar;
