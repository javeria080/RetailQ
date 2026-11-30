/**
 * RETAILQ - Route Access Map
 * The ONE place that says which roles may open which page. Both consumers
 * read from here, so they can never disagree:
 *   - components/common/Sidebar.jsx  hides links the user can't open
 *   - routes/AppRoutes.jsx           wraps each page in <RoleRoute> so
 *                                    typing a restricted URL redirects
 *                                    cleanly instead of rendering a broken
 *                                    page full of 403 toasts
 *
 * (The backend still enforces its own RBAC on every API call - this is
 * about a clean UX, not the security boundary.)
 */
import { ROLES } from '../utils/constants';

export const ALL_ROLES = Object.freeze([ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER]);
export const MANAGEMENT_ROLES = Object.freeze([ROLES.ADMIN, ROLES.MANAGER]);
export const ADMIN_ONLY = Object.freeze([ROLES.ADMIN]);

export const ROUTE_ROLES = Object.freeze({
  '/dashboard': ALL_ROLES,

  '/categories': MANAGEMENT_ROLES,
  '/products': ALL_ROLES,
  '/suppliers': MANAGEMENT_ROLES,
  '/inventory': ALL_ROLES,

  '/sales': ALL_ROLES,
  '/sale-items': MANAGEMENT_ROLES,
  '/customers': ALL_ROLES,

  '/ai-insights': MANAGEMENT_ROLES,
  '/business-insights': MANAGEMENT_ROLES,
  '/forecasts': MANAGEMENT_ROLES,
  '/reports': MANAGEMENT_ROLES,
  '/notifications': ALL_ROLES,

  '/videos': MANAGEMENT_ROLES,
  '/visitor-analytics': MANAGEMENT_ROLES,
  '/heatmap-analytics': MANAGEMENT_ROLES,
  '/queue-analytics': MANAGEMENT_ROLES,
  '/tracking-analytics': MANAGEMENT_ROLES,

  '/imports': MANAGEMENT_ROLES,

  '/users': ADMIN_ONLY,
  '/audit-logs': ADMIN_ONLY,
});

/** Roles allowed on `path`; an unlisted path is allowed for nobody (safe default). */
export const rolesForRoute = (path) => ROUTE_ROLES[path] || [];
