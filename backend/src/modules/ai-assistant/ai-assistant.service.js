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

const CASHIER_RESTRICTED_KEYWORDS =
  /\b(forecast|forecasts|predict|prediction|predicted|projection|projected|anomal(?:y|ies)|fraud|segment|segments|segmentation|rfm|silhouette|model accuracy|ml model|retrain|business insight|executive insight|overstock insight)\b/i;
const CASHIER_BLOCKED_INTENTS = new Set([
  'forecast',
  'business_insights',
  'sales_anomalies',
  'customer_segments',
  'model_status',
]);
const CASHIER_SCOPE_REPLY =
  "Sales forecasts, anomaly reviews, customer segmentation, ML model diagnostics, and executive business insights are restricted to Managers and Administrators. As a Cashier, I can help you with Today's Sales, Weekly Revenue, Low Stock Products, Inventory Status, and Best-Selling Products.";

class AiAssistantService {
  async ask(userId, message, userContext = {}) {
    const trimmed = (message || '').trim();
    if (!trimmed) {
      throw ApiError.badRequest('Please enter a question for the AI Assistant');
    }

    const isCashier = userContext?.role === 'CASHIER';
    if (isCashier && CASHIER_RESTRICTED_KEYWORDS.test(trimmed)) {
      return {
        id: `rbac-${Date.now()}`,
        question: trimmed,
        answer: CASHIER_SCOPE_REPLY,
        intent: 'restricted',
        confidence: 1,
        data: {},
        sources: [],
        llmBacked: false,
        createdAt: new Date().toISOString(),
      };
    }

    const result = await aiClient.askAssistant(trimmed, userContext);
    const payload = result.data; // { answer, intent, confidence, data, sources, llmBacked }

    const hitsBlockedRag =
      Array.isArray(payload.sources) &&
      payload.sources.some((s) => s === 'forecasts' || s === 'business_insights');
    if (isCashier && (CASHIER_BLOCKED_INTENTS.has(payload.intent) || hitsBlockedRag)) {
      return {
        id: `rbac-${Date.now()}`,
        question: trimmed,
        answer: CASHIER_SCOPE_REPLY,
        intent: 'restricted',
        confidence: 1,
        data: {},
        sources: [],
        llmBacked: false,
        createdAt: new Date().toISOString(),
      };
    }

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
