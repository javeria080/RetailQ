/**
 * RETAILQ - AI Insights API Client
 * Mirrors backend/src/modules/ai-insights, customer-segments,
 * product-recommendations, sales-anomalies and ml-models routes.
 */
import axiosClient from './axiosClient';

export const aiInsightsApi = {
  getSummary: () => axiosClient.get('/ai-insights/summary'),
  trainModel: (model, payload = {}) => axiosClient.post(`/ai-insights/train/${model}`, payload),
  // Starts "Retrain All" as a background job (HTTP 202 + job); poll getJob(job.id) for progress.
  trainAll: (payload = {}) => axiosClient.post('/ai-insights/train-all', payload),
  getJob: (jobId) => axiosClient.get(`/ai-insights/jobs/${jobId}`),
};

export const customerSegmentsApi = {
  list: (params = {}) => axiosClient.get('/customer-segments', { params }),
  get: (id) => axiosClient.get(`/customer-segments/${id}`),
  getByCustomer: (customerId) => axiosClient.get(`/customer-segments/by-customer/${customerId}`),
};

export const productRecommendationsApi = {
  list: (params = {}) => axiosClient.get('/product-recommendations', { params }),
  forProduct: (productId, limit = 5) =>
    axiosClient.get(`/product-recommendations/for-product/${productId}`, { params: { limit } }),
};

// Framing: these are POTENTIAL anomalies flagged for a human to
// review, never a claim of confirmed fraud. Keep that language in any
// UI text built on top of this client.
export const salesAnomaliesApi = {
  list: (params = {}) => axiosClient.get('/sales-anomalies', { params }),
  get: (id) => axiosClient.get(`/sales-anomalies/${id}`),
  review: (id) => axiosClient.patch(`/sales-anomalies/${id}/review`),
};

export const mlModelsApi = {
  list: (params = {}) => axiosClient.get('/ml-models', { params }),
  get: (id) => axiosClient.get(`/ml-models/${id}`),
};

export default aiInsightsApi;
