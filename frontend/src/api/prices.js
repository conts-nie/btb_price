import api from "./client";

export const getLatestPrices = (limit = 8) =>
  api.get("/prices/latest/", { params: { limit } }).then((res) => res.data);

export const getPriceDetail = (id) =>
  api.get(`/prices/${id}/`).then((res) => res.data);

export const getPriceSummary = (params) =>
  api.get("/prices/summary/", { params }).then((res) => res.data);

export const checkFairPrice = (params) =>
  api.get("/prices/fair/", { params }).then((res) => res.data);

export const submitPrice = (formData) =>
  api.post("/prices/submit/", formData).then((res) => res.data);

export const getMySubmissions = (params = {}) =>
  api.get("/prices/my/", { params }).then((res) => res.data);

export const setMySubmissionVisibility = (id, hidden) =>
  api.patch(`/prices/my/${id}/visibility/`, { hidden }).then((res) => res.data);

export const confirmPrice = (priceId) =>
  api.post(`/prices/${priceId}/confirm/`).then((res) => res.data);

export const togglePriceLike = (priceId) =>
  api.post(`/prices/${priceId}/like/`).then((res) => res.data);

export const getPriceComments = (priceId) =>
  api.get(`/prices/${priceId}/comments/`).then((res) => res.data);

export const createPriceComment = (priceId, text) =>
  api.post(`/prices/${priceId}/comments/`, { text }).then((res) => res.data);

export const deletePriceComment = (priceId, commentId) =>
  api.delete(`/prices/${priceId}/comments/${commentId}/`).then((res) => res.data);
