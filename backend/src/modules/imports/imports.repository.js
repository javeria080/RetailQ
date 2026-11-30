/**
 * RETAILQ - Import Repository
 * Repository Pattern: all direct Prisma access for the Sales Import
 * Center. Covers (a) ImportLog CRUD/progress-tracking and (b) the
 * lookup/create/rollback helpers each per-type importer needs
 * (resolving categories/suppliers/products/customers by name or SKU,
 * and reversing a completed import).
 */
const { prisma } = require('../../config/db');
const BaseRepository = require('../../common/BaseRepository');

class ImportRepository extends BaseRepository {
  constructor() {
    super('importLog');
  }

  async findMany({ where, skip, take, orderBy }) {
    return prisma.importLog.findMany({ where, skip, take, orderBy });
  }

  // ---- ImportLog lifecycle ----

  async createLog({ type, format, fileName, totalRows, importedById }) {
    return prisma.importLog.create({
      data: {
        type,
        format,
        fileName,
        totalRows,
        importedById,
        status: 'PENDING',
      },
    });
  }

  async markProcessing(id) {
    return prisma.importLog.update({
      where: { id },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });
  }

  async updateProgress(id, { processedRows, importedRows, skippedRows, failedRows }) {
    return prisma.importLog.update({
      where: { id },
      data: { processedRows, importedRows, skippedRows, failedRows },
    });
  }

  async markCompleted(id, { importedRows, skippedRows, failedRows, errorLog, createdRecordIds }) {
    return prisma.importLog.update({
      where: { id },
      data: {
        status: failedRows > 0 && importedRows === 0 && skippedRows === 0 ? 'FAILED' : 'COMPLETED',
        processedRows: importedRows + skippedRows + failedRows,
        importedRows,
        skippedRows,
        failedRows,
        errorLog,
        createdRecordIds,
        completedAt: new Date(),
      },
    });
  }

  async markFailed(id, errorMessage) {
    return prisma.importLog.update({
      where: { id },
      data: {
        status: 'FAILED',
        errorLog: { fatalError: errorMessage },
        completedAt: new Date(),
      },
    });
  }

  /**
   * ImportLogs still PENDING/PROCESSING that were started (or, if they
   * never got to start, created) before `cutoff`.
   */
  async findStaleInProgress(cutoff) {
    return prisma.importLog.findMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        OR: [{ startedAt: { lt: cutoff } }, { startedAt: null, createdAt: { lt: cutoff } }],
      },
      select: { id: true, importedById: true, fileName: true, type: true },
    });
  }

  /**
   * Marks an abandoned import FAILED. The status guard in the WHERE
   * clause means an import that finished in the meantime is left alone.
   * @returns {Promise<number>} rows updated (0 or 1)
   */
  async markStale(id, errorMessage) {
    const result = await prisma.importLog.updateMany({
      where: { id, status: { in: ['PENDING', 'PROCESSING'] } },
      data: {
        status: 'FAILED',
        errorLog: { fatalError: errorMessage },
        completedAt: new Date(),
      },
    });
    return result.count;
  }

  async markRolledBack(id) {
    return prisma.importLog.update({
      where: { id },
      data: { status: 'ROLLED_BACK' },
    });
  }

  // ---- Lookup helpers (resolve human-readable CSV values to FKs) ----

  async findCategoryByName(name) {
    if (!name) return null;
    return prisma.category.findFirst({ where: { name: { equals: name } } });
  }

  async createCategory(name) {
    return prisma.category.create({ data: { name, description: 'Auto-created during import' } });
  }

  async findSupplierByName(name) {
    if (!name) return null;
    return prisma.supplier.findFirst({ where: { name: { equals: name } } });
  }

  async createSupplier(name) {
    return prisma.supplier.create({ data: { name } });
  }

  async findProductBySku(sku) {
    return prisma.product.findUnique({ where: { sku } });
  }

  async findProductByName(name) {
    if (!name) return null;
    return prisma.product.findFirst({ where: { name: { equals: name } } });
  }

  async findProductBySkuOrBarcode(sku, barcode) {
    const or = [];
    if (sku) or.push({ sku });
    if (barcode) or.push({ barcode });
    if (!or.length) return null;
    return prisma.product.findFirst({ where: { OR: or } });
  }

  async createImportedProduct({
    sku,
    name,
    unitPrice,
    costPrice = 0,
    categoryName = 'General',
    supplierId = null,
    description = null,
    taxRate = 0,
    barcode = null,
  }) {
    const resolvedCategoryName = String(categoryName || '').trim() || 'General';
    let category = await this.findCategoryByName(resolvedCategoryName);
    if (!category) {
      category = await prisma.category.create({
        data: { name: resolvedCategoryName, description: 'Auto-created during CSV/Excel import' },
      });
    }
    return prisma.product.create({
      data: {
        sku,
        name,
        description,
        categoryId: category.id,
        supplierId,
        unit: 'pcs',
        costPrice: Number(costPrice || 0),
        unitPrice: Number(unitPrice || 0),
        taxRate: Number(taxRate || 0),
        barcode,
        isActive: true,
        inventory: {
          create: {
            quantity: 0,
            reorderLevel: 10,
            reorderQuantity: 50,
            location: 'Main Warehouse',
          },
        },
      },
    });
  }

  async findCustomerByEmailOrPhone(email, phone) {
    if (!email && !phone) return null;
    const or = [];
    if (email) or.push({ email });
    if (phone) or.push({ phone });
    return prisma.customer.findFirst({ where: { OR: or } });
  }

  async findCustomerByName(fullName) {
    if (!fullName) return null;
    return prisma.customer.findFirst({ where: { fullName: { equals: fullName } } });
  }

  async findInventoryByProductId(productId) {
    return prisma.inventory.findUnique({ where: { productId } });
  }

  async upsertInventoryIncrement({
    productId,
    deltaQuantity,
    reorderLevel = null,
    reorderQuantity = null,
    location = null,
    mode = 'add',
    logId = null,
    userId = null,
    reason = null,
  }) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.inventory.findUnique({ where: { productId } });
      if (existing) {
        const nextQuantity = mode === 'set' ? Number(deltaQuantity) : existing.quantity + Number(deltaQuantity);
        const safeNext = Math.max(0, nextQuantity);
        const updated = await tx.inventory.update({
          where: { id: existing.id },
          data: {
            quantity: safeNext,
            ...(reorderLevel != null ? { reorderLevel: Number(reorderLevel) } : {}),
            ...(reorderQuantity != null ? { reorderQuantity: Number(reorderQuantity) } : {}),
            ...(location ? { location } : {}),
            lastRestockedAt: new Date(),
          },
        });
        const actualDelta = safeNext - existing.quantity;
        if (actualDelta !== 0 && tx.inventoryMovement?.create) {
          await tx.inventoryMovement.create({
            data: {
              productId,
              type: actualDelta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
              quantityDelta: actualDelta,
              previousQuantity: existing.quantity,
              newQuantity: safeNext,
              referenceId: logId,
              reason: reason || (actualDelta > 0 ? 'CSV Inventory Restock' : 'CSV Inventory Adjustment'),
              createdById: userId,
            },
          });
        }
        return {
          record: updated,
          wasUpdated: true,
          previousQuantity: existing.quantity,
          newQuantity: updated.quantity,
          reorderLevel: updated.reorderLevel,
        };
      }

      const initQty = Math.max(0, Number(deltaQuantity));
      const created = await tx.inventory.create({
        data: {
          productId,
          quantity: initQty,
          reorderLevel: reorderLevel != null ? Number(reorderLevel) : 10,
          reorderQuantity: reorderQuantity != null ? Number(reorderQuantity) : 50,
          location: location || 'Main Warehouse',
          lastRestockedAt: new Date(),
        },
      });
      if (initQty > 0 && tx.inventoryMovement?.create) {
        await tx.inventoryMovement.create({
          data: {
            productId,
            type: 'RESTOCK',
            quantityDelta: initQty,
            previousQuantity: 0,
            newQuantity: initQty,
            referenceId: logId,
            reason: reason || 'CSV Initial Inventory Stock',
            createdById: userId,
          },
        });
      }
      return {
        record: created,
        wasUpdated: false,
        previousQuantity: 0,
        newQuantity: created.quantity,
        reorderLevel: created.reorderLevel,
      };
    });
  }

  /** Returns the subset of `invoiceNumbers` that already exist as sales (batched). */
  async findExistingInvoiceNumbers(invoiceNumbers) {
    const existing = new Set();
    const unique = [...new Set(invoiceNumbers.filter(Boolean))];
    const CHUNK = 500;
    for (let i = 0; i < unique.length; i += CHUNK) {
      // eslint-disable-next-line no-await-in-loop
      const found = await prisma.sale.findMany({
        where: { invoiceNumber: { in: unique.slice(i, i + CHUNK) } },
        select: { invoiceNumber: true },
      });
      found.forEach((s) => existing.add(s.invoiceNumber));
    }
    return existing;
  }

  // ---- Creates used by the per-type importers ----

  async createProduct(data) {
    return prisma.product.create({ data });
  }

  async createCustomer(data) {
    return prisma.customer.create({ data });
  }

  async createInventory(data) {
    return prisma.inventory.create({ data });
  }

  // ---- Rollback ----

  /** Deletes Products/Customers/Inventory rows created by an import. Best-effort per row. */
  async deleteByIds(model, ids) {
    const results = { deleted: [], failed: [] };
    for (const id of ids) {
      try {
        await prisma[model].delete({ where: { id } });
        results.deleted.push(id);
      } catch (err) {
        results.failed.push({ id, reason: err.message });
      }
    }
    return results;
  }

  /**
   * Rolls back imported Sales: restores the inventory each sale
   * consumed, then deletes the sale (cascades to its SaleItems).
   */
  async rollbackSales(saleIds) {
    const results = { deleted: [], failed: [] };

    for (const saleId of saleIds) {
      try {
        await prisma.$transaction(async (tx) => {
          const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { items: true } });
          if (!sale) return;

          if (sale.status === 'COMPLETED') {
            for (const item of sale.items) {
              const beforeInv = tx.inventory.findUnique
                ? await tx.inventory.findUnique({ where: { productId: item.productId }, select: { quantity: true } })
                : null;
              await tx.inventory.updateMany({
                where: { productId: item.productId },
                data: { quantity: { increment: item.quantity } },
              });
              if (beforeInv && tx.inventoryMovement?.create) {
                await tx.inventoryMovement.create({
                  data: {
                    productId: item.productId,
                    type: 'IMPORT_ROLLBACK',
                    quantityDelta: item.quantity,
                    previousQuantity: beforeInv.quantity,
                    newQuantity: beforeInv.quantity + item.quantity,
                    referenceId: sale.id,
                    reason: `Rollback imported sale ${sale.invoiceNumber}`,
                    createdById: sale.userId || null,
                  },
                });
              }
            }
          }

          await tx.sale.delete({ where: { id: saleId } });
        });
        results.deleted.push(saleId);
      } catch (err) {
        results.failed.push({ id: saleId, reason: err.message });
      }
    }

    return results;
  }
}

module.exports = new ImportRepository();
