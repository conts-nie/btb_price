import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bell, CheckCheck } from "lucide-react";
import {
  getMyUnreadNotificationCount,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/api/notifications";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/hooks/useAuth";
import { formatRelativeTime } from "@/utils/format";

const POLL_MS = 30_000;

export function VisitorNotificationBell() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchCount = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await getMyUnreadNotificationCount();
      setUnreadCount(typeof data?.unread_count === "number" ? data.unread_count : 0);
    } catch {
      // Keep last known count on transient errors.
    }
  }, [isAuthenticated]);

  const fetchList = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const data = await getNotifications({ limit: 15 });
      setItems(data?.results || []);
      if (typeof data?.unread_count === "number") {
        setUnreadCount(data.unread_count);
      }
    } catch {
      // Ignore transient errors.
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      setItems([]);
      return undefined;
    }
    fetchCount();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchCount();
    }, POLL_MS);
    const onFocus = () => fetchCount();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [isAuthenticated, pathname, fetchCount]);

  useEffect(() => {
    if (open) fetchList();
  }, [open, fetchList]);

  if (!isAuthenticated) return null;

  const handleOpenItem = async (notif) => {
    if (!notif.is_read) {
      try {
        const res = await markNotificationRead(notif.id);
        setItems((prev) => prev.map((x) => (x.id === notif.id ? { ...x, is_read: true } : x)));
        if (typeof res?.unread_count === "number") setUnreadCount(res.unread_count);
      } catch {
        // Navigate anyway.
      }
    }
    setOpen(false);
    navigate(notif.link_url || "/my-bookings");
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore.
    }
  };

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={t("bookings.notificationsTitle")}
          title={t("bookings.notificationsTitle")}
        >
          <Bell size={18} strokeWidth={2} />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white"
            >
              {badgeText}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-xs font-semibold text-foreground">
            {t("bookings.notificationsTitle")}
          </span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
            >
              <CheckCheck size={12} /> {t("bookings.markAllRead")}
            </button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-border">
          {loading ? (
            <p className="p-4 text-center text-xs text-muted-foreground">{t("common.loading")}</p>
          ) : items.length === 0 ? (
            <p className="p-4 text-center text-xs text-muted-foreground">
              {t("bookings.noNotifications")}
            </p>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpenItem(n)}
                className={`block w-full px-3 py-2.5 text-left transition hover:bg-muted/50 cursor-pointer ${
                  n.is_read ? "bg-white" : "bg-amber-50/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{n.title}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {formatRelativeTime(n.created_at, t)}
                  </span>
                </div>
                {n.message && (
                  <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{n.message}</p>
                )}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
