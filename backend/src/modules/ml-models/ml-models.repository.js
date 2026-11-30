/**
 * RETAILQ - ML Model Repository
 * Read-only view of the AI-service's training run registry
 * (see ai-service/app/ml/registry.py).
 */
const BaseRepository = require('../../common/BaseRepository');

class MLModelRepository extends BaseRepository {
  constructor() {
    super('mLModel');
  }
}

module.exports = new MLModelRepository();
