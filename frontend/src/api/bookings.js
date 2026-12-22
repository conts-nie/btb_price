import api from "./client";

export const getDestinations = (params = {}, config = {}) =>
  api.get("/bookings/destinations/", { params, ...config }).then((res) => res.data);

export const getDestinationDetail = (id, config = {}) =>
  api.get(`/bookings/destinations/${id}/`, config).then((res) => res.data);

export const getDestinationDrivers = (id, params = {}, config = {}) =>
  api.get(`/bookings/destinations/${id}/drivers/`, { params, ...config }).then((res) => res.data);

export const createBooking = (payload) =>
  api.post("/bookings/", payload).then((res) => res.data);

export const getMyBookings = (params = {}) =>
  api.get("/bookings/my/", { params }).then((res) => res.data);

export const getBookingDetail = (id) =>
  api.get(`/bookings/${id}/`).then((res) => res.data);

export const confirmBooking = (id) =>
  api.post(`/bookings/${id}/confirm/`).then((res) => res.data);

export const cancelBooking = (id, reason = "") =>
  api
    .post(`/bookings/${id}/cancel/`, reason.trim() ? { reason: reason.trim() } : {})
    .then((res) => res.data);

export const getMyDestinationRequests = (params = {}) =>
  api.get("/bookings/driver/destination-requests/", { params }).then((res) => res.data);

export const createDestinationRequest = (payload) =>
  api.post("/bookings/driver/destination-requests/", payload).then((res) => res.data);

export const deleteDestinationRequest = (id) =>
  api.delete(`/bookings/driver/destination-requests/${id}/`).then((res) => res.data);
