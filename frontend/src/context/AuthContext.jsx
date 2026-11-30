/**
 * RETAILQ - Auth Context
 * Provides global authentication state (user, role, permissions) to the
 * entire React tree, with login/logout/register actions.
 *
 * The access token is kept in memory only (api/tokenStore.js). On page
 * load the session is restored through the httpOnly refresh-token cookie
 * (POST /auth/refresh-token), so a reload keeps the user signed in without
 * ever putting a token in browser storage.
 */
import { createContext, useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import authApi from '../api/auth.api';
import { refreshSession } from '../api/axiosClient';
import { setAccessToken, clearAccessToken, purgeLegacyStoredToken } from '../api/tokenStore';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadPermissions = useCallback(async () => {
    try {
      const { data } = await authApi.getMyPermissions();
      setPermissions(data.data.permissions || []);
    } catch (err) {
      setPermissions([]);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    purgeLegacyStoredToken();
    try {
      // No in-memory token after a reload: ask the server to mint one from
      // the httpOnly refresh cookie. Rejects (401) when there is no session.
      const { user: sessionUser } = await refreshSession();
      setUser(sessionUser);
      await loadPermissions();
    } catch (err) {
      clearAccessToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadPermissions]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const login = async (credentials) => {
    const { data } = await authApi.login(credentials);
    setAccessToken(data.data.accessToken);
    setUser(data.data.user);
    await loadPermissions();
    toast.dismiss('login-error');
    toast.success('Welcome back, ' + data.data.user.fullName, { id: 'auth-welcome' });
    return data.data.user;
  };

  const register = async (payload) => {
    const { data } = await authApi.register(payload);
    toast.success('Account created successfully. Please log in.');
    return data.data;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      clearAccessToken();
      setUser(null);
      setPermissions([]);
    }
  };

  // Convenience helper for permission-aware UI, e.g.:
  // {hasPermission('users:create') && <Button>Add User</Button>}
  const hasPermission = (code) => permissions.includes(code);

  const value = {
    user,
    permissions,
    hasPermission,
    isAuthenticated: !!user,
    loading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
