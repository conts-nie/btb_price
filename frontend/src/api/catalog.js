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

export const getLocations = (params = {}) =>
  api.get("/catalog/locations/", { params }).then((res) => res.data);

export const getItems = (params = {}) =>
  api.get("/catalog/items/", { params }).then((res) => res.data);

export const getItemDetail = (id, params = {}) =>
  api.get(`/catalog/items/${id}/`, { params }).then((res) => res.data);
