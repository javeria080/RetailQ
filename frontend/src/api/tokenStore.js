/**
 * RETAILQ - In-Memory Access Token Store
 * The short-lived access token lives ONLY in this module's memory. It is
 * never written to localStorage / sessionStorage, so an XSS bug cannot
 * simply read it out of browser storage (the refresh token is already an
 * httpOnly cookie the page's JavaScript cannot see).
 *
 * Trade-off: the token is gone on a full page reload. AuthContext restores
 * the session on load by calling the cookie-backed /auth/refresh-token
 * endpoint, so the user stays signed in.
 */
let accessToken = null;

export const getAccessToken = () => accessToken;

export const setAccessToken = (token) => {
  accessToken = token || null;
};

export const clearAccessToken = () => {
  accessToken = null;
};

/**
 * Earlier versions kept the token in localStorage. Remove any leftover copy
 * so an existing browser doesn't keep an XSS-readable token around.
 */
export const LEGACY_STORAGE_KEY = 'retailq_access_token';

export const purgeLegacyStoredToken = () => {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch (err) {
    // Storage may be unavailable (privacy mode); nothing to clean up then.
  }
};
