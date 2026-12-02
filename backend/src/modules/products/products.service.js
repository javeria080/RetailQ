/**
 * RETAILQ - Product Service
 * Business logic for product management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const { prisma } = require('../../config/db');
const repository = require('./products.repository');

const NULLABLE_PRODUCT_FIELDS = ['barcode', 'description', 'imageUrl', 'categoryId', 'supplierId'];

function sanitizeProductPayload(data = {}) {
  const next = { ...data };
  for (const field of NULLABLE_PRODUCT_FIELDS) {
    if (next[field] !== undefined && typeof next[field] === 'string') {
      const trimmed = next[field].trim();
      next[field] = trimmed === '' ? null : trimmed;
    }
  }
  if (typeof next.name === 'string') {
    next.name = next.name.trim();
  }
  if (next.sku !== undefined) {
    if (typeof next.sku === 'string') {
      const trimmed = next.sku.trim().toUpperCase();
      if (trimmed === '') delete next.sku;
      else next.sku = trimmed;
    } else if (next.sku === null) {
      delete next.sku;
    }
  }
  return next;
}

async function resolveSkuPrefix(data) {
  let label = '';
  if (data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: data.categoryId },
      select: { name: true },
    });
    label = category?.name || '';
  }
  if (!label) label = data.name || '';
  const letters = String(label)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
  return letters.length >= 2 ? letters : 'PRD';
}

async function generateNextUniqueSku(data) {
  const prefix = await resolveSkuPrefix(data);
  const existingRows = await prisma.product.findMany({
    where: { sku: { startsWith: `${prefix}-` } },
    select: { sku: true },
  });
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let maxSeq = 0;
  for (const row of existingRows) {
    const match = row.sku.match(pattern);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }

  let seq = maxSeq + 1;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = `${prefix}-${String(seq + attempt).padStart(4, '0')}`;
    // eslint-disable-next-line no-await-in-loop
    const taken = await prisma.product.findUnique({ where: { sku: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

const productService = new BaseService(repository, {
  entityName: 'Product',
  searchableFields: ['name', 'sku', 'barcode', 'description'],
  filterableFields: ['isActive', 'categoryId', 'supplierId'],
  sortableFields: ['name', 'sku', 'unitPrice', 'costPrice', 'createdAt', 'updatedAt'],
  include: { category: true, supplier: true, inventory: true },
  booleanFields: ['isActive'],
});

// Auto-generate SKU if blank, normalize empty optional fields to NULL, and
// auto-provision an Inventory tracking row whenever a product is created.
const originalCreate = productService.create.bind(productService);
productService.create = async function createWithInventory(data) {
  const payload = sanitizeProductPayload(data);
  if (!payload.sku) {
    payload.sku = await generateNextUniqueSku(payload);
  }
  const created = await originalCreate(payload);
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

const originalUpdate = productService.update.bind(productService);
productService.update = async function updateNormalizedProduct(id, data) {
  const payload = sanitizeProductPayload(data);
  return originalUpdate(id, payload);
};

module.exports = productService;
