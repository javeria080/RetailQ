/**
 * RETAILQ - Pagination Utility
 * Standardizes page/limit parsing and Prisma skip/take calculation
 * for use across all future list endpoints (products, sales, users, etc.)
 */
function getPagination(query, defaults = { page: 1, limit: 20, maxLimit: 100 }) {
  let page = parseInt(query.page, 10) || defaults.page;
  let limit = parseInt(query.limit, 10) || defaults.limit;

  if (page < 1) page = 1;
  if (limit < 1) limit = defaults.limit;
  if (limit > defaults.maxLimit) limit = defaults.maxLimit;

  const skip = (page - 1) * limit;

  return { page, limit, skip, take: limit };
}

function buildPaginationMeta(total, page, limit) {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1,
  };
}

module.exports = { getPagination, buildPaginationMeta };
