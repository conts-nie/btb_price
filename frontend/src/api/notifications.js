import api from "./client";

export async function getUnreadNotificationCount() {
  const { data } = await api.get("/notifications/unread-count/");
  return data;
}

export async function getMyUnreadNotificationCount() {
  const { data } = await api.get("/notifications/my-unread-count/");
  return data;
}

export async function getNotifications(params = {}) {
  const { data } = await api.get("/notifications/", { params });
  return data;
}

export async function markNotificationRead(id) {
  const { data } = await api.post(`/notifications/${id}/read/`);
  return data;
}

export async function markAllNotificationsRead() {
  const { data } = await api.post("/notifications/read-all/");
  return data;
}
