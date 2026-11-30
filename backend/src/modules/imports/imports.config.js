/**
 * RETAILQ - Sales Import Center: Type Configuration
 * Defines, per import type, the CSV/Excel column contract (required
 * columns, sample template rows) and a realistic demo dataset
 * generator. Kept separate from imports.service.js so the column
 * contract is easy to review/change on its own.
 *
 * Column names are case-insensitive and trimmed when a file is
 * parsed (see imports.service.js normalizeRow()).
 */

const crypto = require('crypto');
const { flattenProducts, SUPPLIERS } = require('../../../prisma/seeders/demo-catalog');

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickMany(arr, count) {
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function isoDate(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

// ---- PRODUCTS ----
const PRODUCTS_CONFIG = {
  label: 'Products',
  requiredColumns: ['name', 'unitPrice'],
  allColumns: [
    'sku',
    'name',
    'description',
    'categoryName',
    'supplierName',
    'unit',
    'costPrice',
    'unitPrice',
    'taxRate',
    'barcode',
    'stock',
  ],
  columnAliases: {
    sku: ['sku', 'productsku', 'productcode', 'itemcode', 'code', 'skucode'],
    name: ['name', 'productname', 'product', 'item', 'itemname', 'title', 'itemtitle', 'merchandise', 'goods', 'goodsname', 'articlename', 'producttitle', 'productlabel'],
    description: ['description', 'desc', 'details', 'notes', 'productdescription'],
    categoryName: ['categoryname', 'category', 'cat', 'department', 'dept', 'group', 'productcategory', 'type'],
    supplierName: ['suppliername', 'supplier', 'vendor', 'brand', 'manufacturer', 'distributor'],
    unit: ['unit', 'uom', 'unitofmeasure', 'packunit'],
    costPrice: ['costprice', 'cost', 'purchaseprice', 'buyprice', 'wholesaleprice', 'unitcost'],
    unitPrice: ['unitprice', 'price', 'sellingprice', 'sellingrate', 'saleprice', 'salerate', 'retailprice', 'retailrate', 'unitrate', 'rate', 'mrp', 'mrpprice', 'amount'],
    taxRate: ['taxrate', 'tax', 'vat', 'gst', 'salestax'],
    barcode: ['barcode', 'ean', 'upc', 'gtin', 'isbn'],
    stock: ['stock', 'stockquantity', 'quantity', 'qty', 'onhand', 'initialstock', 'units'],
  },
  fieldLabels: {
    sku: 'SKU',
    name: 'Product Name',
    description: 'Description',
    categoryName: 'Category',
    supplierName: 'Supplier',
    unit: 'Unit',
    costPrice: 'Cost Price',
    unitPrice: 'Selling Price',
    taxRate: 'Tax Rate (%)',
    barcode: 'Barcode',
    stock: 'Initial Stock',
  },
  templateRows: [
    {
      sku: 'BEV-COLA-500',
      name: 'Cola Classic 500ml',
      description: 'Carbonated soft drink, 500ml bottle',
      categoryName: 'Soft Drinks',
      supplierName: 'Metro Beverage Co.',
      unit: 'pcs',
      costPrice: '45.00',
      unitPrice: '65.00',
      taxRate: '5',
      barcode: '8901030875021',
      stock: '120',
    },
    {
      sku: 'SNK-CHIPS-150',
      name: 'Salted Potato Chips 150g',
      description: 'Crispy salted potato chips',
      categoryName: 'Chips & Crisps',
      supplierName: 'Prime Foods Wholesale',
      unit: 'pcs',
      costPrice: '80.00',
      unitPrice: '120.00',
      taxRate: '5',
      barcode: '8901030875038',
      stock: '80',
    },
  ],
  demoRowCount: 40,
  // Draws from the same named-product catalog the DB seeder uses
  // (prisma/seeders/demo-catalog.js), so a CSV downloaded here and
  // imported produces products that look like the rest of the demo
  // data - not generic "Demo Product 1..40" placeholders.
  generateDemoRows: () => {
    const allProducts = flattenProducts();
    const chosen = pickMany(allProducts, Math.min(40, allProducts.length));
    const batchTag = crypto.randomBytes(2).toString('hex').toUpperCase();
    return chosen.map((p, i) => {
      const cost = randomInt(30, 300);
      return {
        sku: `DEMO-${batchTag}-${p.subcategoryName.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, '0')}`,
        name: p.name,
        description: `${p.name} - imported via the Sales Import Center demo dataset.`,
        categoryName: p.subcategoryName,
        supplierName: pick(SUPPLIERS).name,
        unit: 'pcs',
        costPrice: String(cost),
        unitPrice: String(Math.round(cost * (1.25 + Math.random() * 0.35))),
        taxRate: '5',
        barcode: `200${randomInt(10, 99)}${String(100000 + i * 7)}`,
        stock: String(randomInt(25, 180)),
      };
    });
  },
};

// ---- CUSTOMERS ----
const CUSTOMERS_CONFIG = {
  label: 'Customers',
  requiredColumns: ['fullName'],
  allColumns: ['fullName', 'email', 'phone', 'address', 'loyaltyPoints'],
  columnAliases: {
    fullName: ['fullname', 'name', 'customername', 'customer', 'clientname', 'client', 'buyer', 'buyername', 'contactname'],
    email: ['email', 'customeremail', 'emailaddress', 'mail', 'emailid'],
    phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'cell', 'contact', 'telephone', 'tel', 'whatsapp'],
    address: ['address', 'streetaddress', 'location', 'city', 'shippingaddress', 'billingaddress'],
    loyaltyPoints: ['loyaltypoints', 'points', 'rewardpoints', 'loyalty', 'score'],
  },
  fieldLabels: {
    fullName: 'Full Name',
    email: 'Email',
    phone: 'Phone',
    address: 'Address',
    loyaltyPoints: 'Loyalty Points',
  },
  templateRows: [
    {
      fullName: 'Ayesha Raza',
      email: 'ayesha.raza@example.com',
      phone: '03001234567',
      address: 'House 12, Block C, Lahore',
      loyaltyPoints: '0',
    },
    {
      fullName: 'Bilal Hussain',
      email: 'bilal.hussain@example.com',
      phone: '03007654321',
      address: 'Flat 4B, DHA Phase 5, Karachi',
      loyaltyPoints: '150',
    },
  ],
  demoRowCount: 25,
  generateDemoRows: () => {
    const firstNames = ['Ali', 'Sara', 'Usman', 'Hina', 'Zain', 'Mehak', 'Hamza', 'Sana', 'Bilal', 'Ayesha', 'Tariq', 'Nadia'];
    const lastNames = ['Khan', 'Raza', 'Ahmed', 'Malik', 'Farooq', 'Iqbal', 'Sheikh', 'Butt', 'Qureshi', 'Siddiqui'];
    const batchTag = crypto.randomBytes(2).toString('hex').toLowerCase();
    const rows = [];
    for (let i = 1; i <= 25; i += 1) {
      const fullName = `${pick(firstNames)} ${pick(lastNames)}`;
      rows.push({
        fullName,
        email: `demo.${batchTag}.${i}@retailq-demo.com`,
        phone: `030${randomInt(10000000, 99999999)}`,
        address: `Street ${randomInt(1, 50)}, Demo Town`,
        loyaltyPoints: String(randomInt(0, 300)),
      });
    }
    return rows;
  },
};

// ---- INVENTORY ----
const INVENTORY_CONFIG = {
  label: 'Inventory',
  requiredColumns: [], // flexible: requires (sku OR productName) AND quantity (checked in imports.service.js)
  allColumns: [
    'sku',
    'productName',
    'quantity',
    'reorderLevel',
    'reorderQuantity',
    'location',
    'categoryName',
    'costPrice',
    'unitPrice',
  ],
  columnAliases: {
    sku: ['sku', 'productsku', 'productcode', 'itemcode', 'code', 'barcode'],
    productName: ['productname', 'product', 'item', 'itemname', 'name', 'title', 'itemtitle', 'merchandise', 'goods', 'goodsname', 'producttitle'],
    quantity: ['quantity', 'qty', 'stock', 'onhand', 'count', 'units', 'restockqty', 'addqty', 'qtyadded', 'addedstock', 'stockquantity'],
    reorderLevel: ['reorderlevel', 'minstock', 'reorderpoint', 'minqty', 'threshold'],
    reorderQuantity: ['reorderquantity', 'reorderqty', 'restockamount', 'orderqty'],
    location: ['location', 'warehouse', 'bin', 'aisle', 'shelf', 'store'],
    categoryName: ['categoryname', 'category', 'cat', 'department', 'group'],
    costPrice: ['costprice', 'cost', 'purchaseprice'],
    unitPrice: ['unitprice', 'price', 'sellingprice', 'sellingrate', 'saleprice', 'unitrate', 'rate'],
  },
  fieldLabels: {
    sku: 'SKU',
    productName: 'Product Name',
    quantity: 'Quantity',
    reorderLevel: 'Reorder Level',
    reorderQuantity: 'Reorder Qty',
    location: 'Location',
    categoryName: 'Category',
    costPrice: 'Cost Price',
    unitPrice: 'Selling Price',
  },
  templateRows: [
    {
      sku: 'BEV-COLA-500',
      productName: 'Cola Classic 500ml',
      quantity: '200',
      reorderLevel: '30',
      reorderQuantity: '100',
      location: 'Main Warehouse',
      categoryName: 'Soft Drinks',
      costPrice: '45.00',
      unitPrice: '65.00',
    },
    {
      sku: 'SNK-CHIPS-150',
      productName: 'Salted Potato Chips 150g',
      quantity: '150',
      reorderLevel: '25',
      reorderQuantity: '80',
      location: 'Main Warehouse',
      categoryName: 'Chips & Crisps',
      costPrice: '80.00',
      unitPrice: '120.00',
    },
  ],
  // Inventory demo rows are generated from whatever products already
  // exist at generation time (see imports.service.js), since every
  // row must reference a real SKU.
  demoRowCount: null,
};

// ---- SALES ----
// Supports both detailed multi-line invoices and flexible minimal CSVs
// (e.g. `Product, Price`, `Item, Unit Price, Units`, etc.). Each row
// imports as a valid unique transaction unless invalid.
const SALES_CONFIG = {
  label: 'Sales',
  requiredColumns: [], // flexible: needs at least `productSku` OR `productName` (checked in imports.service.js)
  allColumns: [
    'invoiceNumber',
    'saleDate',
    'productName',
    'productSku',
    'categoryName',
    'quantity',
    'unitPrice',
    'discount',
    'totalAmount',
    'paymentMethod',
    'status',
    'customerName',
    'customerEmail',
    'customerPhone',
  ],
  columnAliases: {
    invoiceNumber: ['invoicenumber', 'invoice', 'invoiceno', 'orderid', 'ordernumber', 'transactionid', 'txnid', 'receiptno', 'receiptnumber', 'reference'],
    saleDate: ['saledate', 'date', 'transactiondate', 'txndate', 'invoicedate', 'orderdate', 'purchasedate', 'timestamp'],
    productSku: ['productsku', 'sku', 'productcode', 'itemcode', 'code', 'barcode'],
    productName: ['productname', 'product', 'item', 'itemname', 'title', 'itemtitle', 'merchandise', 'goods', 'goodsname', 'producttitle'],
    categoryName: ['categoryname', 'category', 'cat', 'department', 'dept'],
    quantity: ['quantity', 'qty', 'units', 'count', 'qtysold', 'unitssold', 'pcs'],
    unitPrice: ['unitprice', 'price', 'sellingprice', 'sellingrate', 'saleprice', 'salerate', 'rate', 'amount', 'itemprice', 'unitrate', 'mrp'],
    discount: ['discount', 'discountamount', 'disc'],
    totalAmount: ['totalamount', 'total', 'linetotal', 'subtotal', 'grandtotal', 'revenue'],
    paymentMethod: ['paymentmethod', 'payment', 'paymenttype', 'paymethod', 'method'],
    status: ['status', 'salestatus'],
    customerName: ['customername', 'customer', 'buyername', 'buyer', 'client', 'clientname'],
    customerEmail: ['customeremail', 'email', 'buyeremail'],
    customerPhone: ['customerphone', 'phone', 'mobile', 'phonenumber'],
  },
  fieldLabels: {
    invoiceNumber: 'Invoice / Txn ID',
    saleDate: 'Sale Date',
    productName: 'Product Name',
    productSku: 'Product SKU',
    categoryName: 'Category',
    quantity: 'Quantity',
    unitPrice: 'Unit Price',
    discount: 'Discount',
    totalAmount: 'Total Amount',
    paymentMethod: 'Payment Method',
    status: 'Status',
    customerName: 'Customer Name',
    customerEmail: 'Customer Email',
    customerPhone: 'Customer Phone',
  },
  templateRows: [
    {
      invoiceNumber: 'EXT-INV-1001',
      saleDate: isoDate(2),
      productName: 'Cola Classic 500ml',
      productSku: 'BEV-COLA-500',
      categoryName: 'Soft Drinks',
      quantity: '2',
      unitPrice: '65.00',
      discount: '0',
      totalAmount: '130.00',
      paymentMethod: 'CASH',
      status: 'COMPLETED',
      customerName: 'Ayesha Raza',
      customerEmail: 'ayesha.raza@example.com',
      customerPhone: '',
    },
    {
      invoiceNumber: 'EXT-INV-1002',
      saleDate: isoDate(1),
      productName: 'Salted Potato Chips 150g',
      productSku: 'SNK-CHIPS-150',
      categoryName: 'Chips & Crisps',
      quantity: '3',
      unitPrice: '120.00',
      discount: '10',
      totalAmount: '350.00',
      paymentMethod: 'CARD',
      status: 'COMPLETED',
      customerName: '',
      customerEmail: '',
      customerPhone: '',
    },
  ],
  demoRowCount: null,
};

const IMPORT_CONFIGS = {
  PRODUCTS: PRODUCTS_CONFIG,
  CUSTOMERS: CUSTOMERS_CONFIG,
  INVENTORY: INVENTORY_CONFIG,
  SALES: SALES_CONFIG,
};

function getImportConfig(type) {
  const config = IMPORT_CONFIGS[type];
  if (!config) {
    throw new Error(`Unknown import type "${type}"`);
  }
  return config;
}

module.exports = { IMPORT_CONFIGS, getImportConfig };
