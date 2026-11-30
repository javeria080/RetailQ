/**
 * RETAILQ - fetchAllPages Helper
 * The Business Intelligence Dashboard computes trends and rankings
 * (Sales Trends, Top Selling Products, Top Categories, Inventory
 * Trends...) by aggregating records from the *existing* paginated
 * list endpoints client-side — no new backend endpoints are added.
 * This walks a list API across pages up to a safety cap, since every
 * list endpoint caps `limit` at 100 (see backend pagination.util.js).
 */
export async function fetchAllPages(listFn, params = {}, { maxPages = 10, pageSize = 100 } = {}) {
  const all = [];
  let page = 1;
  let totalPages = 1;

  do {
    // eslint-disable-next-line no-await-in-loop
    const { data } = await listFn({ ...params, page, limit: pageSize });
    all.push(...(data.data || []));
    totalPages = data.meta?.totalPages || 1;
    page += 1;
  } while (page <= totalPages && page <= maxPages);

  return all;
}

export default fetchAllPages;
