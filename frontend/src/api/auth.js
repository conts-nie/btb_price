import api from "./client";

export const registerUser = (payload) =>
  api.post("/auth/register/", payload).then((res) => res.data);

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
