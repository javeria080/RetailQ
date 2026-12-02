/**
 * RETAILQ - Sale Repository
 * Repository Pattern: all direct Prisma access for sales, including
 * the nested-transaction helpers used to create/void a sale together
 * with its line items and the resulting inventory movement.
 */
const BaseRepository = require('../../common/BaseRepository');
const ApiError = require('../../common/ApiError');
const { prisma } = require('../../config/db');

class SaleRepository extends BaseRepository {
  constructor() {
    super('sale');
  }

  async findMany({ where, skip, take, orderBy }) {
    return prisma.sale.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        customer: true,
        items: {
          include: {
            product: { include: { category: { select: { id: true, name: true } } } },
          },
        },
      },
    });
  }

  async findById(id) {
    return prisma.sale.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: {
            product: { include: { category: { select: { id: true, name: true } } } },
          },
        },
      },
    });
  }

  async findByInvoiceNumber(invoiceNumber) {
    return prisma.sale.findUnique({ where: { invoiceNumber } });
  }

  /**
   * Creates a Sale together with its SaleItems, and decrements
   * Inventory.quantity for each line item, all inside one transaction.
   * `items` here are already fully resolved (unitPrice + subtotal computed).
   *
   * The decrement is a GUARDED, atomic update (`quantity >= requested`
   * is part of the WHERE clause). The service layer already rejects
   * oversells with a friendly message; this guard closes the race where
   * two concurrent sales both pass that check against the same stock -
   * the loser's updateMany matches 0 rows, we throw, and the whole
   * transaction (sale + items + earlier decrements) rolls back.
   */
  async createWithItems({ saleData, items, clampInventory = false }) {
    return prisma.$transaction(async (tx) => {
      const sale = await tx.sale.create({
        data: {
          ...saleData,
          items: {
            create: items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discount: item.discount,
              subtotal: item.subtotal,
            })),
          },
        },
        include: {
          customer: true,
          items: {
            include: {
              product: { include: { category: { select: { id: true, name: true } } } },
            },
          },
        },
      });

      // Same product on several lines -> one combined, guarded decrement.
      const requestedByProduct = new Map();
      for (const item of items) {
        requestedByProduct.set(item.productId, (requestedByProduct.get(item.productId) || 0) + item.quantity);
      }

      for (const [productId, quantity] of requestedByProduct) {
        if (clampInventory) {
          const inv = await tx.inventory.findUnique({ where: { productId }, select: { quantity: true } });
          if (inv && inv.quantity > 0) {
            const take = Math.min(inv.quantity, quantity);
            await tx.inventory.update({
              where: { productId },
              data: { quantity: { decrement: take } },
            });
            if (take > 0 && tx.inventoryMovement?.create) {
              await tx.inventoryMovement.create({
                data: {
                  productId,
                  type: 'SALE',
                  quantityDelta: -take,
                  previousQuantity: inv.quantity,
                  newQuantity: inv.quantity - take,
                  referenceId: sale.id,
                  reason: `Import Sale ${sale.invoiceNumber}`,
                  createdById: saleData.userId || null,
                },
              });
            }
          }
          continue;
        }

        const result = await tx.inventory.updateMany({
          where: { productId, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity } },
        });

        if (result.count !== 1) {
          throw ApiError.conflict(
            'Insufficient stock: inventory changed while this sale was being processed. Please review stock levels and retry.',
            [{ field: 'items', message: `Not enough stock to fulfil ${quantity} unit(s) of product ${productId}` }]
          );
        }

        if (tx.inventoryMovement?.create && tx.inventory.findUnique) {
          const afterInv = await tx.inventory.findUnique({ where: { productId }, select: { quantity: true } });
          const newQuantity = afterInv?.quantity ?? 0;
          await tx.inventoryMovement.create({
            data: {
              productId,
              type: 'SALE',
              quantityDelta: -quantity,
              previousQuantity: newQuantity + quantity,
              newQuantity,
              referenceId: sale.id,
              reason: `Sale ${sale.invoiceNumber}`,
              createdById: saleData.userId || null,
            },
          });
        }
      }

      return sale;
    });
  }

  /**
   * Voids/refunds a sale: atomically flips COMPLETED -> VOIDED/REFUNDED
   * first so concurrent requests can never double-restore inventory.
   */
  async reverseInventoryAndSetStatus(id, status, actorId = null) {
    return prisma.$transaction(async (tx) => {
      const flipped = await tx.sale.updateMany({
        where: { id, status: 'COMPLETED' },
        data: { status },
      });
      if (flipped.count !== 1) {
        const exists = await tx.sale.findUnique({ where: { id }, select: { id: true, status: true } });
        if (!exists) return null;
        throw ApiError.badRequest(`Only a completed sale can be ${status.toLowerCase()} (current status: ${exists.status})`);
      }

      const sale = await tx.sale.findUnique({
        where: { id },
        include: {
          customer: true,
          items: {
            include: {
              product: { include: { category: { select: { id: true, name: true } } } },
            },
          },
        },
      });

      const restoredEntries = [];
      for (const item of sale.items) {
        const beforeInv = tx.inventory.findUnique
          ? await tx.inventory.findUnique({ where: { productId: item.productId }, select: { quantity: true, reorderLevel: true } })
          : null;
        await tx.inventory.updateMany({
          where: { productId: item.productId },
          data: { quantity: { increment: item.quantity } },
        });
        if (beforeInv) {
          const prevQty = beforeInv.quantity;
          const nextQty = prevQty + item.quantity;
          restoredEntries.push({
            productId: item.productId,
            previousQuantity: prevQty,
            newQuantity: nextQty,
            reorderLevel: beforeInv.reorderLevel,
          });
          if (tx.inventoryMovement?.create) {
            await tx.inventoryMovement.create({
              data: {
                productId: item.productId,
                type: status === 'VOIDED' ? 'VOID_RESTORE' : 'REFUND_RESTORE',
                quantityDelta: item.quantity,
                previousQuantity: prevQty,
                newQuantity: nextQty,
                referenceId: sale.id,
                reason: `${status} Sale ${sale.invoiceNumber}`,
                createdById: actorId || sale.userId || null,
              },
            });
          }
        }
      }

      sale._restoredInventory = restoredEntries;
      return sale;
    });
  }
}

module.exports = new SaleRepository();
