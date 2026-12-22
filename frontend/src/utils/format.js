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

export function daysSinceDate(isoDate) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((today - parsed) / 86400000));
}

export function formatFreshnessAge(days, t) {
  if (days === null || days === undefined || Number.isNaN(Number(days))) return "";
  const count = Math.max(0, Math.floor(Number(days)));
  if (count === 0) return t("freshness.today");
  if (count === 1) return t("freshness.yesterday");
  return t("freshness.daysAgo", { count });
}

export function formatTimeRemaining(isoValue, t, nowMs = Date.now()) {
  if (!isoValue) return "";
  const target = new Date(isoValue);
  if (Number.isNaN(target.getTime())) return "";
  const diffMs = target.getTime() - nowMs;
  if (diffMs <= 0) return t("bookings.deadlinePassed");
  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) return t("bookings.lessThanMinLeft");
  if (totalMinutes < 60) return t("bookings.minutesLeft", { count: totalMinutes });
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0
    ? t("bookings.hoursMinutesLeft", { hours, minutes })
    : t("bookings.hoursLeft", { count: hours });
}
