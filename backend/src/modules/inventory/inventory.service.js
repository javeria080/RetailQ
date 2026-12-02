/**
 * RETAILQ - Inventory Service
 * Business logic for inventory management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 *
 * `update()` additionally raises a low-stock notification when a manual
 * edit pushes the quantity across the record's reorder level (stock
 * consumed by sales is handled in sales.service.js).
 */
const BaseService = require('../../common/BaseService');
const { prisma } = require('../../config/db');
const { getPagination, buildPaginationMeta } = require('../../common/utils/pagination.util');
const repository = require('./inventory.repository');
const inventoryAlerts = require('./inventory.alerts');

const inventoryService = new BaseService(repository, {
  entityName: 'Inventory',
  searchableFields: ['location'],
  filterableFields: ['productId'],
  sortableFields: ['quantity', 'reorderLevel', 'createdAt', 'updatedAt'],
  include: { product: { include: { category: { select: { id: true, name: true } } } } },
});

const baseBuildWhere = inventoryService.buildWhere.bind(inventoryService);
inventoryService.buildWhere = function buildInventoryWhere(query, extraWhere = {}) {
  const baseWhere = baseBuildWhere({ ...query, search: undefined }, extraWhere);
  const term = query?.search ? String(query.search).trim() : '';
  if (!term) return baseWhere;
  const searchOr = {
    OR: [
      { location: { contains: term } },
      { product: { name: { contains: term } } },
      { product: { sku: { contains: term } } },
    ],
  };
  return Object.keys(baseWhere).length ? { AND: [baseWhere, searchOr] } : searchOr;
};

const baseCreate = inventoryService.create.bind(inventoryService);
const baseUpdate = inventoryService.update.bind(inventoryService);

inventoryService.create = async (data, actorId = null) => {
  const created = await baseCreate(data);
  if (created && created.quantity > 0 && prisma.inventoryMovement?.create) {
    await prisma.inventoryMovement.create({
      data: {
        productId: created.productId,
        type: 'RESTOCK',
        quantityDelta: created.quantity,
        previousQuantity: 0,
        newQuantity: created.quantity,
        referenceId: created.id,
        reason: 'Initial inventory record',
        createdById: actorId,
      },
    });
  }
  return created;
};

inventoryService.update = async (id, data, actorId = null) => {
  const before = await repository.findById(id);
  const updated = await baseUpdate(id, data);

  if (before && updated) {
    const delta = updated.quantity - before.quantity;
    if (delta !== 0 && prisma.inventoryMovement?.create) {
      await prisma.inventoryMovement.create({
        data: {
          productId: updated.productId,
          type: delta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
          quantityDelta: delta,
          previousQuantity: before.quantity,
          newQuantity: updated.quantity,
          referenceId: updated.id,
          reason: delta > 0 ? 'Manual restock adjustment' : 'Manual stock adjustment',
          createdById: actorId,
        },
      });
    }

    if (delta < 0) {
      await inventoryAlerts.notifyLowStockCrossings([
        {
          productId: updated.productId,
          before: before.quantity,
          after: updated.quantity,
          reorderLevel: updated.reorderLevel,
        },
      ]);
    } else if (updated.quantity > updated.reorderLevel && typeof inventoryAlerts.resolveRestockAlerts === 'function') {
      await inventoryAlerts.resolveRestockAlerts([
        {
          productId: updated.productId,
          previousQuantity: before.quantity,
          newQuantity: updated.quantity,
          reorderLevel: updated.reorderLevel,
        },
      ]);
      if (typeof inventoryAlerts.notifyOverstockIfNeeded === 'function') {
        await inventoryAlerts.notifyOverstockIfNeeded({
          productId: updated.productId,
          before: before.quantity,
          after: updated.quantity,
          reorderLevel: updated.reorderLevel,
          reorderQuantity: updated.reorderQuantity,
        });
      }
    }
  }

  return updated;
};

inventoryService.listMovements = async (query = {}) => {
  const { page, limit, skip, take } = getPagination(query);
  const where = {};
  if (query.productId) where.productId = query.productId;
  if (query.type) where.type = query.type;

  const [movements, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { product: { select: { id: true, name: true, sku: true } } },
    }),
    prisma.inventoryMovement.count({ where }),
  ]);

  return { data: movements, meta: buildPaginationMeta(total, page, limit) };
};

module.exports = inventoryService;
