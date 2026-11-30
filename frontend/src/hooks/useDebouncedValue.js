/**
 * RETAILQ - useDebouncedValue Hook
 * Returns `value` only after it has stopped changing for `delayMs`.
 * Used so typing in a search box triggers ONE request when the user
 * pauses, instead of one per keystroke.
 */
import { useEffect, useState } from 'react';

export const SEARCH_DEBOUNCE_MS = 350;

export function useDebouncedValue(value, delayMs = SEARCH_DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export default useDebouncedValue;
