/**
 * RETAILQ - Validation Normalization & Global Prisma Error Mapping Tests
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/env', () => ({ isDevelopment: () => false }));
jest.mock('../src/config/db', () => ({
  prisma: {
    product: { findUnique: jest.fn() },
    customer: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
  },
}));

const { prisma } = require('../src/config/db');
const { errorHandler } = require('../src/middlewares/error.middleware');
const productsValidation = require('../src/modules/products/products.validation');
const customersValidation = require('../src/modules/customers/customers.validation');
const suppliersValidation = require('../src/modules/suppliers/suppliers.validation');
const categoriesValidation = require('../src/modules/categories/categories.validation');

function mockRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe('Empty-string normalization in Zod schemas', () => {
  it('normalizes blank SKU to undefined (auto-gen) and uppercases/trims provided SKU', () => {
    const emptySku = productsValidation.createSchema.body.parse({
      sku: '   ',
      name: '  Organic Milk 1L  ',
      barcode: '   ',
      description: '',
      costPrice: 120,
      unitPrice: 150,
    });
    expect(emptySku.sku).toBeUndefined();
    expect(emptySku.name).toBe('Organic Milk 1L');
    expect(emptySku.barcode).toBeNull();
    expect(emptySku.description).toBeNull();

    const givenSku = productsValidation.createSchema.body.parse({
      sku: '  bev-102 ',
      name: 'Juice',
      barcode: '',
      costPrice: 50,
      unitPrice: 80,
    });
    expect(givenSku.sku).toBe('BEV-102');
    expect(givenSku.barcode).toBeNull();
  });

  it('rejects negative prices in productsValidation', () => {
    expect(() =>
      productsValidation.createSchema.body.parse({
        name: 'Bad Price',
        costPrice: -10,
        unitPrice: 20,
      })
    ).toThrow();
  });

  it('normalizes optional blank email/phone/address to null across customers, suppliers, and categories', () => {
    const cust = customersValidation.createSchema.body.parse({
      fullName: ' Walk-in Guest ',
      email: ' ',
      phone: '',
      address: '  ',
    });
    expect(cust.fullName).toBe('Walk-in Guest');
    expect(cust.email).toBeNull();
    expect(cust.phone).toBeNull();
    expect(cust.address).toBeNull();

    const sup = suppliersValidation.createSchema.body.parse({
      name: 'Fresh Farms',
      contactPerson: '',
      email: '',
      phone: '',
    });
    expect(sup.contactPerson).toBeNull();
    expect(sup.email).toBeNull();
    expect(sup.phone).toBeNull();

    const cat = categoriesValidation.createSchema.body.parse({
      name: 'Snacks',
      description: '  ',
      parentId: '',
    });
    expect(cat.description).toBeNull();
    expect(cat.parentId).toBeNull();
  });
});

describe('Global Prisma errorHandler', () => {
  beforeEach(() => jest.clearAllMocks());

  it('maps P2002 on products_sku_key into a friendly field-level conflict with conflicting product name', async () => {
    prisma.product.findUnique.mockResolvedValue({ name: 'Milk 1L', sku: 'ABC-1' });
    const res = mockRes();
    await errorHandler(
      { code: 'P2002', meta: { target: 'products_sku_key' } },
      { method: 'POST', originalUrl: '/api/v1/products', baseUrl: '/api/v1/products', path: '/', body: { sku: 'abc-1' } },
      res,
      jest.fn()
    );
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: expect.stringContaining("SKU 'ABC-1' is already used by product 'Milk 1L'"),
        errors: [expect.objectContaining({ field: 'sku' })],
      })
    );
  });

  it('maps P2002 on products_barcode_key into a barcode field error', async () => {
    prisma.product.findUnique.mockResolvedValue({ name: 'Cola 500ml', barcode: '890123' });
    const res = mockRes();
    await errorHandler(
      { code: 'P2002', meta: { target: 'products_barcode_key' } },
      { method: 'POST', originalUrl: '/api/v1/products', baseUrl: '/api/v1/products', path: '/', body: { barcode: '890123' } },
      res,
      jest.fn()
    );
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].errors).toEqual([expect.objectContaining({ field: 'barcode' })]);
  });

  it('maps P2003 and P2025 cleanly', async () => {
    const resFk = mockRes();
    await errorHandler(
      { code: 'P2003', meta: { field_name: 'category_id' } },
      { method: 'POST', originalUrl: '/api/v1/products', body: {} },
      resFk,
      jest.fn()
    );
    expect(resFk.status).toHaveBeenCalledWith(400);
    expect(resFk.json.mock.calls[0][0].errors).toEqual([expect.objectContaining({ field: 'categoryId' })]);

    const resNf = mockRes();
    await errorHandler(
      { code: 'P2025' },
      { method: 'GET', originalUrl: '/api/v1/products/x' },
      resNf,
      jest.fn()
    );
    expect(resNf.status).toHaveBeenCalledWith(404);
  });
});
