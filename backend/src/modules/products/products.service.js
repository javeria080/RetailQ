/**
 * RETAILQ - Product Service
 * Business logic for product management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const { prisma } = require('../../config/db');
const repository = require('./products.repository');

const productService = new BaseService(repository, {
  entityName: 'Product',
  searchableFields: ['name', 'sku', 'barcode', 'description'],
  filterableFields: ['isActive', 'categoryId', 'supplierId'],
  sortableFields: ['name', 'sku', 'unitPrice', 'costPrice', 'createdAt', 'updatedAt'],
  include: { category: true, supplier: true, inventory: true },
  booleanFields: ['isActive'],
});

// Auto-provision an Inventory tracking row whenever a new product is created
// so every active catalog product appears in stock monitoring & alerts.
const originalCreate = productService.create.bind(productService);
productService.create = async function createWithInventory(data) {
  const created = await originalCreate(data);
  if (created?.id) {
    await prisma.inventory.upsert({
      where: { productId: created.id },
      update: {},
      create: { productId: created.id, quantity: 0, reorderLevel: 10, reorderQuantity: 50 },
    });
    return productService.getById(created.id);
  }
  return created;
};

module.exports = productService;
