/**
 * RETAILQ - Application Routes
 * Central route registry. Future modules (Inventory, Sales, CV,
 * Reports...) MUST register their routes here without disturbing
 * existing paths.
 */
import { Routes, Route, Navigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout.jsx';
import MainLayout from '../layouts/MainLayout.jsx';
import PrivateRoute from './PrivateRoute.jsx';
import RoleRoute from './RoleRoute.jsx';
import { rolesForRoute } from './routeAccess.js';
import Login from '../pages/auth/Login.jsx';
import ForgotPassword from '../pages/auth/ForgotPassword.jsx';
import ResetPassword from '../pages/auth/ResetPassword.jsx';
import NotFoundPage from '../pages/common/NotFoundPage.jsx';
import Dashboard from '../pages/dashboard/Dashboard.jsx';

// ---- Core Retail Management Module Pages ----
import CategoriesPage from '../pages/retail/CategoriesPage.jsx';
import SuppliersPage from '../pages/retail/SuppliersPage.jsx';
import ProductsPage from '../pages/retail/ProductsPage.jsx';
import InventoryPage from '../pages/retail/InventoryPage.jsx';
import CustomersPage from '../pages/retail/CustomersPage.jsx';
import SalesPage from '../pages/retail/SalesPage.jsx';
import SaleItemsPage from '../pages/retail/SaleItemsPage.jsx';
import BusinessInsightsPage from '../pages/retail/BusinessInsightsPage.jsx';
import ForecastsPage from '../pages/retail/ForecastsPage.jsx';
import NotificationsPage from '../pages/retail/NotificationsPage.jsx';
import ReportsPage from '../pages/retail/ReportsPage.jsx';
import VideosPage from '../pages/retail/VideosPage.jsx';
import VisitorAnalyticsPage from '../pages/retail/VisitorAnalyticsPage.jsx';
import HeatmapAnalyticsPage from '../pages/retail/HeatmapAnalyticsPage.jsx';
import QueueAnalyticsPage from '../pages/retail/QueueAnalyticsPage.jsx';
import TrackingAnalyticsPage from '../pages/retail/TrackingAnalyticsPage.jsx';

// ---- Sales Import Center Module Page ----
import ImportCenterPage from '../pages/imports/ImportCenterPage.jsx';

// ---- AI Insights Module Page ----
import AiInsightsPage from '../pages/retail/AiInsightsPage.jsx';

// ---- Admin-only Management Pages ----
import UsersPage from '../pages/retail/UsersPage.jsx';
import AuditLogsPage from '../pages/retail/AuditLogsPage.jsx';

/**
 * Every protected page, in one list. Which roles may open each path is
 * defined once in ./routeAccess.js (shared with the Sidebar), and each page
 * is wrapped in <RoleRoute> so a user typing a restricted URL is redirected
 * to the dashboard instead of seeing an empty page full of 403 toasts.
 * Future modules: add the page here AND its path to routeAccess.js.
 */
const PROTECTED_PAGES = [
  { path: '/dashboard', element: <Dashboard /> },

  // Core Retail Management Module
  { path: '/categories', element: <CategoriesPage /> },
  { path: '/suppliers', element: <SuppliersPage /> },
  { path: '/products', element: <ProductsPage /> },
  { path: '/inventory', element: <InventoryPage /> },
  { path: '/customers', element: <CustomersPage /> },
  { path: '/sales', element: <SalesPage /> },
  { path: '/sale-items', element: <SaleItemsPage /> },
  { path: '/business-insights', element: <BusinessInsightsPage /> },
  { path: '/forecasts', element: <ForecastsPage /> },
  { path: '/notifications', element: <NotificationsPage /> },
  { path: '/reports', element: <ReportsPage /> },
  { path: '/videos', element: <VideosPage /> },
  { path: '/visitor-analytics', element: <VisitorAnalyticsPage /> },
  { path: '/heatmap-analytics', element: <HeatmapAnalyticsPage /> },
  { path: '/queue-analytics', element: <QueueAnalyticsPage /> },
  { path: '/tracking-analytics', element: <TrackingAnalyticsPage /> },

  // Sales Import Center Module
  { path: '/imports', element: <ImportCenterPage /> },

  // AI Insights Module
  { path: '/ai-insights', element: <AiInsightsPage /> },

  // Administration (Admin only)
  { path: '/users', element: <UsersPage /> },
  { path: '/audit-logs', element: <AuditLogsPage /> },
];

function AppRoutes() {
  return (
    <Routes>
      {/* Public / Auth Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Route>

      {/* Protected Routes */}
      <Route element={<PrivateRoute />}>
        <Route element={<MainLayout />}>
          {PROTECTED_PAGES.map(({ path, element }) => (
            <Route key={path} element={<RoleRoute allowedRoles={rolesForRoute(path)} />}>
              <Route path={path} element={element} />
            </Route>
          ))}
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default AppRoutes;
