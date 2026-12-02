/**
 * RETAILQ - Centralized Axios Client
 * Handles base URL, credentials, auth header injection, and
 * automatic access-token refresh on 401 responses.
 *
 * The access token is held in memory (see tokenStore.js), not in
 * localStorage. Sessions survive a page reload because the httpOnly
 * refresh-token cookie can mint a new access token (refreshSession()).
 */
import axios from 'axios';
import ENV from '../config/env';
import { getAccessToken, setAccessToken, clearAccessToken } from './tokenStore';
import { emitDataChanged } from '../utils/appEvents';

const axiosClient = axios.create({
  baseURL: ENV.API_BASE_URL,
  withCredentials: true, // send refresh-token cookie
  headers: { 'Content-Type': 'application/json' },
});

// Refresh calls go through a bare instance (no interceptors) so a failing
// refresh can never trigger another refresh, and never deadlocks behind
// the queue below.
const refreshClient = axios.create({
  baseURL: ENV.API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

let refreshPromise = null;

/**
 * Asks the server for a new access token using the httpOnly refresh cookie
 * and stores it in memory. Concurrent callers share ONE in-flight request.
 * Resolves with { accessToken, user }; rejects if there is no valid session.
 */
export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = refreshClient
      .post('/auth/refresh-token')
      .then(({ data }) => {
        setAccessToken(data.data.accessToken);
        return data.data;
      })
      .catch((err) => {
        clearAccessToken();
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

axiosClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Endpoints where a 401 means "bad credentials / no session", not "expired
// access token" - refreshing and retrying would be wrong (and pointless).
const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh-token', '/auth/forgot-password', '/auth/reset-password'];

const SKIP_EVENT_PATHS = ['/auth/refresh-token', '/auth/login', '/auth/logout', '/chat-assistant'];

axiosClient.interceptors.response.use(
  (response) => {
    const method = String(response?.config?.method || 'get').toLowerCase();
    const url = String(response?.config?.url || '');
    if (
      ['post', 'put', 'patch', 'delete'].includes(method) &&
      !SKIP_EVENT_PATHS.some((path) => url.includes(path))
    ) {
      emitDataChanged({ method, url });
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const skipRefresh = !originalRequest || NO_REFRESH_PATHS.some((path) => originalRequest.url?.includes(path));

    if (error.response?.status === 401 && !skipRefresh && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        // Every request that hit a 401 at the same time awaits the same
        // single refresh call, then retries with the new token.
        const { accessToken } = await refreshSession();
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return axiosClient(originalRequest);
      } catch (refreshError) {
        clearAccessToken();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default axiosClient;
