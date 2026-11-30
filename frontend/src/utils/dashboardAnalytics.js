/**
 * RETAILQ - Dashboard Analytics Aggregation
 * Pure functions that turn raw records from the *existing* list APIs
 * (sales, inventory, import logs, ...) into the shapes the Business
 * Intelligence Dashboard's Recharts widgets need. No network calls
 * here and nothing is hardcoded — every number is derived from
 * whatever records were passed in.
 */

function dayKey(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function dayLabel(dayKeyStr) {
  const d = new Date(`${dayKeyStr}T00:00:00`);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

/** Builds the list of the last `days` day-keys, oldest first, so charts always show a continuous timeline. */
export function buildDayRange(days) {
  const range = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    range.push(d.toISOString().slice(0, 10));
  }
  return range;
}

/**
 * Daily revenue + order count from a list of Sale records (each with
 * `saleDate`/`createdAt` and `grandTotal`). Only COMPLETED sales count
 * toward revenue, matching the /dashboard/stats definition of revenue.
 */
export function buildSalesTrend(sales, days = 14) {
  const range = buildDayRange(days);
  const byDay = new Map(range.map((k) => [k, { revenue: 0, orders: 0 }]));

  for (const sale of sales) {
    if (sale.status !== 'COMPLETED') continue;
    const key = dayKey(sale.saleDate || sale.createdAt);
    if (!key || !byDay.has(key)) continue;
    const bucket = byDay.get(key);
    bucket.revenue += Number(sale.grandTotal || 0);
    bucket.orders += 1;
  }

  return range.map((key) => ({
    date: key,
    label: dayLabel(key),
    revenue: Math.round(byDay.get(key).revenue * 100) / 100,
    orders: byDay.get(key).orders,
  }));
}

/**
 * Daily units sold (inventory outflow) from the same Sale records,
 * expanding each sale's line items. Used as the live "Inventory
 * Trends" movement chart since there's no separate inventory-history
 * table to query.
 */
export function buildInventoryOutflowTrend(sales, days = 14) {
  const range = buildDayRange(days);
  const byDay = new Map(range.map((k) => [k, 0]));

  for (const sale of sales) {
    if (sale.status !== 'COMPLETED') continue;
    const key = dayKey(sale.saleDate || sale.createdAt);
    if (!key || !byDay.has(key)) continue;
    for (const item of sale.items || []) {
      byDay.set(key, byDay.get(key) + Number(item.quantity || 0));
    }
  }

  return range.map((key) => ({ date: key, label: dayLabel(key), unitsSold: byDay.get(key) }));
}

/**
 * Daily units restocked, derived from completed INVENTORY-type import
 * batches' `importedRows` (each imported row = one product's stock
 * count set/increased). Only meaningful for callers with imports:read
 * — pass an empty array if the caller can't see import logs.
 */
export function buildInventoryInflowTrend(importLogs, days = 14) {
  const range = buildDayRange(days);
  const byDay = new Map(range.map((k) => [k, 0]));

  for (const log of importLogs) {
    if (log.type !== 'INVENTORY' || log.status !== 'COMPLETED') continue;
    const key = dayKey(log.completedAt || log.createdAt);
    if (!key || !byDay.has(key)) continue;
    byDay.set(key, byDay.get(key) + Number(log.importedRows || 0));
  }

  return range.map((key) => ({ date: key, unitsRestocked: byDay.get(key) }));
}

/** Merges a sales-outflow series and an imports-inflow series into one chart-ready array. */
export function mergeInventoryTrend(outflow, inflow) {
  const inflowByDate = new Map(inflow.map((r) => [r.date, r.unitsRestocked]));
  return outflow.map((r) => ({ ...r, unitsRestocked: inflowByDate.get(r.date) || 0 }));
}

/** Top N products by revenue (and units sold), aggregated across every SaleItem in the given sales. */
export function buildTopProducts(sales, topN = 5) {
  const byProduct = new Map();

  for (const sale of sales) {
    if (sale.status !== 'COMPLETED') continue;
    for (const item of sale.items || []) {
      const product = item.product;
      if (!product) continue;
      const key = product.id;
      if (!byProduct.has(key)) {
        byProduct.set(key, { productId: key, name: product.name, sku: product.sku, quantity: 0, revenue: 0 });
      }
      const bucket = byProduct.get(key);
      bucket.quantity += Number(item.quantity || 0);
      bucket.revenue += Number(item.subtotal ?? (item.quantity * item.unitPrice || 0));
    }
  }

  return Array.from(byProduct.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, topN)
    .map((p) => ({ ...p, revenue: Math.round(p.revenue * 100) / 100 }));
}

/**
 * Top N categories by revenue. Products embedded in a SaleItem only
 * carry `categoryId` (a scalar FK), not the nested category name, so
 * a categoryId -> name map (from GET /categories) is passed in.
 */
export function buildTopCategories(sales, categoryMap, topN = 6) {
  const byCategory = new Map();

  for (const sale of sales) {
    if (sale.status !== 'COMPLETED') continue;
    for (const item of sale.items || []) {
      const product = item.product;
      const categoryId = product?.categoryId || 'uncategorized';
      const name = categoryMap.get(categoryId) || 'Uncategorized';
      if (!byCategory.has(categoryId)) {
        byCategory.set(categoryId, { categoryId, name, revenue: 0, quantity: 0 });
      }
      const bucket = byCategory.get(categoryId);
      bucket.revenue += Number(item.subtotal ?? (item.quantity * item.unitPrice || 0));
      bucket.quantity += Number(item.quantity || 0);
    }
  }

  return Array.from(byCategory.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, topN)
    .map((c) => ({ ...c, revenue: Math.round(c.revenue * 100) / 100 }));
}

/**
 * Current on-hand stock aggregated by category, from Inventory
 * records (each with `product.categoryId`) and a categoryId -> name
 * map. This is the live "Stock by Category" snapshot half of the
 * Inventory Trends widget.
 */
export function buildStockByCategory(inventoryRows, categoryMap) {
  const totals = new Map();

  for (const row of inventoryRows) {
    const categoryId = row.product?.categoryId || 'uncategorized';
    totals.set(categoryId, (totals.get(categoryId) || 0) + Number(row.quantity || 0));
  }

  return Array.from(totals.entries())
    .map(([categoryId, quantity]) => ({
      categoryId,
      name: categoryMap.get(categoryId) || 'Uncategorized',
      quantity,
    }))
    .sort((a, b) => b.quantity - a.quantity);
}

/** Low-stock inventory rows (quantity <= reorderLevel), sorted worst-first. */
export function buildLowStockList(inventoryRows) {
  return inventoryRows
    .filter((row) => row.quantity <= row.reorderLevel)
    .sort((a, b) => a.quantity - a.reorderLevel - (b.quantity - b.reorderLevel))
    .map((row) => ({
      id: row.id,
      productId: row.productId,
      name: row.product?.name || 'Unknown product',
      sku: row.product?.sku || '—',
      quantity: row.quantity,
      reorderLevel: row.reorderLevel,
      status: row.quantity === 0 ? 'Out of Stock' : 'Low Stock',
    }));
}
