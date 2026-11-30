/**
 * RETAILQ - Customer Segment Repository
 * Read-only from the Node side: rows are written directly by the
 * ai-service (see ai-service/app/ml/customer_segmentation.py).
 */
const BaseRepository = require('../../common/BaseRepository');

class CustomerSegmentRepository extends BaseRepository {
  constructor() {
    super('customerSegment');
  }
}

module.exports = new CustomerSegmentRepository();
