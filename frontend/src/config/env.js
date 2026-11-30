/**
 * RETAILQ Frontend - Centralized Environment Config
 * Never use import.meta.env directly outside this file.
 */
export const ENV = {
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1',
  APP_NAME: import.meta.env.VITE_APP_NAME || 'RETAILQ',
};

export default ENV;
