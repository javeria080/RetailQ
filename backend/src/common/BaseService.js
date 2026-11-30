/**
 * RETAILQ - Base Service
 * Generic list/get/create/update/delete orchestration shared by every
 * Core Retail Management module's service layer. Wraps a repository
 * (extending BaseRepository) and applies pagination, search, filtering
 * and sorting consistently across all 16 retail modules.
 *
 * Each module's `<name>.service.js` instantiates this class with its
 * own config (entity label, searchable/filterable/sortable fields,
 * `include`, and optional hooks) and can still add bespoke business
 * logic methods alongside it, exactly like the existing UserService
 * (modules/users/user.service.js), which is untouched.
 */
const ApiError = require('./ApiError');
const { getPagination, buildPaginationMeta } = require('./utils/pagination.util');
const {
  buildSearchWhere,
  buildFilterWhere,
  buildOrderBy,
  combineWhere,
} = require('./utils/queryBuilder.util');

class BaseService {
  /**
   * @param {object} repository - instance extending BaseRepository
   * @param {object} options
   * @param {string} options.entityName - human-readable name for error messages, e.g. 'Product'
   * @param {string[]} options.searchableFields - fields eligible for `search` query param
   * @param {string[]} options.filterableFields - fields eligible for exact-match filter query params
   * @param {string[]} options.sortableFields - fields eligible for `sortBy`
   * @param {object} [options.defaultSort] - default Prisma orderBy object
   * @param {object} [options.include] - default Prisma `include` for list/get
   * @param {function} [options.mapOut] - optional transform applied to each record before returning
   * @param {function} [options.beforeCreate] - optional async (data) => data hook
   * @param {function} [options.beforeUpdate] - optional async (id, data, existing) => data hook
   * @param {function} [options.beforeDelete] - optional async (id, existing) => void hook (throw to block)
   */
  constructor(repository, options) {
    this.repository = repository;
    this.entityName = options.entityName || 'Record';
    this.searchableFields = options.searchableFields || [];
    this.filterableFields = options.filterableFields || [];
    this.sortableFields = options.sortableFields || [];
    this.defaultSort = options.defaultSort || { createdAt: 'desc' };
    this.include = options.include || undefined;
    this.mapOut = options.mapOut || ((record) => record);
    this.beforeCreate = options.beforeCreate || null;
    this.beforeUpdate = options.beforeUpdate || null;
    this.beforeDelete = options.beforeDelete || null;
    // Query filter fields backed by a Boolean column (e.g. isActive,
    // isRead) arrive as the strings 'true'/'false' over HTTP and need
    // coercing before being used in an exact-match Prisma filter.
    this.booleanFields = options.booleanFields || [];
  }

  buildWhere(query, extraWhere = {}) {
    const coercedQuery = { ...query };
    for (const field of this.booleanFields) {
      if (coercedQuery[field] === 'true') coercedQuery[field] = true;
      else if (coercedQuery[field] === 'false') coercedQuery[field] = false;
    }

    const search = buildSearchWhere(query.search, this.searchableFields);
    const filters = buildFilterWhere(coercedQuery, this.filterableFields);
    return combineWhere(extraWhere, search, filters);
  }

  async list(query, extraWhere = {}) {
    const { page, limit, skip, take } = getPagination(query);
    const where = this.buildWhere(query, extraWhere);
    const orderBy = buildOrderBy(query, this.sortableFields, this.defaultSort);

    const [records, total] = await Promise.all([
      this.repository.findMany({ where, skip, take, orderBy, include: this.include }),
      this.repository.count(where),
    ]);

    return {
      data: records.map(this.mapOut),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async getById(id) {
    const record = await this.repository.findById(id, this.include);
    if (!record) throw ApiError.notFound(`${this.entityName} not found`);
    return this.mapOut(record);
  }

  async create(data) {
    const payload = this.beforeCreate ? await this.beforeCreate(data) : data;
    const record = await this.repository.create(payload);
    return this.mapOut(record);
  }

  async update(id, data) {
    const existing = await this.repository.findById(id);
    if (!existing) throw ApiError.notFound(`${this.entityName} not found`);

    const payload = this.beforeUpdate ? await this.beforeUpdate(id, data, existing) : data;
    const updated = await this.repository.update(id, payload);
    return this.mapOut(updated);
  }

  async remove(id) {
    const existing = await this.repository.findById(id);
    if (!existing) throw ApiError.notFound(`${this.entityName} not found`);

    if (this.beforeDelete) await this.beforeDelete(id, existing);

    await this.repository.delete(id);
    return true;
  }
}

module.exports = BaseService;
