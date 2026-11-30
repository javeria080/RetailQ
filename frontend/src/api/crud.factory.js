/**
 * RETAILQ - CRUD API Factory
 * Builds a standard { list, get, create, update, remove } client for
 * a REST resource on top of the existing axiosClient (which already
 * handles the base URL, auth header injection, and token refresh).
 * Every Core Retail Management resource (categories, products, sales,
 * ...) is created from this one factory to stay consistent with the
 * backend's shared BaseController/BaseService/BaseRepository layers.
 */
import axiosClient from './axiosClient';

export function createCrudApi(resourcePath) {
  return {
    list: (params = {}) => axiosClient.get(`/${resourcePath}`, { params }),
    get: (id) => axiosClient.get(`/${resourcePath}/${id}`),
    create: (payload) => axiosClient.post(`/${resourcePath}`, payload),
    update: (id, payload) => axiosClient.patch(`/${resourcePath}/${id}`, payload),
    remove: (id) => axiosClient.delete(`/${resourcePath}/${id}`),
  };
}

export default createCrudApi;
