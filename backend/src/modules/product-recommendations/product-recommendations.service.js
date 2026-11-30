/**
 * RETAILQ - Product Recommendation Service
 * `productId` / `recommendedProductId` are plain FKs (see
 * prisma/schema.prisma "AI INSIGHTS MODULE" note), so this
 * batch-fetches product details the same way
 * customer-segments.service.js does for customers.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./product-recommendations.repository');
const { prisma } = require('../../config/db');

const baseService = new BaseService(repository, {
  entityName: 'Product Recommendation',
  filterableFields: ['productId', 'recommendedProductId'],
  sortableFields: ['rank', 'score', 'generatedAt'],
  defaultSort: { rank: 'asc' },
});

const PRODUCT_SELECT = { id: true, sku: true, name: true, unitPrice: true, imageUrl: true, isActive: true };

async function attachProducts(rows) {
  const ids = new Set();
  rows.forEach((r) => {
    ids.add(r.productId);
    ids.add(r.recommendedProductId);
  });
  const products = await prisma.product.findMany({ where: { id: { in: [...ids] } }, select: PRODUCT_SELECT });
  const byId = new Map(products.map((p) => [p.id, p]));
  return rows.map((r) => ({
    ...r,
    product: byId.get(r.productId) || null,
    recommendedProduct: byId.get(r.recommendedProductId) || null,
  }));
}

class ProductRecommendationService {
  async list(query) {
    const { data, meta } = await baseService.list(query);
    return { data: await attachProducts(data), meta };
  }

  async getById(id) {
    const record = await baseService.getById(id);
    const [withProducts] = await attachProducts([record]);
    return withProducts;
  }

  /** GET /product-recommendations/for-product/:productId - "Customers who bought this also bought" widget. */
  async forProduct(productId, limit = 5) {
    const rows = await prisma.productRecommendation.findMany({
      where: { productId },
      orderBy: { rank: 'asc' },
      take: limit,
    });
    return attachProducts(rows);
  }
}

module.exports = new ProductRecommendationService();
