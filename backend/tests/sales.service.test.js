/**
 * RETAILQ - Sales Service Tests
 * Covers the two money-critical rules in sales.service.js: a sale can
 * never oversell stock, and tax is always computed server-side from each
 * product's configured taxRate (never trusted from the client).
 *
 * No database is needed: Prisma and the repository are mocked.
 */
jest.mock('../src/config/db', () => ({
  prisma: { product: { findMany: jest.fn() } },
}));
jest.mock('../src/modules/sales/sales.repository', () => ({
  findByInvoiceNumber: jest.fn(),
  createWithItems: jest.fn(),
}));
jest.mock('../src/modules/inventory/inventory.alerts', () => ({
  notifyLowStockCrossings: jest.fn(),
}));

const { prisma } = require('../src/config/db');
const saleRepository = require('../src/modules/sales/sales.repository');
const inventoryAlerts = require('../src/modules/inventory/inventory.alerts');
const saleService = require('../src/modules/sales/sales.service');

const COLA = 'a0000000-0000-4000-8000-000000000001';
const CHIPS = 'a0000000-0000-4000-8000-000000000002';

function product(id, overrides = {}) {
  return {
    id,
    sku: `SKU-${id.slice(-1)}`,
    name: `Product ${id.slice(-1)}`,
    unitPrice: 100,
    taxRate: 0,
    inventory: { quantity: 10, reorderLevel: 3 },
    ...overrides,
  };
}

function stubProducts(...products) {
  prisma.product.findMany.mockResolvedValue(products);
}

beforeEach(() => {
  jest.resetAllMocks();
  saleRepository.findByInvoiceNumber.mockResolvedValue(null);
  saleRepository.createWithItems.mockImplementation(async ({ saleData, items }) => ({ id: 'sale-1', ...saleData, items }));
});

describe('SaleService.create - overselling', () => {
  it('rejects a line that asks for more than the stock on hand', async () => {
    stubProducts(product(COLA, { inventory: { quantity: 10, reorderLevel: 3 } }));

    await expect(saleService.create({ items: [{ productId: COLA, quantity: 500 }] }, 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('Insufficient stock'),
    });
    expect(saleRepository.createWithItems).not.toHaveBeenCalled();
  });

  it('names the requested and available quantities in the error', async () => {
    stubProducts(product(COLA));

    await expect(saleService.create({ items: [{ productId: COLA, quantity: 11 }] }, 'user-1')).rejects.toThrow(
      'requested 11, available 10'
    );
  });

  it('allows selling exactly the available stock', async () => {
    stubProducts(product(COLA));

    const sale = await saleService.create({ items: [{ productId: COLA, quantity: 10 }] }, 'user-1');

    expect(saleRepository.createWithItems).toHaveBeenCalledTimes(1);
    expect(sale.id).toBe('sale-1');
  });

  it('adds up the same product across several lines before checking', async () => {
    stubProducts(product(COLA)); // 10 in stock

    await expect(
      saleService.create(
        {
          items: [
            { productId: COLA, quantity: 6 },
            { productId: COLA, quantity: 6 },
          ],
        },
        'user-1'
      )
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(saleRepository.createWithItems).not.toHaveBeenCalled();
  });

  it('rejects a product that has no inventory record', async () => {
    stubProducts(product(COLA, { inventory: null }));

    await expect(saleService.create({ items: [{ productId: COLA, quantity: 1 }] }, 'user-1')).rejects.toThrow(
      'no inventory record'
    );
  });

  it('reports every short product, not just the first', async () => {
    stubProducts(product(COLA, { inventory: { quantity: 1, reorderLevel: 0 } }), product(CHIPS, { inventory: { quantity: 2, reorderLevel: 0 } }));

    const promise = saleService.create(
      {
        items: [
          { productId: COLA, quantity: 5 },
          { productId: CHIPS, quantity: 5 },
        ],
      },
      'user-1'
    );

    await expect(promise).rejects.toMatchObject({ statusCode: 409 });
    await promise.catch((err) => expect(err.errors).toHaveLength(2));
  });

  it('still rejects an unknown product before looking at stock', async () => {
    stubProducts(product(COLA));

    await expect(
      saleService.create({ items: [{ productId: COLA, quantity: 1 }, { productId: CHIPS, quantity: 1 }] }, 'user-1')
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('SaleService.create - server-side tax', () => {
  it("applies each product's taxRate to its line subtotal", async () => {
    stubProducts(product(COLA, { unitPrice: 100, taxRate: 10 }), product(CHIPS, { unitPrice: 50, taxRate: 5 }));

    await saleService.create(
      {
        items: [
          { productId: COLA, quantity: 2 }, // 200 -> 20.00 tax
          { productId: CHIPS, quantity: 4 }, // 200 -> 10.00 tax
        ],
      },
      'user-1'
    );

    const { saleData } = saleRepository.createWithItems.mock.calls[0][0];
    expect(saleData.subtotal).toBe(400);
    expect(saleData.taxTotal).toBe(30);
    expect(saleData.grandTotal).toBe(430);
  });

  it('taxes the line AFTER its line discount', async () => {
    stubProducts(product(COLA, { unitPrice: 100, taxRate: 10 }));

    await saleService.create({ items: [{ productId: COLA, quantity: 2, discount: 50 }] }, 'user-1'); // (200-50)=150 -> 15 tax

    const { saleData } = saleRepository.createWithItems.mock.calls[0][0];
    expect(saleData.subtotal).toBe(150);
    expect(saleData.taxTotal).toBe(15);
  });

  it('ignores a taxTotal sent by the client', async () => {
    stubProducts(product(COLA, { unitPrice: 100, taxRate: 10 }));

    await saleService.create({ taxTotal: 9999, items: [{ productId: COLA, quantity: 1 }] }, 'user-1');

    const { saleData } = saleRepository.createWithItems.mock.calls[0][0];
    expect(saleData.taxTotal).toBe(10);
    expect(saleData.grandTotal).toBe(110);
  });

  it('charges no tax for a 0% product (the default)', async () => {
    stubProducts(product(COLA, { unitPrice: 80, taxRate: 0 }));

    await saleService.create({ items: [{ productId: COLA, quantity: 1 }] }, 'user-1');

    expect(saleRepository.createWithItems.mock.calls[0][0].saleData.taxTotal).toBe(0);
  });

  it('subtracts the sale-level discount from subtotal + tax', async () => {
    stubProducts(product(COLA, { unitPrice: 100, taxRate: 10 }));

    await saleService.create({ discount: 20, items: [{ productId: COLA, quantity: 1 }] }, 'user-1');

    expect(saleRepository.createWithItems.mock.calls[0][0].saleData.grandTotal).toBe(90); // 100 + 10 - 20
  });

  it('works with Prisma Decimal-like tax rates (strings)', async () => {
    stubProducts(product(COLA, { unitPrice: '19.99', taxRate: '7.50' }));

    await saleService.create({ items: [{ productId: COLA, quantity: 3 }] }, 'user-1'); // 59.97 -> 4.50 tax (4.49775)

    const { saleData } = saleRepository.createWithItems.mock.calls[0][0];
    expect(saleData.subtotal).toBe(59.97);
    expect(saleData.taxTotal).toBe(4.5);
    expect(saleData.grandTotal).toBe(64.47);
  });

  it('rejects a discount larger than subtotal + tax', async () => {
    stubProducts(product(COLA, { unitPrice: 100, taxRate: 10 }));

    await expect(saleService.create({ discount: 500, items: [{ productId: COLA, quantity: 1 }] }, 'user-1')).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe('SaleService.create - low-stock alerts', () => {
  it('reports the before/after quantities of every product sold', async () => {
    stubProducts(product(COLA, { inventory: { quantity: 10, reorderLevel: 3 } }));

    await saleService.create({ items: [{ productId: COLA, quantity: 8 }] }, 'user-1');

    expect(inventoryAlerts.notifyLowStockCrossings).toHaveBeenCalledWith([
      { productId: COLA, before: 10, after: 2, reorderLevel: 3 },
    ]);
  });
});

describe('pure helpers', () => {
  it('computeLineTax rounds to 2 decimals and tolerates a missing rate', () => {
    expect(saleService.computeLineTax(33.33, 15)).toBe(5);
    expect(saleService.computeLineTax(100, undefined)).toBe(0);
    expect(saleService.computeLineTax(100, '12.5')).toBe(12.5);
  });

  it('roundMoney avoids floating-point drift', () => {
    expect(saleService.roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(saleService.roundMoney(1.005)).toBe(1.01);
  });
});
