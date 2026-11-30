/**
 * RETAILQ - Auth API Service
 * Wraps all /auth endpoint calls in one place.
 */
import axiosClient from './axiosClient';

export const authApi = {
  login: (payload) => axiosClient.post('/auth/login', payload),
  register: (payload) => axiosClient.post('/auth/register', payload),
  logout: () => axiosClient.post('/auth/logout'),
  logoutAll: () => axiosClient.post('/auth/logout-all'),
  refreshToken: () => axiosClient.post('/auth/refresh-token'),
  getProfile: () => axiosClient.get('/auth/profile'),
  getMyPermissions: () => axiosClient.get('/auth/permissions'),
  changePassword: (payload) => axiosClient.patch('/auth/change-password', payload),
  forgotPassword: (payload) => axiosClient.post('/auth/forgot-password', payload),
  resetPassword: (payload) => axiosClient.post('/auth/reset-password', payload),
};

export default authApi;
