/**
 * RETAILQ - AI Assistant Repository
 * Repository Pattern: direct Prisma access for `assistant_messages`
 * (the chatbot's persisted Q&A history).
 */
const BaseRepository = require('../../common/BaseRepository');

class AiAssistantRepository extends BaseRepository {
  constructor() {
    super('assistantMessage');
  }

  async createMessage(data) {
    return this.model.create({ data });
  }

  async findByUser({ userId, skip, take }) {
    return this.model.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  }

  async countByUser(userId) {
    return this.model.count({ where: { userId } });
  }

  async deleteByUser(userId) {
    return this.model.deleteMany({ where: { userId } });
  }
}

module.exports = new AiAssistantRepository();
