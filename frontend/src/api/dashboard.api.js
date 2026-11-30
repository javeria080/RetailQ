/**
 * RETAILQ - Dashboard API Client
 */
import axiosClient from './axiosClient';

export const dashboardApi = {
  getStats: (params = {}) => axiosClient.get('/dashboard/stats', { params }),
};

export default dashboardApi;
