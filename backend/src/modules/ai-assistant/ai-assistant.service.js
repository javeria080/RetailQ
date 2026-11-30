/**
 * RETAILQ - AI Assistant Service
 * Sends the user's question to the ai-service's LangChain/FAISS
 * chatbot (via ai.client.js, shared with the AI Insights module),
 * persists the Q&A turn for chat history, and reads history back.
 */
const ApiError = require('../../common/ApiError');
const { getPagination, buildPaginationMeta } = require('../../common/utils/pagination.util');
const aiClient = require('../ai-insights/ai.client');
const aiAssistantRepository = require('./ai-assistant.repository');

class AiAssistantService {
  async ask(userId, message, userContext = {}) {
    const trimmed = (message || '').trim();
    if (!trimmed) {
      throw ApiError.badRequest('Please enter a question for the AI Assistant');
    }

    const result = await aiClient.askAssistant(trimmed, userContext);
    const payload = result.data; // { answer, intent, confidence, data, sources, llmBacked }

    const saved = await aiAssistantRepository.createMessage({
      userId,
      question: trimmed,
      answer: payload.answer,
      intent: payload.intent,
      confidence: payload.confidence ?? 0,
      data: payload.data ?? null,
      llmBacked: !!payload.llmBacked,
    });

    return {
      id: saved.id,
      question: saved.question,
      answer: saved.answer,
      intent: saved.intent,
      confidence: Number(saved.confidence),
      data: saved.data,
      sources: payload.sources || [],
      llmBacked: saved.llmBacked,
      createdAt: saved.createdAt,
    };
  }

  async getHistory(userId, query) {
    const { page, limit, skip, take } = getPagination(query, { page: 1, limit: 20, maxLimit: 100 });

    const [messages, total] = await Promise.all([
      aiAssistantRepository.findByUser({ userId, skip, take }),
      aiAssistantRepository.countByUser(userId),
    ]);

    return {
      data: messages.map((m) => ({ ...m, confidence: Number(m.confidence) })),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async clearHistory(userId) {
    const result = await aiAssistantRepository.deleteByUser(userId);
    return { deleted: result.count };
  }
}

module.exports = new AiAssistantService();
