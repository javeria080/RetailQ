/**
 * RETAILQ - AI Assistant API Client
 */
import axiosClient from './axiosClient';

export const aiAssistantApi = {
  chat: (message) => axiosClient.post('/ai-assistant/chat', { message }),
  getHistory: (params = {}) => axiosClient.get('/ai-assistant/history', { params }),
  clearHistory: () => axiosClient.delete('/ai-assistant/history'),
};

export default aiAssistantApi;
