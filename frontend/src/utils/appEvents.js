/**
 * RETAILQ - Lightweight Cross-Page Data & Notification Event Bus
 * Fired automatically on successful mutating API calls so Header Notification
 * Bell, Dashboard KPIs, Inventory, Reports, and list views stay live.
 */
const EVENT_NAME = 'retailq:data-changed';

export function emitDataChanged(detail = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
}

export function subscribeDataChanged(callback, options = {}) {
  if (typeof window === 'undefined') return () => {};
  const { ignoreUrls = [] } = options;

  const handler = (event) => {
    const url = String(event?.detail?.url || '');
    if (ignoreUrls.some((prefix) => url.includes(prefix))) return;
    callback(event?.detail || {});
  };

  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
