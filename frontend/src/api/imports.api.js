/**
 * RETAILQ - Sales Import Center API Client
 * Distinct from crud.factory.js because these endpoints deal with
 * multipart file uploads and CSV downloads rather than plain JSON
 * CRUD, but reuses the same axiosClient (auth header + token refresh
 * already wired up there).
 */
import axiosClient from './axiosClient';
import { downloadBlob, fileNameFromDisposition } from '../utils/downloadBlob';

export const importsApi = {
  preview: (type, file, { columnMapping, inventoryMode } = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    if (columnMapping && Object.keys(columnMapping).length) {
      formData.append('columnMapping', JSON.stringify(columnMapping));
    }
    if (inventoryMode) formData.append('inventoryMode', inventoryMode);
    return axiosClient.post(`/imports/${type}/preview`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  previewUrl: (type, url, { columnMapping, inventoryMode } = {}) =>
    axiosClient.post(`/imports/${type}/preview-url`, {
      url,
      ...(columnMapping && Object.keys(columnMapping).length ? { columnMapping } : {}),
      ...(inventoryMode ? { inventoryMode } : {}),
    }),

  execute: (type, file, { skipDuplicates = false, columnMapping, inventoryMode } = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    if (columnMapping && Object.keys(columnMapping).length) {
      formData.append('columnMapping', JSON.stringify(columnMapping));
    }
    if (inventoryMode) formData.append('inventoryMode', inventoryMode);
    return axiosClient.post(`/imports/${type}/execute`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      params: { skipDuplicates, ...(inventoryMode ? { inventoryMode } : {}) },
    });
  },

  executeUrl: (type, url, { skipDuplicates = false, columnMapping, inventoryMode } = {}) =>
    axiosClient.post(
      `/imports/${type}/execute-url`,
      {
        url,
        ...(columnMapping && Object.keys(columnMapping).length ? { columnMapping } : {}),
        ...(inventoryMode ? { inventoryMode } : {}),
      },
      { params: { skipDuplicates, ...(inventoryMode ? { inventoryMode } : {}) } }
    ),

  rollback: (logId) => axiosClient.post(`/imports/logs/${logId}/rollback`),

  listLogs: (params = {}) => axiosClient.get('/imports/logs', { params }),

  getLog: (logId) => axiosClient.get(`/imports/logs/${logId}`),

  downloadTemplate: async (type) => {
    const res = await axiosClient.get(`/imports/${type}/template`, { responseType: 'blob' });
    downloadBlob(res.data, `retailq-${type.toLowerCase()}-template.csv`);
  },

  downloadDemoDataset: async (type, params = {}) => {
    const res = await axiosClient.get(`/imports/${type}/demo-dataset`, {
      responseType: 'blob',
      params,
    });
    const batchId = res.headers['x-demo-batch-id'] || '';
    const rowCount = res.headers['x-demo-row-count'] ? Number(res.headers['x-demo-row-count']) : null;
    const startDate = res.headers['x-demo-start-date'] || '';
    const endDate = res.headers['x-demo-end-date'] || '';
    const fileName = fileNameFromDisposition(
      res.headers['content-disposition'],
      `retailq-${type.toLowerCase()}-demo${batchId ? `-${batchId}` : ''}.csv`
    );
    downloadBlob(res.data, fileName);
    return { fileName, batchId, rowCount, startDate, endDate };
  },

  importDemoDataset: (type, { skipDuplicates = false, ...params } = {}) =>
    axiosClient.post(`/imports/${type}/import-demo`, {}, { params: { skipDuplicates, ...params } }),
};

export default importsApi;
