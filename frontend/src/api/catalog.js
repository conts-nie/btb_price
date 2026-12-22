import api from "./client";

export const getHomeSummary = () =>
  api.get("/home/").then((res) => res.data);

export const getBanners = () =>
  api.get("/banners/").then((res) => res.data);

export const getCategories = () =>
  api.get("/catalog/categories/").then((res) => res.data);

export const getUnits = () =>
  api.get("/catalog/units/").then((res) => res.data);

export const getAreas = () =>
  api.get("/catalog/areas/").then((res) => res.data);

export const getLocations = (params = {}, config = {}) =>
  api.get("/catalog/locations/", { ...config, params }).then((res) => res.data);

export const getItems = (params = {}, config = {}) =>
  api.get("/catalog/items/", { ...config, params }).then((res) => res.data);

export const getItemDetail = (id, params = {}, config = {}) =>
  api.get(`/catalog/items/${id}/`, { ...config, params }).then((res) => res.data);

export const rateItem = (id, stars) =>
  api.post(`/catalog/items/${id}/rate/`, { stars }).then((r) => r.data);

export const removeItemRating = (id) =>
  api.delete(`/catalog/items/${id}/rate/`).then((r) => r.data);
