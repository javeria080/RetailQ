/**
 * RETAILQ - Query Builder Utility
 * Shared helpers for turning list-endpoint query params (search,
 * sort, filter) into Prisma `where` / `orderBy` clauses. Used by
 * every Core Retail Management module (Categories, Products, Sales,
 * etc.) via BaseService, on top of the existing pagination.util.js.
 */

/**
 * Builds a Prisma `OR` clause that does a case-sensitive `contains`
 * search across a list of string fields.
 * (MySQL's default collation is case-insensitive, so `contains` is
 * effectively case-insensitive here without needing `mode: 'insensitive'`,
 * which the mysql provider does not support.)
 */
function buildSearchWhere(search, searchableFields = []) {
  if (!search || !searchableFields.length) return undefined;

  return {
    OR: searchableFields.map((field) => ({
      [field]: { contains: search },
    })),
  };
}

/**
 * Builds a Prisma `where` clause from an allow-listed set of exact-match
 * filter fields, e.g. { status: 'ACTIVE', categoryId: '...' }.
 */
function buildFilterWhere(query, filterableFields = []) {
  const where = {};
  for (const field of filterableFields) {
    if (query[field] !== undefined && query[field] !== '') {
      where[field] = query[field];
    }
  }
  return where;
}

/**
 * Builds a Prisma `orderBy` array from `sortBy`/`sortOrder` query params,
 * restricted to an allow-list of sortable fields to prevent arbitrary
 * column injection.
 */
function buildOrderBy(query, sortableFields = [], defaultSort = { createdAt: 'desc' }) {
  const { sortBy, sortOrder } = query;
  if (!sortBy || !sortableFields.includes(sortBy)) {
    return [defaultSort];
  }
  const order = sortOrder === 'asc' ? 'asc' : 'desc';
  return [{ [sortBy]: order }];
}

/**
 * Combines search + filters + any base `where` conditions into a single
 * Prisma `where` object using AND.
 */
function combineWhere(...clauses) {
  const valid = clauses.filter((c) => c && Object.keys(c).length > 0);
  if (!valid.length) return {};
  if (valid.length === 1) return valid[0];
  return { AND: valid };
}

module.exports = { buildSearchWhere, buildFilterWhere, buildOrderBy, combineWhere };
