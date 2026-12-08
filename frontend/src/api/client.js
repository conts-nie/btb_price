import axios from "axios";

export const TOKEN_STORAGE_KEY = "btb_auth_token";
export const API_BASE_URL = (
  import.meta.env.PROD
    ? "/api"
    : import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: false,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && localStorage.getItem(TOKEN_STORAGE_KEY)) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.dispatchEvent(new Event("btb:auth-expired"));
    }
    return Promise.reject(error);
  }
);

export function extractApiError(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return { message: fallback, fields: {} };
  if (!error.response) {
    return {
      message: "Cannot reach the server. Make sure the Django backend is running.",
      fields: {},
    };
  }

  const data = error.response.data;
  if (typeof data === "string" && data.trim()) {
    return { message: data, fields: {} };
  }
  if (data && typeof data === "object") {
    const fields = {};
    let message = "";

    if (typeof data.detail === "string") {
      message = data.detail;
    } else if (Array.isArray(data.non_field_errors) && data.non_field_errors.length) {
      message = data.non_field_errors.join(" ");
    }

    for (const [key, value] of Object.entries(data)) {
      if (key === "detail" || key === "non_field_errors") continue;
      if (Array.isArray(value)) {
        fields[key] = value.join(" ");
      } else if (typeof value === "string") {
        fields[key] = value;
      }
    }

    if (!message) {
      const firstField = Object.values(fields)[0];
      message = firstField || fallback;
    }
    return { message, fields };
  }

  return { message: fallback, fields: {} };
}

export default api;
