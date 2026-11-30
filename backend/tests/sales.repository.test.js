/**
 * RETAILQ - Sales Repository Tests
 * The service layer rejects oversells with a friendly message; the
 * repository's guarded decrement closes the race where two concurrent
 * sales both pass that check against the same stock.
 */
const mockTx = {
  sale: { create: jest.fn() },
  inventory: { updateMany: jest.fn(), findUnique: jest.fn() },
  inventoryMovement: { create: jest.fn() },
};

jest.mock('../src/config/db', () => ({
  prisma: {
    sale: {},
    // Same contract as Prisma: run the callback with a transaction client.
    $transaction: async (callback) => callback(mockTx),
  },
}));

const saleRepository = require('../src/modules/sales/sales.repository');

const item = (productId, quantity) => ({ productId, quantity, unitPrice: 10, discount: 0, subtotal: 10 * quantity });

beforeEach(() => {
  jest.resetAllMocks();
  mockTx.sale.create.mockResolvedValue({ id: 'sale-1', items: [] });
});

describe('SaleRepository.createWithItems', () => {
  it('decrements stock with a guarded update (quantity >= requested)', async () => {
    mockTx.inventory.updateMany.mockResolvedValue({ count: 1 });

    await saleRepository.createWithItems({ saleData: { invoiceNumber: 'INV-1' }, items: [item('p1', 4)] });

    expect(mockTx.inventory.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1', quantity: { gte: 4 } },
      data: { quantity: { decrement: 4 } },
    });
  });

  it('fails with 409 when the guarded update matches no row (stock changed under us)', async () => {
    mockTx.inventory.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      saleRepository.createWithItems({ saleData: { invoiceNumber: 'INV-1' }, items: [item('p1', 4)] })
    ).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('Insufficient stock') });
  });

  it('combines repeated products into ONE guarded decrement', async () => {
    mockTx.inventory.updateMany.mockResolvedValue({ count: 1 });

    await saleRepository.createWithItems({
      saleData: { invoiceNumber: 'INV-1' },
      items: [item('p1', 2), item('p1', 3), item('p2', 1)],
    });

    expect(mockTx.inventory.updateMany).toHaveBeenCalledTimes(2);
    expect(mockTx.inventory.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1', quantity: { gte: 5 } },
      data: { quantity: { decrement: 5 } },
    });
  });

  it('records an InventoryMovement inside the same transaction when decrementing stock', async () => {
    mockTx.inventory.updateMany.mockResolvedValue({ count: 1 });
    mockTx.inventory.findUnique.mockResolvedValue({ quantity: 6 });

    await saleRepository.createWithItems({
      saleData: { invoiceNumber: 'INV-MV', userId: 'u-1' },
      items: [item('p1', 4)],
    });

    expect(mockTx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'p1',
        type: 'SALE',
        quantityDelta: -4,
        previousQuantity: 10,
        newQuantity: 6,
        referenceId: 'sale-1',
        createdById: 'u-1',
      }),
    });
  });
});
