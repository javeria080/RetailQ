/**
 * RETAILQ - SaleItem Service
 * Manages individual sale line items and keeps parent Sale totals
 * (subtotal, taxTotal, grandTotal) and Inventory stock levels in strict sync
 * inside atomic Prisma transactions.
 */
const BaseService = require('../../common/BaseService');
const ApiError = require('../../common/ApiError');
const { prisma } = require('../../config/db');
const repository = require('./sale-items.repository');
const inventoryAlerts = require('../inventory/inventory.alerts');
const { hydrateSaleItemsWithTransaction } = require('../sales/transaction.serializer');

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function computeSubtotal(data) {
  const quantity = Number(data.quantity);
  const unitPrice = Number(data.unitPrice);
  const discount = data.discount ? Number(data.discount) : 0;
  const subtotal = roundMoney(quantity * unitPrice - discount);
  if (subtotal < 0) {
    throw ApiError.badRequest('Line discount cannot exceed item price multiplied by quantity');
  }
  return { ...data, quantity, unitPrice, discount, subtotal };
}

function assertModifiableSale(sale) {
  if (!sale) throw ApiError.notFound('Parent sale not found');
  if (sale.status === 'VOIDED' || sale.status === 'REFUNDED') {
    throw ApiError.badRequest(
      `Line items on a ${sale.status} sale cannot be modified because inventory has already been reversed`
    );
  }
}

async function recalculateParentSale(tx, saleId, parentSaleDiscount = 0) {
  const remainingItems = await tx.saleItem.findMany({
    where: { saleId },
    include: { product: { select: { taxRate: true } } },
  });

  let subtotal = 0;
  let taxTotal = 0;
  for (const item of remainingItems) {
    const lineSubtotal = roundMoney(item.subtotal);
    const taxRate = Number(item.product?.taxRate || 0);
    subtotal += lineSubtotal;
    taxTotal += roundMoney(lineSubtotal * (taxRate / 100));
  }

  subtotal = roundMoney(subtotal);
  taxTotal = roundMoney(taxTotal);
  const discount = roundMoney(parentSaleDiscount);
  const grandTotal = roundMoney(subtotal + taxTotal - discount);
  if (grandTotal < 0) {
    throw ApiError.badRequest('Sale total cannot become negative after this item change');
  }

  await tx.sale.update({
    where: { id: saleId },
    data: { subtotal, taxTotal, grandTotal },
  });
}

async function applyInventoryDelta(tx, { productId, delta, saleId, invoiceNumber, actorId = null, reason }) {
  if (!delta) return null;
  const inv = await tx.inventory.findUnique({ where: { productId } });
  if (!inv) {
    throw ApiError.conflict('Cannot adjust stock: selected product has no inventory record');
  }

  const before = inv.quantity;
  const after = before + delta;
  if (delta < 0 && after < 0) {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { name: true, sku: true } });
    const label = product ? `${product.name} (${product.sku})` : productId;
    throw ApiError.conflict(`Insufficient stock for ${label}: available ${before}, additional requested ${Math.abs(delta)}`);
  }

  await tx.inventory.update({
    where: { productId },
    data: { quantity: after },
  });

  if (tx.inventoryMovement?.create) {
    await tx.inventoryMovement.create({
      data: {
        productId,
        type: delta < 0 ? 'SALE' : 'ADJUSTMENT',
        quantityDelta: delta,
        previousQuantity: before,
        newQuantity: after,
        referenceId: saleId,
        reason: reason || `Line item update on ${invoiceNumber}`,
        createdById: actorId || null,
      },
    });
  }

  return { productId, before, after, reorderLevel: inv.reorderLevel };
}

const ITEM_INCLUDE = {
  product: { include: { category: { select: { id: true, name: true } } } },
  sale: { include: { customer: true } },
};

const saleItemService = new BaseService(repository, {
  entityName: 'Sale Item',
  searchableFields: [],
  filterableFields: ['saleId', 'productId'],
  sortableFields: ['quantity', 'unitPrice', 'subtotal', 'createdAt'],
  include: ITEM_INCLUDE,
});

saleItemService.buildWhere = function buildSaleItemWhere(query = {}, extraWhere = {}) {
  const clauses = [];
  if (extraWhere && Object.keys(extraWhere).length) clauses.push(extraWhere);
  if (query.saleId) clauses.push({ saleId: query.saleId });
  if (query.productId) clauses.push({ productId: query.productId });
  if (query.categoryId) clauses.push({ product: { categoryId: query.categoryId } });

  const saleFilter = {};
  if (query.paymentMethod) saleFilter.paymentMethod = query.paymentMethod;
  if (query.saleStatus) saleFilter.status = query.saleStatus;
  if (query.customerType === 'walkin') saleFilter.customerId = null;
  else if (query.customerType === 'registered') saleFilter.customerId = { not: null };

  if (query.startDate || query.endDate) {
    saleFilter.saleDate = {};
    if (query.startDate) {
      const start = new Date(query.startDate);
      if (!Number.isNaN(start.getTime())) saleFilter.saleDate.gte = start;
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      if (!Number.isNaN(end.getTime())) {
        if (String(query.endDate).length === 10) end.setUTCHours(23, 59, 59, 999);
        saleFilter.saleDate.lte = end;
      }
    }
    if (!Object.keys(saleFilter.saleDate).length) delete saleFilter.saleDate;
  }

  if (Object.keys(saleFilter).length) {
    clauses.push({ sale: saleFilter });
  }

  const term = query?.search ? String(query.search).trim() : '';
  if (term) {
    clauses.push({
      OR: [
        { sale: { invoiceNumber: { contains: term } } },
        { sale: { customer: { fullName: { contains: term } } } },
        { product: { name: { contains: term } } },
        { product: { sku: { contains: term } } },
      ],
    });
  }

  if (!clauses.length) return {};
  return clauses.length === 1 ? clauses[0] : { AND: clauses };
};

const baseList = saleItemService.list.bind(saleItemService);
saleItemService.list = async function listHydratedSaleItems(query, extraWhere = {}) {
  const result = await baseList(query, extraWhere);
  return {
    ...result,
    data: await hydrateSaleItemsWithTransaction(result.data),
  };
};

const baseGetById = saleItemService.getById.bind(saleItemService);
saleItemService.getById = async function getHydratedSaleItem(id) {
  const item = await baseGetById(id);
  return hydrateSaleItemsWithTransaction(item);
};

saleItemService.create = async function createConsistentSaleItem(data, actorId = null) {
  let createdId;
  const stockMovements = [];

  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id: data.saleId } });
    assertModifiableSale(sale);

    const product = await tx.product.findUnique({ where: { id: data.productId } });
    if (!product) throw ApiError.notFound('Selected product does not exist');

    const resolved = computeSubtotal({
      saleId: data.saleId,
      productId: data.productId,
      quantity: data.quantity,
      unitPrice: data.unitPrice !== undefined ? data.unitPrice : Number(product.unitPrice),
      discount: data.discount ?? 0,
    });

    if (sale.status === 'COMPLETED') {
      const mv = await applyInventoryDelta(tx, {
        productId: resolved.productId,
        delta: -resolved.quantity,
        saleId: sale.id,
        invoiceNumber: sale.invoiceNumber,
        actorId,
        reason: `Added item to ${sale.invoiceNumber}`,
      });
      if (mv) stockMovements.push(mv);
    }

    const created = await tx.saleItem.create({ data: resolved });
    createdId = created.id;
    await recalculateParentSale(tx, sale.id, sale.discount);
  });

  if (stockMovements.length) {
    await inventoryAlerts.notifyLowStockCrossings(stockMovements);
  }

  return saleItemService.getById(createdId);
};

saleItemService.update = async function updateConsistentSaleItem(id, data, actorId = null) {
  const lowStockMovements = [];
  const restockAlerts = [];

  await prisma.$transaction(async (tx) => {
    const existing = await tx.saleItem.findUnique({
      where: { id },
      include: { sale: true },
    });
    if (!existing) throw ApiError.notFound('Sale Item not found');
    assertModifiableSale(existing.sale);

    const nextProductId = data.productId ?? existing.productId;
    if (nextProductId !== existing.productId) {
      const targetProduct = await tx.product.findUnique({ where: { id: nextProductId } });
      if (!targetProduct) throw ApiError.notFound('Selected product does not exist');
    }

    const computed = computeSubtotal({
      quantity: data.quantity ?? existing.quantity,
      unitPrice: data.unitPrice ?? existing.unitPrice,
      discount: data.discount ?? existing.discount,
    });

    if (existing.sale.status === 'COMPLETED') {
      if (nextProductId === existing.productId) {
        const diff = existing.quantity - computed.quantity;
        const mv = await applyInventoryDelta(tx, {
          productId: existing.productId,
          delta: diff,
          saleId: existing.sale.id,
          invoiceNumber: existing.sale.invoiceNumber,
          actorId,
          reason: `Adjusted qty on ${existing.sale.invoiceNumber}`,
        });
        if (mv) {
          if (diff < 0) lowStockMovements.push(mv);
          else restockAlerts.push({ productId: mv.productId, after: mv.after, reorderLevel: mv.reorderLevel });
        }
      } else {
        const restoreMv = await applyInventoryDelta(tx, {
          productId: existing.productId,
          delta: existing.quantity,
          saleId: existing.sale.id,
          invoiceNumber: existing.sale.invoiceNumber,
          actorId,
          reason: `Item swapped on ${existing.sale.invoiceNumber}`,
        });
        if (restoreMv) restockAlerts.push({ productId: restoreMv.productId, after: restoreMv.after, reorderLevel: restoreMv.reorderLevel });

        const takeMv = await applyInventoryDelta(tx, {
          productId: nextProductId,
          delta: -computed.quantity,
          saleId: existing.sale.id,
          invoiceNumber: existing.sale.invoiceNumber,
          actorId,
          reason: `Item swapped on ${existing.sale.invoiceNumber}`,
        });
        if (takeMv) lowStockMovements.push(takeMv);
      }
    }

    await tx.saleItem.update({
      where: { id },
      data: {
        productId: nextProductId,
        quantity: computed.quantity,
        unitPrice: computed.unitPrice,
        discount: computed.discount,
        subtotal: computed.subtotal,
      },
    });

    await recalculateParentSale(tx, existing.saleId, existing.sale.discount);
  });

  if (lowStockMovements.length) await inventoryAlerts.notifyLowStockCrossings(lowStockMovements);
  if (restockAlerts.length && typeof inventoryAlerts.resolveRestockAlerts === 'function') {
    await inventoryAlerts.resolveRestockAlerts(restockAlerts);
  }

  return saleItemService.getById(id);
};

saleItemService.remove = async function removeConsistentSaleItem(id, actorId = null) {
  const restockAlerts = [];

  await prisma.$transaction(async (tx) => {
    const existing = await tx.saleItem.findUnique({
      where: { id },
      include: { sale: true },
    });
    if (!existing) throw ApiError.notFound('Sale Item not found');
    assertModifiableSale(existing.sale);

    const siblingCount = await tx.saleItem.count({ where: { saleId: existing.saleId } });
    if (existing.sale.status === 'COMPLETED' && siblingCount <= 1) {
      throw ApiError.badRequest(
        'Cannot remove the only line item of a completed sale — void or refund the sale instead'
      );
    }

    if (existing.sale.status === 'COMPLETED') {
      const mv = await applyInventoryDelta(tx, {
        productId: existing.productId,
        delta: existing.quantity,
        saleId: existing.sale.id,
        invoiceNumber: existing.sale.invoiceNumber,
        actorId,
        reason: `Removed line item from ${existing.sale.invoiceNumber}`,
      });
      if (mv) restockAlerts.push({ productId: mv.productId, after: mv.after, reorderLevel: mv.reorderLevel });
    }

    await tx.saleItem.delete({ where: { id } });
    await recalculateParentSale(tx, existing.saleId, existing.sale.discount);
  });

  if (restockAlerts.length && typeof inventoryAlerts.resolveRestockAlerts === 'function') {
    await inventoryAlerts.resolveRestockAlerts(restockAlerts);
  }

  return true;
};

module.exports = Object.assign(saleItemService, { computeSubtotal, roundMoney });
