/**
 * RETAILQ - Sale Service
 * Business logic for point-of-sale transactions: builds the sale +
 * line items in one transaction, auto-generates invoice numbers,
 * computes ALL totals server-side (never trusts client-sent totals -
 * including tax, which is derived from each product's `taxRate`),
 * refuses to oversell (a line can never exceed the stock on hand), and
 * adjusts Inventory as stock moves in/out.
 */
const ApiError = require('../../common/ApiError');
const { getPagination, buildPaginationMeta } = require('../../common/utils/pagination.util');
const { buildFilterWhere, buildOrderBy, combineWhere } = require('../../common/utils/queryBuilder.util');
const saleRepository = require('./sales.repository');
const { prisma } = require('../../config/db');
const inventoryAlerts = require('../inventory/inventory.alerts');
const { hydrateSalesWithCashier } = require('./transaction.serializer');

const FILTERABLE_FIELDS = ['status', 'paymentMethod', 'customerId', 'userId'];
const SORTABLE_FIELDS = ['createdAt', 'saleDate', 'grandTotal', 'invoiceNumber'];

function generateInvoiceNumber() {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = Math.floor(1000 + Math.random() * 9000);
  return `INV-${datePart}-${randomPart}`;
}

/** Rounds to 2 decimals (matches the Decimal(12,2) money columns). */
function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Tax for one line: (line subtotal after line discount) x product tax rate %. */
function computeLineTax(lineSubtotal, taxRatePercent) {
  const rate = Number(taxRatePercent) || 0;
  return roundMoney(lineSubtotal * (rate / 100));
}

/**
 * Verifies every requested quantity is covered by on-hand stock.
 * Quantities are summed per product first, so the same product on two
 * lines can't slip past the check by being split up.
 * A product with no inventory record has no stock to sell.
 *
 * @returns {Map<string, { before: number, requested: number, reorderLevel: number }>}
 *   per-product stock snapshot, reused afterwards for low-stock alerts.
 * @throws {ApiError} 409 listing every product that is short
 */
function assertStockAvailable(items, productMap) {
  const requestedByProduct = new Map();
  for (const item of items) {
    requestedByProduct.set(item.productId, (requestedByProduct.get(item.productId) || 0) + Number(item.quantity));
  }

  const snapshot = new Map();
  const shortages = [];

  for (const [productId, requested] of requestedByProduct) {
    const product = productMap.get(productId);
    const inventory = product.inventory || null;
    const label = `${product.name} (${product.sku})`;

    if (!inventory) {
      shortages.push({
        field: 'items',
        message: `Insufficient stock for ${label}: requested ${requested}, but it has no inventory record`,
      });
      continue;
    }

    if (requested > inventory.quantity) {
      shortages.push({
        field: 'items',
        message: `Insufficient stock for ${label}: requested ${requested}, available ${Math.max(inventory.quantity, 0)}`,
      });
      continue;
    }

    snapshot.set(productId, { before: inventory.quantity, requested, reorderLevel: inventory.reorderLevel });
  }

  if (shortages.length) {
    throw ApiError.conflict(shortages.map((s) => s.message).join('; '), shortages);
  }

  return snapshot;
}

class SaleService {
  async list(query, user = null) {
    const { page, limit, skip, take } = getPagination(query);
    const filters = buildFilterWhere(query, FILTERABLE_FIELDS);
    if (query.customerType === 'walkin') {
      filters.customerId = null;
    } else if (query.customerType === 'registered') {
      filters.customerId = { not: null };
    }
    if (user?.role === 'CASHIER') {
      filters.userId = user.id;
    }

    const searchWhere = query.search
      ? {
          OR: [
            { invoiceNumber: { contains: query.search } },
            { customer: { fullName: { contains: query.search } } },
            { customer: { email: { contains: query.search } } },
          ],
        }
      : {};

    const dateWhere = {};
    if (query.startDate || query.endDate) {
      dateWhere.saleDate = {};
      if (query.startDate) {
        const start = new Date(query.startDate);
        if (!Number.isNaN(start.getTime())) dateWhere.saleDate.gte = start;
      }
      if (query.endDate) {
        const end = new Date(query.endDate);
        if (!Number.isNaN(end.getTime())) {
          if (String(query.endDate).length === 10) end.setUTCHours(23, 59, 59, 999);
          dateWhere.saleDate.lte = end;
        }
      }
      if (!Object.keys(dateWhere.saleDate).length) delete dateWhere.saleDate;
    }

    const where = combineWhere(filters, searchWhere, dateWhere);
    const orderBy = buildOrderBy(query, SORTABLE_FIELDS, { createdAt: 'desc' });

    const [sales, total] = await Promise.all([
      saleRepository.findMany({ where, skip, take, orderBy }),
      saleRepository.count(where),
    ]);

    return { data: await hydrateSalesWithCashier(sales), meta: buildPaginationMeta(total, page, limit) };
  }

  async getById(id, user = null) {
    const sale = await saleRepository.findById(id);
    if (!sale) throw ApiError.notFound('Sale not found');
    if (user?.role === 'CASHIER' && sale.userId !== user.id) {
      throw ApiError.forbidden('Cashiers can only view their own sales');
    }
    return hydrateSalesWithCashier(sale);
  }

  /**
   * @param {object} data - { customerId?, paymentMethod?, discount?, notes?, items: [{productId, quantity, unitPrice?, discount?}] }
   *   Tax is NOT read from `data`: it is computed per line from the product's taxRate.
   * @param {string} userId - the authenticated cashier/manager creating the sale
   * @param {object} [options] - internal flags (`isImport`: allows historical CSV prices & repeated import sales)
   */
  async create(data, userId, options = {}) {
    const isImport = Boolean(options?.isImport);
    if (!data.items || !data.items.length) {
      throw ApiError.badRequest('A sale must include at least one line item');
    }

    const productIds = [...new Set(data.items.map((i) => i.productId))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { inventory: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    if (products.length !== productIds.length) {
      throw ApiError.badRequest('One or more products in this sale do not exist');
    }

    const inactive = products.filter((p) => p.isActive === false);
    if (inactive.length) {
      throw ApiError.badRequest(`Inactive product(s) cannot be sold: ${inactive.map((p) => p.name).join(', ')}`);
    }

    if (data.customerId) {
      const customer = await prisma.customer.findUnique({ where: { id: data.customerId }, select: { id: true } });
      if (!customer) throw ApiError.notFound('Customer not found');
    }

    // POS strictly refuses to oversell; historical/repeated CSV imports clamp inventory safely.
    const stockSnapshot = isImport
      ? new Map(
          products.map((p) => [
            p.id,
            {
              before: p.inventory?.quantity ?? 0,
              requested: data.items
                .filter((it) => it.productId === p.id)
                .reduce((s, it) => s + Number(it.quantity), 0),
              reorderLevel: p.inventory?.reorderLevel ?? 10,
            },
          ])
        )
      : assertStockAvailable(data.items, productMap);

    let subtotal = 0;
    let taxTotal = 0;
    const resolvedItems = data.items.map((item) => {
      const product = productMap.get(item.productId);
      // POS always uses catalog DB price; external CSV imports preserve imported unitPrice when supplied.
      const hasImportedPrice =
        isImport &&
        item.unitPrice !== undefined &&
        item.unitPrice !== null &&
        item.unitPrice !== '' &&
        !Number.isNaN(Number(item.unitPrice));
      const unitPrice = hasImportedPrice ? Number(item.unitPrice) : Number(product.unitPrice);
      const discount = item.discount ? Number(item.discount) : 0;
      const lineSubtotal = roundMoney(unitPrice * item.quantity - discount);

      if (lineSubtotal < 0) {
        throw ApiError.badRequest(`Discount exceeds line total for product ${product.name}`);
      }

      subtotal += lineSubtotal;
      taxTotal += computeLineTax(lineSubtotal, product.taxRate);

      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPrice,
        discount,
        subtotal: lineSubtotal,
      };
    });

    subtotal = roundMoney(subtotal);
    taxTotal = roundMoney(taxTotal);
    const discount = data.discount ? Number(data.discount) : 0;
    const grandTotal = roundMoney(subtotal + taxTotal - discount);

    if (grandTotal < 0) {
      throw ApiError.badRequest('Sale discount cannot exceed the subtotal plus tax');
    }

    const validStatuses = ['COMPLETED', 'REFUNDED', 'VOIDED', 'PENDING'];
    const resolvedStatus =
      isImport && data.status && validStatuses.includes(data.status) ? data.status : 'COMPLETED';

    const salePayload = {
      customerId: data.customerId || null,
      userId,
      status: resolvedStatus,
      paymentMethod: data.paymentMethod || 'CASH',
      subtotal,
      taxTotal,
      discount,
      grandTotal,
      notes: data.notes || null,
      ...(data.saleDate ? { saleDate: new Date(data.saleDate) } : {}),
    };

    let sale;
    const maxAttempts = data.invoiceNumber ? 1 : 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const inv = data.invoiceNumber || generateInvoiceNumber();
      if (data.invoiceNumber) {
        const existing = await saleRepository.findByInvoiceNumber(inv);
        if (existing) throw ApiError.conflict('A sale with this invoice number already exists');
      }
      try {
        // eslint-disable-next-line no-await-in-loop
        sale = await saleRepository.createWithItems({
          saleData: { invoiceNumber: inv, ...salePayload },
          items: resolvedItems,
          clampInventory: isImport,
        });
        break;
      } catch (err) {
        if (err.code === 'P2002' && attempt < maxAttempts) continue;
        throw err;
      }
    }

    // Raise low-stock alerts for any product this sale pushed to/below its
    // reorder level, OR collect them if called inside a bulk CSV import.
    const lowStockMovements = [...stockSnapshot.entries()].map(([productId, snap]) => ({
      productId,
      before: snap.before,
      after: isImport ? Math.max(0, snap.before - snap.requested) : snap.before - snap.requested,
      reorderLevel: snap.reorderLevel,
    }));
    if (Array.isArray(options?.collectStockMovements)) {
      options.collectStockMovements.push(...lowStockMovements);
    } else {
      await inventoryAlerts.notifyLowStockCrossings(lowStockMovements);
    }

    return hydrateSalesWithCashier(sale);
  }

  /**
   * Only non-financial fields (customerId, paymentMethod, notes) may be patched directly.
   * Status changes with inventory reversal MUST go through void()/refund().
   */
  async update(id, data, user = null) {
    const existing = await saleRepository.findById(id);
    if (!existing) throw ApiError.notFound('Sale not found');
    if (user?.role === 'CASHIER' && existing.userId !== user.id) {
      throw ApiError.forbidden('Cashiers can only update their own sales');
    }

    const patch = {};
    if (data.paymentMethod !== undefined) patch.paymentMethod = data.paymentMethod;
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.customerId !== undefined) patch.customerId = data.customerId || null;

    const updated = await prisma.sale.update({
      where: { id },
      data: patch,
      include: {
        customer: true,
        items: { include: { product: { include: { category: { select: { id: true, name: true } } } } } },
      },
    });
    return hydrateSalesWithCashier(updated);
  }

  /** Voids a completed sale and restores the inventory it consumed. */
  async void(id, actorId = null) {
    const existing = await saleRepository.findById(id);
    if (!existing) throw ApiError.notFound('Sale not found');
    if (existing.status !== 'COMPLETED') {
      throw ApiError.badRequest(`Only a completed sale can be voided (current status: ${existing.status})`);
    }

    const sale = await saleRepository.reverseInventoryAndSetStatus(id, 'VOIDED', actorId);
    if (sale?._restoredInventory?.length && typeof inventoryAlerts.resolveRestockAlerts === 'function') {
      await inventoryAlerts.resolveRestockAlerts(sale._restoredInventory);
    }
    return sale;
  }

  /** Refunds a completed sale and restores the inventory it consumed. */
  async refund(id, actorId = null) {
    const existing = await saleRepository.findById(id);
    if (!existing) throw ApiError.notFound('Sale not found');
    if (existing.status !== 'COMPLETED') {
      throw ApiError.badRequest('Only a completed sale can be refunded');
    }

    const sale = await saleRepository.reverseInventoryAndSetStatus(id, 'REFUNDED', actorId);
    if (sale?._restoredInventory?.length && typeof inventoryAlerts.resolveRestockAlerts === 'function') {
      await inventoryAlerts.resolveRestockAlerts(sale._restoredInventory);
    }
    return sale;
  }

  async remove(id) {
    const existing = await saleRepository.findById(id);
    if (!existing) throw ApiError.notFound('Sale not found');
    if (existing.status === 'COMPLETED') {
      throw ApiError.badRequest('A completed sale cannot be deleted — void or refund it instead');
    }

    await saleRepository.delete(id);
    return true;
  }
}

module.exports = Object.assign(new SaleService(), { roundMoney, computeLineTax, assertStockAvailable });
