/**
 * RETAILQ - Import Service Tests
 *  - SALES preview now validates like execute() does (per invoice:
 *    row rules, duplicate invoices, unknown SKUs, simulated stock).
 *  - Stale PENDING/PROCESSING imports are recovered after a crash.
 *
 * Repositories and notifications are mocked; no database is needed.
 */
jest.mock('../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../src/config/env', () => ({ IMPORT_STALE_AFTER_MINUTES: 30, isDevelopment: () => false }));
jest.mock('../src/config/db', () => ({
  prisma: {
    product: { findMany: jest.fn() },
    customer: { findMany: jest.fn() },
  },
}));
jest.mock('../src/modules/notifications/notifications.service', () => ({ notifyUsers: jest.fn() }));
jest.mock('../src/modules/sales/sales.repository', () => ({ findByInvoiceNumber: jest.fn() }));
jest.mock('../src/modules/sales/sales.service', () => ({ create: jest.fn() }));
jest.mock('../src/modules/imports/imports.repository', () => ({
  findExistingInvoiceNumbers: jest.fn(),
  findProductBySku: jest.fn(),
  findProductByName: jest.fn(),
  findProductBySkuOrBarcode: jest.fn(),
  createImportedProduct: jest.fn(),
  findCustomerByEmailOrPhone: jest.fn(),
  findCustomerByName: jest.fn(),
  findInventoryByProductId: jest.fn(),
  upsertInventoryIncrement: jest.fn(),
  findCategoryByName: jest.fn(),
  createCategory: jest.fn(),
  findSupplierByName: jest.fn(),
  createSupplier: jest.fn(),
  createProduct: jest.fn(),
  createCustomer: jest.fn(),
  createLog: jest.fn(),
  markProcessing: jest.fn(),
  updateProgress: jest.fn(),
  markCompleted: jest.fn(),
  markFailed: jest.fn(),
  findStaleInProgress: jest.fn(),
  markStale: jest.fn(),
}));

const importRepository = require('../src/modules/imports/imports.repository');
const notificationService = require('../src/modules/notifications/notifications.service');
const saleRepository = require('../src/modules/sales/sales.repository');
const saleService = require('../src/modules/sales/sales.service');
const importService = require('../src/modules/imports/imports.service');

const HEADER = 'invoiceNumber,saleDate,productSku,quantity,paymentMethod,status';
const csvFile = (...lines) => ({ buffer: Buffer.from([HEADER, ...lines].join('\n')), originalname: 'sales.csv' });

const PRODUCTS = {
  COLA: { id: 'p-cola', sku: 'COLA', name: 'Cola', unitPrice: 65 },
  CHIPS: { id: 'p-chips', sku: 'CHIPS', name: 'Chips', unitPrice: 120 },
};
const STOCK = { 'p-cola': 10, 'p-chips': 100 };

beforeEach(() => {
  jest.resetAllMocks();
  importRepository.findExistingInvoiceNumbers.mockResolvedValue(new Set());
  importRepository.findProductBySku.mockImplementation(async (sku) => PRODUCTS[sku] || null);
  importRepository.findProductBySkuOrBarcode.mockImplementation(async (sku) => PRODUCTS[sku] || null);
  importRepository.findProductByName.mockImplementation(async (name) =>
    Object.values(PRODUCTS).find((p) => p.name.toLowerCase() === String(name).toLowerCase()) || null
  );
  importRepository.createImportedProduct.mockImplementation(async ({ sku, name, unitPrice }) => ({
    id: `imp-${sku}`,
    sku,
    name,
    unitPrice,
  }));
  importRepository.findCustomerByEmailOrPhone.mockResolvedValue(null);
  importRepository.findInventoryByProductId.mockImplementation(async (productId) =>
    productId in STOCK ? { productId, quantity: STOCK[productId] } : null
  );
  saleRepository.findByInvoiceNumber.mockResolvedValue(null);
  saleService.create.mockImplementation(async (payload) => ({ id: `sale-${payload.invoiceNumber}`, ...payload }));
  notificationService.notifyUsers.mockResolvedValue(1);
  importService.activeImportIds.clear();
});

describe('SALES preview & flexible CSV import', () => {
  it('reports a clean file as fully valid', async () => {
    const preview = await importService.preview('SALES', csvFile('INV-1,2026-10-01,COLA,2,CASH,COMPLETED', 'INV-2,2026-10-02,CHIPS,5,CARD,COMPLETED'));

    expect(preview.validRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
    expect(preview.duplicateRows).toBe(0);
    expect(preview.saleGroupsSummary).toMatchObject({ totalInvoices: 2, validInvoices: 2, invalidInvoices: 0, duplicateInvoices: 0 });
  });

  it('flags row-level problems that execute() would reject (bad date, bad quantity, bad payment method)', async () => {
    const preview = await importService.preview(
      'SALES',
      csvFile('INV-1,not-a-date,COLA,2,CASH,COMPLETED', 'INV-2,2026-10-02,CHIPS,0,CARD,COMPLETED', 'INV-3,2026-10-02,CHIPS,1,BARTER,COMPLETED')
    );

    expect(preview.validRows).toBe(0);
    expect(preview.invalidRows).toBe(3);
    expect(preview.sample[0].errors[0]).toMatch(/Sale Date/);
    expect(preview.sample[1].errors[0]).toMatch(/Quantity/);
    expect(preview.sample[2].errors[0]).toMatch(/Payment Method/);
  });

  it('accepts repeated/duplicate SALES transactions cleanly and preserves original invoice reference on collision', async () => {
    saleRepository.findByInvoiceNumber.mockResolvedValueOnce({ id: 'old-sale', invoiceNumber: 'INV-1' });

    const preview = await importService.preview('SALES', csvFile('INV-1,2026-10-01,COLA,2,CASH,COMPLETED', 'INV-1,2026-10-01,COLA,2,CASH,COMPLETED'));
    expect(preview.duplicateRows).toBe(0);
    expect(preview.validRows).toBe(2);

    const groups = importService.groupSalesRows(
      { invoiceNumber: 'invoiceNumber', saleDate: 'saleDate', productSku: 'productSku', quantity: 'quantity' },
      [{ invoiceNumber: 'INV-1', saleDate: '2026-10-01', productSku: 'COLA', quantity: '2' }]
    );
    const outcome = await importService.importSaleGroup(groups[0], 'user-1', false);

    expect(outcome.skipped).toBe(false);
    expect(saleService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceNumber: expect.stringMatching(/^INV-1-R[A-F0-9]{4}$/),
        notes: expect.stringContaining('Original ref: INV-1'),
      }),
      'user-1',
      { isImport: true }
    );
  });

  it('flags unknown product SKU when no Unit Price is provided', async () => {
    const preview = await importService.preview('SALES', csvFile('INV-1,2026-10-01,NOPE,2,CASH,COMPLETED'));

    expect(preview.invalidRows).toBe(1);
    expect(preview.sample[0].errors[0]).toContain('No product found for SKU "NOPE"');
  });

  it('rejects every line of a multi-line invoice when one of its lines is invalid', async () => {
    const preview = await importService.preview(
      'SALES',
      csvFile('INV-1,2026-10-01,COLA,2,CASH,COMPLETED', 'INV-1,2026-10-01,NOPE,1,CASH,COMPLETED')
    );

    expect(preview.validRows).toBe(0);
    expect(preview.invalidRows).toBe(2);
    expect(preview.sample[0].errors[0]).toMatch(/whole invoice will not be imported/);
    expect(preview.saleGroupsSummary).toMatchObject({ totalInvoices: 1, invalidInvoices: 1 });
  });

  it('lists problem transactions first in the summary', async () => {
    const preview = await importService.preview(
      'SALES',
      csvFile('INV-1,2026-10-01,COLA,1,CASH,COMPLETED', 'INV-2,bad,COLA,1,CASH,COMPLETED')
    );

    expect(preview.saleGroupsSummary.sampleInvoices[0]).toMatchObject({ invoiceNumber: 'INV-2', status: 'invalid', isValid: false });
    expect(preview.saleGroupsSummary.sampleInvoices[0].errors.length).toBeGreaterThan(0);
  });

  it('accepts minimal CSV (Product, Price) with missing optional fields and auto-defaults', async () => {
    const minimalCsv = {
      originalname: 'basic-sales.csv',
      buffer: Buffer.from('Product,Price\nLipstick,1200\nFoundation,2500\nLipstick,1200\n'),
    };
    const preview = await importService.preview('SALES', minimalCsv);

    expect(preview.validRows).toBe(3);
    expect(preview.invalidRows).toBe(0);
    expect(preview.duplicateRows).toBe(0);
    expect(preview.mappingSummary.recognizedFields.map((f) => f.field)).toEqual(
      expect.arrayContaining(['productName', 'unitPrice'])
    );
    expect(preview.mappingSummary.missingOptionalFields.map((d) => d.field)).toEqual(
      expect.arrayContaining(['quantity', 'saleDate', 'paymentMethod', 'invoiceNumber'])
    );
    expect(preview.sample[0].data.quantity).toBe('1');
    expect(preview.sample[0].data.paymentMethod).toBe('CASH');
    expect(preview.sample[0].data.totalAmount).toBe('1200');
  });

  it('accepts aliased columns (Item, Unit Price, Units) and detailed sales CSV formats', async () => {
    const aliasCsv = {
      originalname: 'aliases.csv',
      buffer: Buffer.from('Item,Unit Price,Units,Payment\nLipstick,1200,2,Cash\nFoundation,2500,1,Credit Card\n'),
    };
    const preview = await importService.preview('SALES', aliasCsv);

    expect(preview.validRows).toBe(2);
    expect(preview.sample[0].data).toMatchObject({
      productName: 'Lipstick',
      unitPrice: '1200',
      quantity: '2',
      totalAmount: '2400',
      paymentMethod: 'CASH',
    });
    expect(preview.sample[1].data.paymentMethod).toBe('CARD');
  });

  it('handles mixed valid and invalid rows and imports valid ones', async () => {
    const mixedRows = [
      { Product: 'Lipstick', Price: '1200', Qty: '2' },
      { Product: 'BadItem', Price: '-50', Qty: '1' },
      { Product: 'Foundation', Price: '2500', Qty: '1' },
    ];
    await importService.processInBackground(
      'log-mix',
      'SALES',
      require('../src/modules/imports/imports.config').getImportConfig('SALES'),
      { productName: 'Product', unitPrice: 'Price', quantity: 'Qty' },
      mixedRows,
      'user-1',
      false,
      'mixed.csv',
      { batchTag: 'TEST', importDate: '2026-11-28' }
    );

    expect(importRepository.markCompleted).toHaveBeenCalledWith(
      'log-mix',
      expect.objectContaining({
        importedRows: 2,
        skippedRows: 0,
        failedRows: 1,
      })
    );
  });

  it('generates distinct SALES demo datasets with unique batch IDs across repeated calls', async () => {
    const { prisma } = require('../src/config/db');
    prisma.product.findMany.mockResolvedValue([
      { id: 'p-1', sku: 'COLA-500', name: 'Cola Classic', unitPrice: 65, inventory: { quantity: 80 } },
      { id: 'p-2', sku: 'CHIPS-150', name: 'Salted Chips', unitPrice: 120, inventory: { quantity: 60 } },
      { id: 'p-3', sku: 'JUICE-250', name: 'Mango Juice', unitPrice: 95, inventory: { quantity: 40 } },
    ]);
    prisma.customer.findMany.mockResolvedValue([
      { id: 'c-1', email: 'ali@example.com', phone: '03001112222' },
    ]);

    const first = await importService.getDemoDatasetCsv('SALES', { days: 14, rowCount: 15 });
    const second = await importService.getDemoDatasetCsv('SALES', { days: 14, rowCount: 15 });

    expect(first.batchId).toMatch(/^BATCH-/);
    expect(second.batchId).toMatch(/^BATCH-/);
    expect(first.batchId).not.toBe(second.batchId);
    expect(first.csv).not.toBe(second.csv);
    expect(first.fileName).toContain(first.batchId);
    expect(second.fileName).toContain(second.batchId);
  });
});

describe('importSaleGroup validation', () => {
  it('throws on a structurally invalid invoice before touching the database', async () => {
    const group = importService.groupSalesRows(
      { invoiceNumber: 'invoiceNumber', saleDate: 'saleDate', productSku: 'productSku', quantity: 'quantity' },
      [{ invoiceNumber: 'INV-9', saleDate: 'garbage', productSku: 'COLA', quantity: '1' }]
    )[0];

    await expect(importService.importSaleGroup(group, 'user-1', true)).rejects.toThrow(/Sale Date must be a valid date/);
  });
});

describe('recoverStaleImports', () => {
  const NOW = new Date('2026-10-05T12:00:00Z');
  const stale = (id, extra = {}) => ({ id, importedById: `user-${id}`, fileName: `${id}.csv`, type: 'SALES', ...extra });

  it('looks for imports older than the stale window', async () => {
    importRepository.findStaleInProgress.mockResolvedValue([]);

    await importService.recoverStaleImports({ now: NOW, staleAfterMinutes: 30 });

    expect(importRepository.findStaleInProgress).toHaveBeenCalledWith(new Date('2026-10-05T11:30:00Z'));
  });

  it('marks abandoned imports FAILED and tells the user who started them', async () => {
    importRepository.findStaleInProgress.mockResolvedValue([stale('a')]);
    importRepository.markStale.mockResolvedValue(1);

    const recovered = await importService.recoverStaleImports({ now: NOW, staleAfterMinutes: 30 });

    expect(recovered).toBe(1);
    expect(importRepository.markStale).toHaveBeenCalledWith('a', expect.stringContaining('interrupted'));
    expect(notificationService.notifyUsers).toHaveBeenCalledWith(
      ['user-a'],
      expect.objectContaining({ type: 'ALERT', title: expect.stringContaining('a.csv') })
    );
  });

  it('never touches an import still running in THIS process', async () => {
    importService.activeImportIds.add('running');
    importRepository.findStaleInProgress.mockResolvedValue([stale('running'), stale('orphan')]);
    importRepository.markStale.mockResolvedValue(1);

    const recovered = await importService.recoverStaleImports({ now: NOW });

    expect(recovered).toBe(1);
    expect(importRepository.markStale).toHaveBeenCalledTimes(1);
    expect(importRepository.markStale).toHaveBeenCalledWith('orphan', expect.any(String));
  });

  it('skips (and does not notify for) an import that finished in the meantime', async () => {
    importRepository.findStaleInProgress.mockResolvedValue([stale('late')]);
    importRepository.markStale.mockResolvedValue(0); // status guard matched no row

    const recovered = await importService.recoverStaleImports({ now: NOW });

    expect(recovered).toBe(0);
    expect(notificationService.notifyUsers).not.toHaveBeenCalled();
  });
});

describe('notifyImportOutcome', () => {
  it('sends a SUCCESS notification for a clean import', async () => {
    await importService.notifyImportOutcome('u1', { fileName: 'p.csv', type: 'PRODUCTS', status: 'COMPLETED', imported: 5, skipped: 0, failed: 0 });

    expect(notificationService.notifyUsers).toHaveBeenCalledWith(['u1'], expect.objectContaining({ type: 'SUCCESS' }));
  });

  it('sends a WARNING when some rows failed but others imported', async () => {
    await importService.notifyImportOutcome('u1', { fileName: 'p.csv', type: 'PRODUCTS', status: 'COMPLETED', imported: 4, skipped: 0, failed: 1 });

    expect(notificationService.notifyUsers).toHaveBeenCalledWith(['u1'], expect.objectContaining({ type: 'WARNING' }));
  });

  it('sends an ALERT when the import failed outright', async () => {
    await importService.notifyImportOutcome('u1', { fileName: 'p.csv', type: 'PRODUCTS', fatalError: 'disk full' });

    expect(notificationService.notifyUsers).toHaveBeenCalledWith(
      ['u1'],
      expect.objectContaining({ type: 'ALERT', message: expect.stringContaining('disk full') })
    );
  });
});

describe('PRODUCTS, CUSTOMERS & INVENTORY duplicate acceptance & flexible import handling', () => {
  it('flags in-file duplicate barcodes and DB duplicate barcodes in PRODUCTS preview', async () => {
    importRepository.findProductBySkuOrBarcode.mockImplementation(async (_sku, barcode) =>
      barcode === '200000001001' ? { id: 'p-db', sku: 'OTHER-SKU', barcode } : null
    );

    const csv = {
      originalname: 'products.csv',
      buffer: Buffer.from(
        [
          'sku,name,categoryName,costPrice,unitPrice,barcode',
          'SKU-1,Item One,Drinks,10,20,200000001001',
          'SKU-2,Item Two,Drinks,10,20,200000001002',
          'SKU-3,Item Dup Barcode,Drinks,10,20,200000001002',
          'SKU-4,,Drinks,-5,20,200000001004',
        ].join('\n')
      ),
    };

    const preview = await importService.preview('PRODUCTS', csv);
    expect(preview.validRows).toBe(1);
    expect(preview.duplicateRows).toBe(2);
    expect(preview.duplicatesAccepted).toBe(2);
    expect(preview.invalidRows).toBe(1);
    expect(preview.sample[0]).toMatchObject({ isDuplicate: true, duplicateReason: 'Already exists in the database' });
    expect(preview.sample[2]).toMatchObject({ isDuplicate: true, duplicateReason: 'Duplicate within this file' });
    expect(preview.sample[3].errors.length).toBeGreaterThan(0);
  });

  it('accepts duplicate PRODUCTS by auto-suffixing colliding SKUs/barcodes and isolates invalid rows', async () => {
    importRepository.findCategoryByName.mockResolvedValue({ id: 'cat-1', name: 'Drinks' });
    importRepository.findProductBySku.mockImplementation(async (sku) =>
      sku === 'SKU-DUP-DB' ? { id: 'p-existing', sku } : null
    );
    importRepository.findProductBySkuOrBarcode.mockImplementation(async (sku, barcode) =>
      sku === 'SKU-DUP-DB' || barcode === '200000001001' ? { id: 'p-existing' } : null
    );
    let createdCounter = 0;
    importRepository.createProduct.mockImplementation(async (data) => {
      createdCounter += 1;
      return { id: `created-${createdCounter}`, ...data };
    });

    const rows = [
      { sku: 'SKU-DUP-DB', name: 'Existing SKU', categoryName: 'Drinks', costPrice: '10', unitPrice: '20', barcode: '999' },
      { sku: 'SKU-DUP-BC', name: 'Existing Barcode', categoryName: 'Drinks', costPrice: '10', unitPrice: '20', barcode: '200000001001' },
      { sku: 'SKU-GOOD-1', name: 'Valid Product', categoryName: 'Drinks', costPrice: '15', unitPrice: '25', barcode: '200000001099' },
      { sku: 'SKU-GOOD-2', name: 'Infile Dup Barcode', categoryName: 'Drinks', costPrice: '15', unitPrice: '25', barcode: '200000001099' },
      { sku: 'SKU-BAD', name: '', categoryName: 'Drinks', costPrice: 'abc', unitPrice: '25', barcode: '200000001088' },
    ];
    const headerMap = {
      sku: 'sku',
      name: 'name',
      categoryName: 'categoryName',
      costPrice: 'costPrice',
      unitPrice: 'unitPrice',
      barcode: 'barcode',
    };

    await importService.processInBackground(
      'log-1',
      'PRODUCTS',
      { allColumns: ['sku', 'name', 'categoryName', 'costPrice', 'unitPrice', 'barcode'] },
      headerMap,
      rows,
      'user-1',
      false,
      'demo.csv'
    );

    expect(importRepository.createProduct).toHaveBeenCalledTimes(4);
    expect(importRepository.createProduct.mock.calls[0][0].sku).toMatch(/^SKU-DUP-DB-D[A-F0-9]{4}$/);
    expect(importRepository.createProduct.mock.calls[1][0].barcode).toMatch(/^200000001001-D[A-F0-9]{4}$/);
    expect(importRepository.markCompleted).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({
        importedRows: 4,
        skippedRows: 0,
        failedRows: 1,
        createdRecordIds: ['created-1', 'created-2', 'created-3', 'created-4'],
        errorLog: expect.objectContaining({
          summary: expect.objectContaining({ duplicatesAccepted: 3 }),
        }),
      })
    );
  });

  it('detects CUSTOMERS in-file duplicate phone numbers and resolves collisions without skipping', async () => {
    const csv = {
      originalname: 'customers.csv',
      buffer: Buffer.from(
        [
          'fullName,email,phone',
          'Alice,alice@example.com,03001112222',
          'Bob,bob@example.com,03001112222',
          'Carol,carol@example.com,03003334444',
        ].join('\n')
      ),
    };

    const preview = await importService.preview('CUSTOMERS', csv);
    expect(preview.validRows).toBe(2);
    expect(preview.duplicateRows).toBe(1);
    expect(preview.sample[1]).toMatchObject({ isDuplicate: true, duplicateReason: 'Duplicate within this file' });

    let custCount = 0;
    importRepository.createCustomer.mockImplementation(async (data) => {
      custCount += 1;
      return { id: `cust-${custCount}`, ...data };
    });

    await importService.processInBackground(
      'log-cust',
      'CUSTOMERS',
      require('../src/modules/imports/imports.config').getImportConfig('CUSTOMERS'),
      { fullName: 'fullName', email: 'email', phone: 'phone' },
      [
        { fullName: 'Alice', email: 'alice@example.com', phone: '03001112222' },
        { fullName: 'Bob', email: 'alice@example.com', phone: '03001112222' },
      ],
      'user-1',
      false,
      'customers.csv'
    );
    expect(importRepository.createCustomer).toHaveBeenCalledTimes(2);
    expect(importRepository.createCustomer.mock.calls[1][0].email).toMatch(/^alice\+d[a-f0-9]{4}@example\.com$/);
    expect(importRepository.createCustomer.mock.calls[1][0].phone).toMatch(/^03001112222-D[A-F0-9]{4}$/);
  });

  it('parses mixed date formats (ISO, DD/MM/YYYY, MM/DD/YYYY, DD-MMM-YYYY, Excel serial) & currency numbers', () => {
    expect(importService.parseFlexibleNumber('Rs. 1,200')).toBe('1200');
    expect(importService.parseFlexibleNumber('$99.50')).toBe('99.50');
    expect(importService.parseFlexibleNumber('-Rs. 45.25')).toBe('-45.25');
    expect(importService.parseFlexibleNumber('10%')).toBe('10');
    expect(importService.parseFlexibleNumber('abc')).toBe('abc');

    expect(importService.parseFlexibleDate('28/11/2026')).toBe('2026-11-28');
    expect(importService.parseFlexibleDate('11/28/2026')).toBe('2026-11-28');
    expect(importService.parseFlexibleDate('28-Nov-2026')).toBe('2026-11-28');
    expect(importService.parseFlexibleDate('46350')).toBe('2026-11-24');
    expect(importService.parseFlexibleDate('2026-11-28T16:30:00')).toBe('2026-11-28T16:30:00');
  });

  it('supports manual columnMapping override and minimal PRODUCTS & CUSTOMERS files', async () => {
    const customCsv = {
      originalname: 'custom-products.csv',
      buffer: Buffer.from('Title Tag,Retail Tag,Qty Available\nCeramic Mug,Rs. 450,25\n'),
    };
    const unmappedPreview = await importService.preview('PRODUCTS', customCsv);
    expect(unmappedPreview.missingColumns).toEqual(expect.arrayContaining(['name', 'unitPrice']));
    expect(unmappedPreview.mappingSummary.detectedColumns).toEqual(['Title Tag', 'Retail Tag', 'Qty Available']);

    const preview = await importService.preview('PRODUCTS', customCsv, {
      columnMapping: { name: 'Title Tag', unitPrice: 'Retail Tag', stock: 'Qty Available' },
    });
    expect(preview.validRows).toBe(1);
    expect(preview.sample[0].data).toMatchObject({
      name: 'Ceramic Mug',
      unitPrice: '450',
      stock: '25',
      categoryName: 'General',
      costPrice: '0',
    });

    const minCustPreview = await importService.preview('CUSTOMERS', {
      originalname: 'min-customers.csv',
      buffer: Buffer.from('Customer\nWalkin Buyer\n'),
    });
    expect(minCustPreview.validRows).toBe(1);
    expect(minCustPreview.sample[0].data.fullName).toBe('Walkin Buyer');
  });

  it('merges duplicate INVENTORY restock rows and auto-creates unknown products', async () => {
    importRepository.findCategoryByName.mockResolvedValue({ id: 'cat-gen', name: 'General' });
    importRepository.upsertInventoryIncrement.mockImplementation(async ({ productId, deltaQuantity }) => ({
      record: { id: `inv-${productId}`, productId, quantity: deltaQuantity },
      wasUpdated: productId === 'p-cola',
      previousQuantity: productId === 'p-cola' ? 10 : 0,
      newQuantity: productId === 'p-cola' ? 10 + deltaQuantity : deltaQuantity,
    }));

    const invPreview = await importService.preview('INVENTORY', {
      originalname: 'restock.csv',
      buffer: Buffer.from('Item,Restock Qty\nCola,15\nNew Snack Bar,30\n'),
    });
    expect(invPreview.validRows).toBe(1);
    expect(invPreview.duplicateRows).toBe(1);
    expect(invPreview.autoCreatedCount).toBe(1);

    await importService.processInBackground(
      'log-inv',
      'INVENTORY',
      require('../src/modules/imports/imports.config').getImportConfig('INVENTORY'),
      { productName: 'Item', quantity: 'Restock Qty' },
      [
        { Item: 'Cola', 'Restock Qty': '15' },
        { Item: 'New Snack Bar', 'Restock Qty': '30' },
      ],
      'user-1',
      false,
      'restock.csv',
      { inventoryMode: 'add' }
    );

    expect(importRepository.createImportedProduct).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'New Snack Bar', categoryName: 'General' })
    );
    expect(importRepository.upsertInventoryIncrement).toHaveBeenCalledTimes(2);
    expect(importRepository.markCompleted).toHaveBeenCalledWith(
      'log-inv',
      expect.objectContaining({
        importedRows: 2,
        failedRows: 0,
      })
    );
  });

  it('rejects invalid numeric fields in PRODUCTS and SALES validation', async () => {
    const prodPreview = await importService.preview('PRODUCTS', {
      originalname: 'bad-products.csv',
      buffer: Buffer.from('sku,name,categoryName,costPrice,unitPrice,taxRate\nS1,Prod,Drinks,10,20,150'),
    });
    expect(prodPreview.invalidRows).toBe(1);
    expect(prodPreview.sample[0].errors.join(' ')).toMatch(/Tax Rate/);

    const salesPreview = await importService.preview('SALES', {
      originalname: 'bad-sales.csv',
      buffer: Buffer.from('invoiceNumber,saleDate,productSku,quantity,unitPrice,discount\nINV-1,2026-11-01,COLA,2,-5,-1'),
    });
    expect(salesPreview.invalidRows).toBe(1);
    expect(salesPreview.sample[0].errors.join(' ')).toMatch(/Unit Price.*Discount/);
  });

  it('fetches and parses CSV files via URL in fetchFileFromUrl', async () => {
    const axios = require('axios');
    const spy = jest.spyOn(axios, 'get').mockResolvedValue({
      data: Buffer.from('sku,name,categoryName,costPrice,unitPrice\nURL-1,Remote Cola,Drinks,10,20\n'),
      headers: { 'content-type': 'text/csv' },
    });
    try {
      const file = await importService.fetchFileFromUrl('https://example.com/demo.csv');
      const preview = await importService.preview('PRODUCTS', file);
      expect(preview.validRows).toBe(1);
      expect(preview.sample[0].data.sku).toBe('URL-1');
    } finally {
      spy.mockRestore();
    }
  });
});
