import api from "./client";

export const getManageDashboard = () =>
  api.get("/manage/dashboard/").then((res) => res.data);

export const getManagePriceHistory = (params = {}) =>
  api.get("/manage/price-history/", { params }).then((res) => res.data);

export const getManageConfirmations = (params = {}) =>
  api.get("/manage/confirmations/", { params }).then((res) => res.data);

export const getReviewQueue = (params = {}) =>
  api.get("/prices/queue/", { params }).then((res) => res.data);

export const approveSubmission = (id, confirmFlagged = false, reason = "") => {
  const payload = {};
  if (confirmFlagged) payload.confirm_flagged = true;
  if (reason && reason.trim()) payload.reason = reason.trim();
  return api.post(`/prices/${id}/approve/`, payload).then((res) => {
    window.dispatchEvent(new Event("btb:pending-count-changed"));
    return res.data;
  });
};

export const rejectSubmission = (id, reason) =>
  api.post(`/prices/${id}/reject/`, { reason }).then((res) => {
    window.dispatchEvent(new Event("btb:pending-count-changed"));
    return res.data;
  });

export const reverifyPrice = (id, reason = "") => {
  const payload = reason && reason.trim() ? { reason: reason.trim() } : {};
  return api.post(`/prices/${id}/reverify/`, payload).then((res) => res.data);
};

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

export const getManageDrivers = (params = {}) =>
  api.get("/manage/drivers/", { params }).then((res) => res.data);

export const approveDriver = (id, reason = "") =>
  api
    .post(`/manage/drivers/${id}/approve/`, reason.trim() ? { reason: reason.trim() } : {})
    .then((res) => res.data);

export const rejectDriver = (id, reason) =>
  api.post(`/manage/drivers/${id}/reject/`, { reason: reason.trim() }).then((res) => res.data);

export const suspendDriver = (id, reason) =>
  api.post(`/manage/drivers/${id}/suspend/`, { reason: reason.trim() }).then((res) => res.data);

export const getManageBookings = (params = {}) =>
  api.get("/manage/bookings/", { params }).then((res) => res.data);

export const getManageDestinations = (params = {}) =>
  api.get("/manage/destinations/", { params }).then((res) => res.data);

export const createManageDestination = (formData) =>
  api.post("/manage/destinations/", formData).then((res) => res.data);

export const updateManageDestination = (id, formData) =>
  api.patch(`/manage/destinations/${id}/`, formData).then((res) => res.data);

export const deleteManageDestination = (id) =>
  api.delete(`/manage/destinations/${id}/`).then((res) => res.data);

export const getManageDestinationRequests = (params = {}) =>
  api.get("/manage/destination-requests/", { params }).then((res) => res.data);

export const getManageDestinationRequest = (id) =>
  api.get(`/manage/destination-requests/${id}/`).then((res) => res.data);

export const approveManageDestinationRequest = (id, payload = {}) =>
  api.post(`/manage/destination-requests/${id}/approve/`, payload).then((res) => {
    window.dispatchEvent(new Event("btb:pending-count-changed"));
    return res.data;
  });

export const rejectManageDestinationRequest = (id, reason = "") =>
  api
    .post(
      `/manage/destination-requests/${id}/reject/`,
      reason && reason.trim() ? { review_note: reason.trim() } : {}
    )
    .then((res) => {
      window.dispatchEvent(new Event("btb:pending-count-changed"));
      return res.data;
    });
