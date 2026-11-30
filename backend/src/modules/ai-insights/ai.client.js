/**
 * RETAILQ - AI Service Client
 * Thin axios wrapper the Node backend uses to trigger training/
 * prediction jobs on the Python `ai-service` (FastAPI). Every call
 * carries the shared X-Internal-Api-Key secret (see
 * ai-service/app/core/security.py::require_internal_api_key).
 *
 * The AI service does the actual model training/inference AND writes
 * its results directly into MySQL (forecasts, business_insights,
 * customer_segments, product_recommendations, sales_anomalies,
 * ml_models — see prisma/schema.prisma "AI INSIGHTS MODULE"). This
 * client only triggers those jobs; reading the results back to the
 * frontend is done by the sibling modules/customer-segments,
 * modules/product-recommendations, modules/sales-anomalies and
 * modules/ml-models, which read via Prisma like every other module.
 */
const axios = require('axios');
const env = require('../../config/env');
const logger = require('../../config/logger');
const ApiError = require('../../common/ApiError');

const aiClient = axios.create({
  baseURL: `${env.AI_SERVICE_BASE_URL}/api/v1`,
  timeout: 120000, // ML training can legitimately take a while (Prophet, KMeans, IsolationForest)
  headers: {
    'Content-Type': 'application/json',
    'X-Internal-Api-Key': env.AI_SERVICE_API_KEY,
  },
});

/**
 * @param {string} method - 'get' | 'post'
 * @param {string} path - e.g. '/forecast/sales/train'
 * @param {object} [data] - request body (POST) or query params (GET)
 */
async function callAiService(method, path, data = {}) {
  try {
    const config = method.toLowerCase() === 'get' ? { params: data } : undefined;
    const body = method.toLowerCase() === 'get' ? undefined : data;
    const response = await aiClient.request({ method, url: path, data: body, ...config });
    return response.data;
  } catch (err) {
    if (err.response) {
      logger.error(`[ai-client] ${method.toUpperCase()} ${path} -> ${err.response.status}: ${JSON.stringify(err.response.data)}`);
      throw new ApiError(
        err.response.status === 401 || err.response.status === 500 ? 502 : err.response.status,
        err.response.data?.message || 'AI service returned an error'
      );
    }

    logger.error(`[ai-client] ${method.toUpperCase()} ${path} unreachable: ${err.message}`);
    throw ApiError.internal(
      'AI service is unreachable. Confirm the ai-service container/process is running and AI_SERVICE_BASE_URL is correct.'
    );
  }
}

module.exports = {
  aiClient,
  trainSalesForecast: (productId) => callAiService('post', '/forecast/sales/train', { productId }),
  predictSalesForecast: (productId, horizonDays) =>
    callAiService('post', '/forecast/sales/predict', { productId, horizonDays }),
  predictInventory: (horizonDays) => callAiService('post', '/forecast/inventory/predict', { horizonDays }),
  trainSegmentation: () => callAiService('post', '/segmentation/train', {}),
  trainRecommendations: (topN) => callAiService('post', '/recommendation/train', { topN }),
  detectAnomalies: () => callAiService('post', '/anomalies/detect', {}),
  generateInsights: () => callAiService('post', '/insights/generate', {}),
  // AI Assistant (chatbot): forwards the user's message + light role/name
  // context (for tone only — the ai-service never trusts this for auth,
  // it just calls the same public DB tools everyone gets the same data
  // from) to the LangChain/FAISS-backed assistant.
  askAssistant: (message, userContext = {}) =>
    callAiService('post', '/assistant/chat', {
      message,
      userRole: userContext.role,
      userName: userContext.name,
    }),
};
