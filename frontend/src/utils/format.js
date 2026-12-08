export const DEFAULT_USD_RATE = 4000;

export function formatRiel(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return `${Math.round(Number(value)).toLocaleString("en-US")}៛`;
}

export function formatUsdApprox(riel, rate = DEFAULT_USD_RATE) {
  if (riel === null || riel === undefined || Number.isNaN(Number(riel))) {
    return "";
  }
  const usd = Number(riel) / rate;
  return `$${usd.toFixed(usd < 10 ? 2 : 1)}`;
}

export function formatDate(value) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeTime(value, t) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) {
    return t("notifications.timeJustNow");
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return t("notifications.timeMinutesAgo", { count: diffMin });
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return t("notifications.timeHoursAgo", { count: diffHr });
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) {
    return t("notifications.timeDaysAgo", { count: diffDay });
  }
  return formatDate(value);
}
