/**
 * RETAILQ - useRemoteOptions Hook
 * Server-side, debounced option search for large lookup lists (products,
 * customers). Instead of loading one fixed page up front - which silently
 * hides everything past the first N records - it asks the existing
 * `list({ search, limit })` endpoint for whatever the user has typed.
 *
 *   const { options, loading, setSearchTerm } = useRemoteOptions(productsApi.list, { enabled: open });
 *
 * - `enabled` lets a picker stay idle (no request) until it is opened.
 * - Responses are sequenced: if the user keeps typing, a slow earlier
 *   response can never overwrite a newer one.
 */
import { useEffect, useRef, useState } from 'react';
import { useDebouncedValue, SEARCH_DEBOUNCE_MS } from './useDebouncedValue';

export function useRemoteOptions(listFn, { limit = 20, enabled = true, debounceMs = SEARCH_DEBOUNCE_MS, extraParams } = {}) {
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedTerm = useDebouncedValue(searchTerm, debounceMs);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const latestRequest = useRef(0);

  const extraKey = JSON.stringify(extraParams || {});

  useEffect(() => {
    if (!enabled) return undefined;

    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setLoading(true);

    listFn({ limit, search: debouncedTerm.trim() || undefined, ...(extraParams || {}) })
      .then(({ data }) => {
        if (requestId === latestRequest.current) setOptions(data.data || []);
      })
      .catch(() => {
        if (requestId === latestRequest.current) setOptions([]);
      })
      .finally(() => {
        if (requestId === latestRequest.current) setLoading(false);
      });

    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTerm, enabled, limit, extraKey]);

  // While the user is still typing (term not yet debounced) the list on screen is stale.
  const searching = loading || searchTerm !== debouncedTerm;

  return { options, loading: searching, setSearchTerm };
}

export default useRemoteOptions;
