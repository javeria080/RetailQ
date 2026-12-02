/**
 * RETAILQ - SaleItems <-> Sales & Inventory Consistency Tests
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/modules/inventory/inventory.alerts', () => ({
  notifyLowStockCrossings: jest.fn().mockResolvedValue(0),
  resolveRestockAlerts: jest.fn().mockResolvedValue(0),
}));

const mockTx = {
  sale: { findUnique: jest.fn(), update: jest.fn() },
  saleItem: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  product: { findUnique: jest.fn() },
  inventory: { findUnique: jest.fn(), update: jest.fn() },
  inventoryMovement: { create: jest.fn() },
};

jest.mock('../src/config/db', () => ({
  prisma: {
    $transaction: jest.fn(async (cb) => cb(mockTx)),
    user: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

jest.mock('../src/modules/sale-items/sale-items.repository', () => ({
  findMany: jest.fn(),
  count: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
}));

const repository = require('../src/modules/sale-items/sale-items.repository');
const saleItemService = require('../src/modules/sale-items/sale-items.service');

describe('SaleItem transactional consistency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('recalculates parent Sale totals and deducts additional stock when COMPLETED item qty increases', async () => {
    mockTx.saleItem.findUnique.mockResolvedValue({
      id: 'item-1',
      saleId: 'sale-1',
      productId: 'prod-1',
      quantity: 2,
      unitPrice: 100,
      discount: 0,
      sale: { id: 'sale-1', invoiceNumber: 'INV-100', status: 'COMPLETED', discount: 10 },
    });
    mockTx.inventory.findUnique.mockResolvedValue({ productId: 'prod-1', quantity: 20, reorderLevel: 5 });
    mockTx.saleItem.update.mockResolvedValue({ id: 'item-1' });
    mockTx.saleItem.findMany.mockResolvedValue([{ subtotal: 400, product: { taxRate: 10 } }]);
    repository.findById.mockResolvedValue({
      id: 'item-1',
      saleId: 'sale-1',
      quantity: 4,
      unitPrice: 100,
      subtotal: 400,
      sale: { invoiceNumber: 'INV-100', status: 'COMPLETED', paymentMethod: 'CASH', customer: null, grandTotal: 430 },
      product: { name: 'Tea', sku: 'BEV-1', category: { name: 'Beverages' } },
    });

    const updated = await saleItemService.update('item-1', { quantity: 4 }, 'user-1');

    expect(mockTx.inventory.update).toHaveBeenCalledWith({
      where: { productId: 'prod-1' },
      data: { quantity: 18 }, // 20 + (2 - 4) = 18
    });
    expect(mockTx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ quantityDelta: -2, previousQuantity: 20, newQuantity: 18 }),
    });
    expect(mockTx.sale.update).toHaveBeenCalledWith({
      where: { id: 'sale-1' },
      data: { subtotal: 400, taxTotal: 40, grandTotal: 430 }, // 400 + 40 - 10
    });
    expect(updated.customerDisplay).toBe('Walk-in / Anonymous');
  });

  it('blocks deleting the last item on a COMPLETED sale', async () => {
    mockTx.saleItem.findUnique.mockResolvedValue({
      id: 'item-1',
      saleId: 'sale-1',
      productId: 'prod-1',
      quantity: 1,
      sale: { id: 'sale-1', status: 'COMPLETED' },
    });
    mockTx.saleItem.count.mockResolvedValue(1);

    await expect(saleItemService.remove('item-1', 'user-1')).rejects.toMatchObject({ statusCode: 400 });
    expect(mockTx.saleItem.delete).not.toHaveBeenCalled();
  });

  it('blocks modifying items on a VOIDED sale', async () => {
    mockTx.saleItem.findUnique.mockResolvedValue({
      id: 'item-1',
      saleId: 'sale-1',
      productId: 'prod-1',
      quantity: 1,
      sale: { id: 'sale-1', status: 'VOIDED' },
    });

    await expect(saleItemService.update('item-1', { quantity: 2 }, 'user-1')).rejects.toMatchObject({ statusCode: 400 });
  });
});
