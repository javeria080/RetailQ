/**
 * RETAILQ - useSelectOptions Hook
 * Loads a small { value, label } option list from a related resource's
 * list endpoint (e.g. categories for a Product's categoryId select),
 * for use in DynamicForm 'select' fields. Fetches a generously large
 * page once on mount — these are lookup lists (categories, suppliers,
 * products, customers, videos), not paginated data grids.
 */
import { useEffect, useState } from 'react';

export function useSelectOptions(apiListFn, { labelKey = 'name', valueKey = 'id', extraParams = {} } = {}) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiListFn({ limit: 100, ...extraParams })
      .then(({ data }) => {
        if (!mounted) return;
        const list = data.data || [];
        setOptions(
          list.map((item) => ({
            value: item[valueKey],
            label: typeof labelKey === 'function' ? labelKey(item) : item[labelKey],
          }))
        );
      })
      .catch(() => {
        if (mounted) setOptions([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { options, loading };
}

export default useSelectOptions;
