/**
 * RETAILQ - Role-Based Route Guard
 * Usage: <Route element={<RoleRoute allowedRoles={['ADMIN']} />}> ...pages... </Route>
 * Renders the nested page only if the authenticated user's role is
 * permitted; otherwise redirects to the dashboard with a short notice.
 * Allowed roles normally come from routes/routeAccess.js.
 */
import { useEffect } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import toast from 'react-hot-toast';
import useAuth from '../hooks/useAuth';

function RoleRoute({ allowedRoles = [] }) {
  const { user } = useAuth();
  const denied = !!user && !allowedRoles.includes(user.role);

  useEffect(() => {
    if (denied) toast.error('You do not have access to that page.', { id: 'route-access-denied' });
  }, [denied]);

  if (!user) return <Navigate to="/login" replace />;
  if (denied) return <Navigate to="/dashboard" replace />;

  return <Outlet />;
}

export default RoleRoute;
