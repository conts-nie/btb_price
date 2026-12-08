import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bell } from "lucide-react";
import { getUnreadNotificationCount } from "@/api/notifications";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 60_000;

export function NotificationBell({ className = "" }) {
  const { user, isAuthenticated, isModerator } = useAuth();
  const { pathname } = useLocation();
  const { t } = useTranslation();

  const [unreadCount, setUnreadCount] = useState(0);
  const canViewBadge = isAuthenticated && (isModerator || Boolean(user?.is_staff));

  const fetchUnreadCount = useCallback(async () => {
    if (!canViewBadge) return;
    try {
      const data = await getUnreadNotificationCount();
      setUnreadCount(typeof data?.unread_count === "number" ? data.unread_count : 0);
    } catch {
      // Keep the last known count on transient network errors.
    }
  }, [canViewBadge]);

  useEffect(() => {
    if (!canViewBadge) {
      setUnreadCount(0);
      return;
    }

    fetchUnreadCount();

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    const handleRefresh = () => fetchUnreadCount();
    window.addEventListener("focus", handleRefresh);
    window.addEventListener("btb:pending-count-changed", handleRefresh);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("btb:pending-count-changed", handleRefresh);
    };
  }, [canViewBadge, pathname, fetchUnreadCount]);

  if (!canViewBadge) return null;

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);
  const bellLabel =
    unreadCount > 0
      ? t("notifications.bellAriaLabelWithCount", { count: unreadCount })
      : t("notifications.bellAriaLabel");

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className={cn(
        "relative h-9 w-9 rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950",
        className
      )}
    >
      <Link to="/manage/review" aria-label={bellLabel} title={bellLabel}>
        <Bell size={20} strokeWidth={2} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white"
          >
            {badgeText}
          </span>
        )}
      </Link>
    </Button>
  );
}
