import api from "./client";

export const getManageDashboard = () =>
  api.get("/manage/dashboard/").then((res) => res.data);

export const getReviewQueue = (params = {}) =>
  api.get("/prices/queue/", { params }).then((res) => res.data);

export const approveSubmission = (id, confirmFlagged = false) =>
  api
    .post(`/prices/${id}/approve/`, confirmFlagged ? { confirm_flagged: true } : {})
    .then((res) => {
      window.dispatchEvent(new Event("btb:pending-count-changed"));
      return res.data;
    });

export const rejectSubmission = (id, reason) =>
  api.post(`/prices/${id}/reject/`, { reason }).then((res) => {
    window.dispatchEvent(new Event("btb:pending-count-changed"));
    return res.data;
  });

export const editSubmission = (id, payload) =>
  api.patch(`/prices/${id}/edit/`, payload).then((res) => res.data);

export const listCatalogResource = (resource, params = {}) =>
  api.get(`/manage/${resource}/`, { params }).then((res) => res.data);

export const createCatalogResource = (resource, payload) =>
  api.post(`/manage/${resource}/`, payload).then((res) => res.data);

export const updateCatalogResource = (resource, id, payload) =>
  api.patch(`/manage/${resource}/${id}/`, payload).then((res) => res.data);

export const deleteCatalogResource = (resource, id) =>
  api.delete(`/manage/${resource}/${id}/`).then((res) => res.data);

export const getManageUsers = (params = {}) =>
  api.get("/manage/users/", { params }).then((res) => res.data);

export const toggleManageUserActive = (id) =>
  api.post(`/manage/users/${id}/toggle-active/`).then((res) => res.data);

export const getManageComments = (params = {}) =>
  api.get("/manage/comments/", { params }).then((res) => res.data);

export const deleteManageComment = (id) =>
  api.delete(`/manage/comments/${id}/`).then((res) => res.data);
