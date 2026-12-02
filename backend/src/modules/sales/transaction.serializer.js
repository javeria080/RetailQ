/**
 * RETAILQ - Unified Transaction Serializer
 * Normalizes Sales and SaleItems into a consistent transaction contract
 * exposing Customer (or "Walk-in / Anonymous"), Payment Method, Sale Status,
 * Cashier details (hydrated from User), and nested Product/Category metadata.
 */
const { prisma } = require('../../config/db');

const WALK_IN_LABEL = 'Walk-in / Anonymous';

async function loadUsersByIds(userIds = []) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (!uniqueIds.length || !prisma?.user || typeof prisma.user.findMany !== 'function') return new Map();
  try {
    const users = await prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, fullName: true, email: true, role: true },
    });
    return new Map((users || []).map((u) => [u.id, u]));
  } catch {
    return new Map();
  }
}

function serializeSaleRecord(sale, userMap = new Map()) {
  if (!sale) return sale;
  const cashier = sale.userId ? userMap.get(sale.userId) || null : null;
  const customerName = sale.customer?.fullName || null;
  const customerDisplay = customerName || WALK_IN_LABEL;

  return {
    ...sale,
    customerDisplay,
    isWalkIn: !sale.customerId,
    saleStatus: sale.status,
    cashier,
    cashierName: cashier?.fullName || 'System',
    items: Array.isArray(sale.items)
      ? sale.items.map((item) => ({
          ...item,
          productSku: item.product?.sku || '',
          productCategory: item.product?.category?.name || 'Uncategorized',
        }))
      : sale.items,
  };
}

async function hydrateSalesWithCashier(salesOrSale) {
  if (!salesOrSale) return salesOrSale;
  const isArray = Array.isArray(salesOrSale);
  const list = isArray ? salesOrSale : [salesOrSale];
  if (!list.length) return salesOrSale;

  const userMap = await loadUsersByIds(list.map((s) => s?.userId));
  const serialized = list.map((sale) => serializeSaleRecord(sale, userMap));
  return isArray ? serialized : serialized[0];
}

function serializeSaleItemRecord(item, userMap = new Map()) {
  if (!item) return item;
  const sale = item.sale || null;
  const cashier = sale?.userId ? userMap.get(sale.userId) || null : null;
  const customerName = sale?.customer?.fullName || null;

  return {
    ...item,
    invoiceNumber: sale?.invoiceNumber || '',
    saleDate: sale?.saleDate || sale?.createdAt || item.createdAt,
    saleStatus: sale?.status || 'COMPLETED',
    paymentMethod: sale?.paymentMethod || 'CASH',
    customer: sale?.customer || null,
    customerDisplay: customerName || WALK_IN_LABEL,
    isWalkIn: !sale?.customerId,
    cashier,
    cashierName: cashier?.fullName || 'System',
    productSku: item.product?.sku || '',
    productCategory: item.product?.category?.name || 'Uncategorized',
    saleSubtotal: sale?.subtotal ?? null,
    saleTaxTotal: sale?.taxTotal ?? null,
    saleGrandTotal: sale?.grandTotal ?? null,
  };
}

async function hydrateSaleItemsWithTransaction(itemsOrItem) {
  if (!itemsOrItem) return itemsOrItem;
  const isArray = Array.isArray(itemsOrItem);
  const list = isArray ? itemsOrItem : [itemsOrItem];
  if (!list.length) return itemsOrItem;

  const userMap = await loadUsersByIds(list.map((item) => item?.sale?.userId));
  const serialized = list.map((item) => serializeSaleItemRecord(item, userMap));
  return isArray ? serialized : serialized[0];
}

module.exports = {
  WALK_IN_LABEL,
  hydrateSalesWithCashier,
  hydrateSaleItemsWithTransaction,
  serializeSaleRecord,
  serializeSaleItemRecord,
};
