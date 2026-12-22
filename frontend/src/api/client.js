import axios from "axios";

const LEGACY_TOKEN_STORAGE_KEY = "btb_auth_token";
const UNSAFE_METHODS = new Set(["post", "put", "patch", "delete"]);

export const API_BASE_URL = (
  import.meta.env.PROD ? "/api" : import.meta.env.VITE_API_BASE_URL || "/api"
).replace(/\/+$/, "");

// Clean up any legacy bearer token stored by earlier builds.
try {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  }
} catch {
  // Ignore storage access errors in restricted browser contexts.
}

let cachedCsrfToken = "";
let pendingCsrfRequest = null;
let sessionActive = false;

export function getCookie(name) {
  if (typeof document === "undefined" || !document.cookie) return "";
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

export function setCsrfToken(token) {
  cachedCsrfToken = token || "";
}

export function setSessionActive(active) {
  sessionActive = Boolean(active);
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
});

export async function ensureCsrfToken(forceRefresh = false) {
  if (!forceRefresh) {
    const fromCookie = getCookie("csrftoken");
    if (fromCookie) {
      cachedCsrfToken = fromCookie;
      return fromCookie;
    }
    if (cachedCsrfToken) {
      return cachedCsrfToken;
    }
  }

  if (!pendingCsrfRequest) {
    pendingCsrfRequest = api
      .get("/auth/csrf/")
      .then((res) => {
        const token = getCookie("csrftoken") || res?.data?.csrfToken || "";
        cachedCsrfToken = token;
        return token;
      })
      .finally(() => {
        pendingCsrfRequest = null;
      });
  }
  return pendingCsrfRequest;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || "get").toLowerCase();
  if (UNSAFE_METHODS.has(method)) {
    const token = getCookie("csrftoken") || cachedCsrfToken || (await ensureCsrfToken());
    if (token) {
      config.headers = config.headers || {};
      config.headers["X-CSRFToken"] = token;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    const cookieToken = getCookie("csrftoken");
    if (cookieToken) {
      cachedCsrfToken = cookieToken;
    } else if (response?.data?.csrfToken) {
      cachedCsrfToken = response.data.csrfToken;
    }
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";
    if (status === 401 && sessionActive && !url.endsWith("/auth/me/")) {
      sessionActive = false;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("btb:auth-expired"));
      }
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
