/**
 * RETAILQ - Sales Anomaly Repository
 * Rows are written by the ai-service (see
 * ai-service/app/ml/anomaly_detection.py); the Node side owns exactly
 * one write path - marking an anomaly reviewed (see service.review()).
 */
const BaseRepository = require('../../common/BaseRepository');

class SalesAnomalyRepository extends BaseRepository {
  constructor() {
    super('salesAnomaly');
  }
}

module.exports = new SalesAnomalyRepository();
