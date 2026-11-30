/**
 * RETAILQ - Customer Segment Service
 * `CustomerSegment.customerId` is a plain FK (see prisma/schema.prisma
 * "AI INSIGHTS MODULE" note) so BaseService can't auto-`include` the
 * customer. This wraps BaseService's list/get and batch-fetches the
 * matching customers in one extra query, same idea as dashboard.service.js's
 * `recentSales.map()` denormalization.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./customer-segments.repository');
const { prisma } = require('../../config/db');

const baseService = new BaseService(repository, {
  entityName: 'Customer Segment',
  filterableFields: ['segment', 'clusterId'],
  sortableFields: ['generatedAt', 'monetary', 'recency', 'frequency', 'createdAt'],
  defaultSort: { generatedAt: 'desc' },
});

const CUSTOMER_SELECT = { id: true, fullName: true, email: true, phone: true, loyaltyPoints: true };

class CustomerSegmentService {
  async list(query) {
    const { data, meta } = await baseService.list(query);
    const customers = await prisma.customer.findMany({
      where: { id: { in: [...new Set(data.map((row) => row.customerId))] } },
      select: CUSTOMER_SELECT,
    });
    const byId = new Map(customers.map((c) => [c.id, c]));
    return { data: data.map((row) => ({ ...row, customer: byId.get(row.customerId) || null })), meta };
  }

  async getById(id) {
    const record = await baseService.getById(id);
    const customer = await prisma.customer.findUnique({ where: { id: record.customerId }, select: CUSTOMER_SELECT });
    return { ...record, customer };
  }

  /** GET /customer-segments/by-customer/:customerId - the one segment row a customer currently has. */
  async getByCustomerId(customerId) {
    const record = await prisma.customerSegment.findUnique({ where: { customerId } });
    if (!record) return null;
    const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: CUSTOMER_SELECT });
    return { ...record, customer };
  }
}

module.exports = new CustomerSegmentService();
