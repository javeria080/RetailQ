/**
 * RETAILQ - Product Recommendation Repository
 * Read-only from the Node side: rows are written directly by the
 * ai-service (see ai-service/app/ml/product_recommendation.py).
 */
const BaseRepository = require('../../common/BaseRepository');

class ProductRecommendationRepository extends BaseRepository {
  constructor() {
    super('productRecommendation');
  }
}

module.exports = new ProductRecommendationRepository();
