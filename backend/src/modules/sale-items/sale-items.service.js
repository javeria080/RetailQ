/**
 * RETAILQ - SaleItem Service
 * CRUD for individual sale line items via BaseService, with a hook
 * that always recomputes `subtotal` server-side from
 * quantity/unitPrice/discount so it can never drift from the client.
 */
const BaseService = require('../../common/BaseService');
const ApiError = require('../../common/ApiError');
const { prisma } = require('../../config/db');
const repository = require('./sale-items.repository');

function computeSubtotal(data) {
  const quantity = Number(data.quantity);
  const unitPrice = Number(data.unitPrice);
  const discount = data.discount ? Number(data.discount) : 0;
  return { ...data, discount, subtotal: quantity * unitPrice - discount };
}

async function assertPendingSale(saleId) {
  const sale = await prisma.sale.findUnique({ where: { id: saleId }, select: { id: true, status: true } });
  if (!sale) throw ApiError.notFound('Parent sale not found');
  if (sale.status !== 'PENDING') {
    throw ApiError.badRequest(`Line items on a ${sale.status} sale cannot be modified directly — void or refund the sale instead`);
  }
}

const saleItemService = new BaseService(repository, {
  entityName: 'Sale Item',
  searchableFields: [],
  filterableFields: ['saleId', 'productId'],
  sortableFields: ['quantity', 'unitPrice', 'subtotal', 'createdAt'],
  include: { product: true, sale: true },
  beforeCreate: async (data) => {
    await assertPendingSale(data.saleId);
    return computeSubtotal(data);
  },
  beforeUpdate: async (id, data, existing) => {
    await assertPendingSale(data.saleId || existing.saleId);
    return computeSubtotal({
      quantity: data.quantity ?? existing.quantity,
      unitPrice: data.unitPrice ?? existing.unitPrice,
      discount: data.discount ?? existing.discount,
      ...data,
    });
  },
  beforeDelete: async (id, existing) => {
    await assertPendingSale(existing.saleId);
  },
});

const baseSaleItemBuildWhere = saleItemService.buildWhere.bind(saleItemService);
saleItemService.buildWhere = function buildSaleItemWhere(query, extraWhere = {}) {
  const baseWhere = baseSaleItemBuildWhere(query, extraWhere);
  const term = query?.search ? String(query.search).trim() : '';
  if (!term) return baseWhere;
  const searchOr = {
    OR: [
      { sale: { invoiceNumber: { contains: term } } },
      { product: { name: { contains: term } } },
      { product: { sku: { contains: term } } },
    ],
  };
  return Object.keys(baseWhere).length ? { AND: [baseWhere, searchOr] } : searchOr;
};

module.exports = saleItemService;
