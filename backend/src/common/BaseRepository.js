/**
 * RETAILQ - Base Repository
 * Generic Prisma CRUD used as the foundation for every Core Retail
 * Management module's repository (Category, Product, Supplier,
 * Customer, Inventory, Sale, SaleItem, BusinessInsight, Forecast,
 * Notification, Report, Video, VisitorAnalytics, HeatmapAnalytics,
 * QueueAnalytics, TrackingAnalytics).
 *
 * Each module still gets its own `<name>.repository.js` file that
 * instantiates/extends this class (Repository Pattern), so business
 * modules can add model-specific query methods on top without
 * duplicating the common findMany/count/create/update/delete logic.
 *
 * This mirrors the existing UserRepository (modules/users/user.repository.js)
 * hand-written for Phase 1 — that module is untouched.
 */
const { prisma } = require('../config/db');

class BaseRepository {
  /**
   * @param {string} modelName - Prisma client model accessor, e.g. 'product'
   */
  constructor(modelName) {
    if (!prisma[modelName]) {
      throw new Error(`BaseRepository: unknown Prisma model "${modelName}"`);
    }
    this.modelName = modelName;
    this.model = prisma[modelName];
  }

  async findMany({ where, skip, take, orderBy, include } = {}) {
    return this.model.findMany({ where, skip, take, orderBy, include });
  }

  async count(where = {}) {
    return this.model.count({ where });
  }

  async findById(id, include) {
    return this.model.findUnique({ where: { id }, include });
  }

  async findOne(where, include) {
    return this.model.findFirst({ where, include });
  }

  async create(data) {
    return this.model.create({ data });
  }

  async update(id, data) {
    return this.model.update({ where: { id }, data });
  }

  async delete(id) {
    return this.model.delete({ where: { id } });
  }
}

module.exports = BaseRepository;
