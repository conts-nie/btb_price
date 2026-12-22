import api from "./client";

export const fetchCsrfToken = () =>
  api.get("/auth/csrf/").then((res) => res.data);

export const startRegistration = (payload) =>
  api.post("/auth/register/start/", payload).then((res) => res.data);

export const getRegistrationStatus = () =>
  api.get("/auth/register/status/").then((res) => res.data);

export const confirmRegistration = (code) =>
  api.post("/auth/register/confirm/", { code }).then((res) => res.data);

export const cancelRegistration = () =>
  api.post("/auth/register/cancel/").then((res) => res.data);

export const loginUser = (payload) =>
  api.post("/auth/login/", payload).then((res) => res.data);

export const logoutUser = () =>
  api.post("/auth/logout/").then((res) => res.data);

export const getMe = () =>
  api.get("/auth/me/").then((res) => res.data);

export const updateMe = (payload) =>
  api.patch("/auth/me/", payload).then((res) => res.data);

export const changePassword = (payload) =>
  api.post("/auth/change-password/", payload).then((res) => res.data);

export const getPhoneVerification = () =>
  api.get("/auth/verify-phone/").then((res) => res.data);

export const startPhoneVerification = (phone) =>
  api.post("/auth/verify-phone/start/", phone ? { phone } : {}).then((res) => res.data);

export const confirmPhoneVerification = (code) =>
  api.post("/auth/verify-phone/confirm/", { code }).then((res) => res.data);
