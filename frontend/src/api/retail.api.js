/**
 * RETAILQ - Core Retail Management API Clients
 * One createCrudApi() instance per resource, mirroring the backend's
 * /api/v1/<resource> routes (see backend/src/routes/index.js).
 */
import axiosClient from './axiosClient';
import createCrudApi from './crud.factory';
import { downloadBlob, fileNameFromDisposition } from '../utils/downloadBlob';

export const categoriesApi = createCrudApi('categories');
export const suppliersApi = createCrudApi('suppliers');
export const productsApi = {
  ...createCrudApi('products'),
  uploadImage: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return axiosClient.post('/products/upload-image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  getImageBlobUrl: async (pathOrUrl) => {
    const clean = String(pathOrUrl || '').replace(/^\/api\/v1/, '');
    const response = await axiosClient.get(clean, { responseType: 'blob' });
    return URL.createObjectURL(response.data);
  },
};
export const inventoryApi = {
  ...createCrudApi('inventory'),
  movements: (params = {}) => axiosClient.get('/inventory/movements', { params }),
};
export const customersApi = createCrudApi('customers');
export const businessInsightsApi = createCrudApi('business-insights');
export const forecastsApi = createCrudApi('forecasts');
export const notificationsApi = createCrudApi('notifications');
export const reportsApi = {
  ...createCrudApi('reports'),
  // Builds a real xlsx/csv/pdf report from live data and registers it
  // (see backend/src/modules/reports/reports.generator.js).
  generate: (payload) => axiosClient.post('/reports/generate', payload),
  upload: (formData) =>
    axiosClient.post('/reports/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  attachFile: (id, formData) =>
    axiosClient.post(`/reports/${id}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  // The download endpoint is authenticated, so a plain <a href> would be
  // rejected - fetch it with the Authorization header and save the blob.
  download: async (id, fallbackName = 'report') => {
    const response = await axiosClient.get(`/reports/${id}/download`, { responseType: 'blob' });
    downloadBlob(response.data, fileNameFromDisposition(response.headers['content-disposition'], fallbackName));
  },
};

// Read-only, ADMIN-only audit trail (logins, password resets...).
export const auditLogsApi = {
  list: (params = {}) => axiosClient.get('/audit-logs', { params }),
  get: (id) => axiosClient.get(`/audit-logs/${id}`),
};
export const usersApi = createCrudApi('users');
export const videosApi = {
  ...createCrudApi('videos'),
  // CV Service Foundation: upload a video file (multipart) and poll
  // its processing status/result — see backend/src/modules/videos.
  upload: (formData, onUploadProgress) =>
    axiosClient.post('/videos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress,
    }),
  refreshStatus: (id) => axiosClient.post(`/videos/${id}/refresh-status`),
  getResult: (id) => axiosClient.get(`/videos/${id}/result`),
  syncAnalytics: (id) => axiosClient.post(`/videos/${id}/sync-analytics`),
  getPreviewFrame: async (id) => {
    const response = await axiosClient.get(`/videos/${id}/preview-frame`, { responseType: 'blob' });
    if (response.status === 204 || !response.data || response.data.size === 0) {
      return null;
    }
    return URL.createObjectURL(response.data);
  },
  listCameras: () => axiosClient.get('/videos/cameras'),
  createCamera: (payload) => axiosClient.post('/videos/cameras', payload),
  updateCamera: (cameraId, payload) => axiosClient.patch(`/videos/cameras/${cameraId}`, payload),
  deleteCamera: (cameraId) => axiosClient.delete(`/videos/cameras/${cameraId}`),
  testCamera: (payload) => axiosClient.post('/videos/cameras/test', payload),
  streamStatus: () => axiosClient.get('/videos/stream/status'),
  startStream: (payload) => axiosClient.post('/videos/stream/start', payload),
  stopStream: () => axiosClient.post('/videos/stream/stop'),
  webcamCapture: (payload) => axiosClient.post('/videos/webcam-capture', payload),
};
export const visitorAnalyticsApi = createCrudApi('visitor-analytics');
export const heatmapAnalyticsApi = createCrudApi('heatmap-analytics');
export const queueAnalyticsApi = createCrudApi('queue-analytics');
export const trackingAnalyticsApi = createCrudApi('tracking-analytics');
export const saleItemsApi = createCrudApi('sale-items');

// Sales has two extra actions beyond the standard 5 (void/refund),
// which reverse inventory movement server-side — see
// backend/src/modules/sales/sales.routes.js
export const salesApi = {
  ...createCrudApi('sales'),
  void: (id) => axiosClient.post(`/sales/${id}/void`),
  refund: (id) => axiosClient.post(`/sales/${id}/refund`),
};
