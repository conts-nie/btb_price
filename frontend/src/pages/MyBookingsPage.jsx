import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Phone,
  RefreshCw,
  Users,
  XCircle,
} from "lucide-react";
import { cancelBooking, confirmBooking, getMyBookings } from "@/api/bookings";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { useLanguage } from "@/hooks/useLanguage";
import {
  formatDate,
  formatDateTime,
  formatRiel,
  formatTimeRemaining,
  formatUsdApprox,
} from "@/utils/format";

const ACTIVE_STATUSES = new Set(["pending", "accepted", "confirmed"]);
const POLL_MS = 30_000;

function BookingProgressSteps({ status, t }) {
  const stepIndex = status === "pending" ? 0 : status === "accepted" ? 1 : 2;
  const steps = [
    { key: "requested", label: t("bookings.steps.requested") },
    { key: "quoted", label: t("bookings.steps.quoted") },
    { key: "confirmed", label: t("bookings.steps.confirmed") },
  ];

  return (
    <ol
      aria-label={t("bookings.progressLabel")}
      className="grid grid-cols-3 gap-1.5 rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px] sm:text-xs"
    >
      {steps.map((step, idx) => {
        const done = idx < stepIndex || (status === "confirmed" && idx === 2);
        const current = idx === stepIndex && status !== "confirmed";
        return (
          <li
            key={step.key}
            aria-current={current ? "step" : undefined}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1 ${
              done
                ? "bg-emerald-50 text-emerald-800 font-medium"
                : current
                  ? "bg-amber-50 text-amber-900 font-semibold ring-1 ring-amber-200"
                  : "text-muted-foreground"
            }`}
          >
            <span
              aria-hidden="true"
              className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                done
                  ? "bg-emerald-600 text-white"
                  : current
                    ? "bg-amber-500 text-zinc-950"
                    : "bg-muted-foreground/20 text-muted-foreground"
              }`}
            >
              {done ? "✓" : idx + 1}
            </span>
            <span className="min-w-0 truncate">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function MyBookingsPage() {
  const { t } = useTranslation();
  const { pickName } = useLanguage();

  const [tab, setTab] = useState("active"); // active | past | all
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const res = await getMyBookings();
        setBookings(Array.isArray(res) ? res : res?.results || []);
        setNowMs(Date.now());
      } catch (err) {
        if (!silent) setError(extractApiError(err, t("bookings.loadMyBookingsError")).message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
      if (document.visibilityState === "visible") load({ silent: true });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const handleConfirm = async (booking) => {
    if (busyId) return;
    setBusyId(booking.id);
    setActionMsg("");
    setActionError("");
    try {
      await confirmBooking(booking.id);
      setActionMsg(t("bookings.confirmedMsg", { id: booking.id }));
      await load({ silent: true });
    } catch (err) {
      setActionError(extractApiError(err, t("bookings.confirmBookingError")).message);
      await load({ silent: true });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelSubmit = async (e) => {
    e.preventDefault();
    if (!cancelTarget || busyId) return;
    setBusyId(cancelTarget.id);
    setActionMsg("");
    setActionError("");
    try {
      await cancelBooking(cancelTarget.id, cancelReason);
      setActionMsg(t("bookings.cancelledMsg", { id: cancelTarget.id }));
      setCancelTarget(null);
      setCancelReason("");
      await load({ silent: true });
    } catch (err) {
      setActionError(extractApiError(err, t("bookings.cancelBookingError")).message);
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = bookings.filter((b) => ACTIVE_STATUSES.has(b.status)).length;
  const pastCount = bookings.length - activeCount;

  const filtered = bookings.filter((b) => {
    if (tab === "active") return ACTIVE_STATUSES.has(b.status);
    if (tab === "past") return !ACTIVE_STATUSES.has(b.status);
    return true;
  });

  const tabCounts = {
    active: activeCount,
    past: pastCount,
    all: bookings.length,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("bookings.myBookingsTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("bookings.myBookingsSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => load()}>
            <RefreshCw size={14} aria-hidden="true" /> {t("manage.freshness.refresh")}
          </Button>
          <Button asChild variant="brand" size="sm" className="min-h-9">
            <Link to="/destinations">{t("bookings.browseDestinations")}</Link>
          </Button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t("bookings.myBookingsTitle")}
        className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1"
      >
        {["active", "past", "all"].map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              tab === key
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`bookings.tabs.${key}`)}
            {!loading && ` (${tabCounts[key]})`}
          </button>
        ))}
      </div>

      {actionMsg && (
        <Alert variant="success">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{actionMsg}</span>
        </Alert>
      )}
      {actionError && <ErrorAlert message={actionError} />}
      {error && <ErrorAlert message={error} onRetry={load} />}

      {loading ? (
        <LoadingState message={t("common.loading")} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            tab === "active" && pastCount > 0
              ? t("bookings.noActiveTitle")
              : tab === "past" && activeCount > 0
                ? t("bookings.noPastTitle")
                : t("bookings.noBookingsTitle")
          }
          description={
            tab === "active" && pastCount > 0
              ? t("bookings.noActiveDesc")
              : tab === "past" && activeCount > 0
                ? t("bookings.noPastDesc")
                : t("bookings.noBookingsDesc")
          }
          action={
            <>
              {tab === "active" && pastCount > 0 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setTab("past")}>
                  {t("bookings.viewPastBookings")}
                </Button>
              )}
              {tab === "past" && activeCount > 0 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setTab("active")}>
                  {t("bookings.viewActiveBookings")}
                </Button>
              )}
              <Button asChild variant="brand" size="sm">
                <Link to="/destinations">{t("bookings.browseDestinations")}</Link>
              </Button>
            </>
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((b) => {
            const destName = pickName(b, "destination_name_en", "destination_name_km");
            const remaining = b.expires_at ? formatTimeRemaining(b.expires_at, t, nowMs) : "";
            const vehicleLabel = (b.driver_vehicle_type || "").replace("_", " ");
            const cancelledByText = b.cancelled_by_role
              ? t(`bookings.cancelledBy.${b.cancelled_by_role}`, {
                  defaultValue: b.cancelled_by_role,
                })
              : "";

            return (
              <Card key={b.id}>
                <CardContent className="p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">#{b.id}</span>
                        <Link
                          to={`/destinations/${b.destination}`}
                          className="text-lg font-semibold leading-snug text-foreground hover:underline"
                        >
                          {destName}
                        </Link>
                        <StatusBadge value={b.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} aria-hidden="true" /> {formatDate(b.travel_date)} ·{" "}
                          {(b.pickup_time || "").slice(0, 5)} ({b.duration_minutes}m)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={12} aria-hidden="true" /> {b.pickup_location}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} aria-hidden="true" />{" "}
                          {t("manage.drivers.passengerCount", { count: b.passenger_count })}
                        </span>
                      </div>
                    </div>

                    <div className="text-left text-xs sm:text-right">
                      <div className="inline-flex items-center gap-1 font-semibold text-foreground">
                        <Car size={13} aria-hidden="true" /> {b.driver_name}
                      </div>
                      <div className="text-muted-foreground capitalize">
                        {[vehicleLabel, b.driver_vehicle_plate].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  </div>

                  {ACTIVE_STATUSES.has(b.status) && (
                    <BookingProgressSteps status={b.status} t={t} />
                  )}

                  {b.status === "pending" && (
                    <Alert variant="warning">
                      <Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-1 text-xs leading-relaxed">
                        <div className="font-semibold">{t("bookings.nextStepPendingTitle")}</div>
                        <p>{t("bookings.nextStepPendingDesc")}</p>
                        {b.expires_at && (
                          <p className="font-medium">
                            {remaining ? `${remaining} · ` : ""}
                            {t("bookings.waitingDriverUntil", { time: formatDateTime(b.expires_at) })}
                          </p>
                        )}
                      </div>
                    </Alert>
                  )}

                  {b.status === "accepted" && (
                    <Alert variant="info">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-1 text-xs leading-relaxed">
                        <div className="text-sm font-semibold">
                          {t("bookings.driverQuotedFare", {
                            fare: `${formatRiel(b.quoted_fare_riel)} (${formatUsdApprox(b.quoted_fare_riel)})`,
                          })}
                        </div>
                        {b.driver_note && (
                          <p>
                            <span className="font-medium">{t("bookings.driverNoteLabel")}:</span>{" "}
                            {b.driver_note}
                          </p>
                        )}
                        <p>{t("bookings.nextStepAcceptedDesc")}</p>
                        {b.expires_at && (
                          <p className="font-semibold">
                            {remaining ? `${remaining} · ` : ""}
                            {t("bookings.confirmBefore", { time: formatDateTime(b.expires_at) })}
                          </p>
                        )}
                      </div>
                    </Alert>
                  )}

                  {b.status === "confirmed" && (
                    <Alert variant="success">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-3 text-xs leading-relaxed">
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold">
                            {t("bookings.agreedFare", {
                              fare: `${formatRiel(b.agreed_fare_riel)} (${formatUsdApprox(b.agreed_fare_riel)})`,
                            })}
                          </div>
                          <p>{t("bookings.nextStepConfirmedDesc")}</p>
                          {b.driver_note && (
                            <p className="mt-0.5">
                              <span className="font-medium">{t("bookings.driverNoteLabel")}:</span>{" "}
                              {b.driver_note}
                            </p>
                          )}
                        </div>
                        {b.driver_phone && (
                          <a
                            href={`tel:${b.driver_phone}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            data-testid={`confirmed-driver-phone-${b.id}`}
                          >
                            <Phone size={14} aria-hidden="true" /> {b.driver_phone}
                          </a>
                        )}
                      </div>
                    </Alert>
                  )}

                  {b.status === "rejected" && (
                    <Alert variant="destructive">
                      <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-1 text-xs leading-relaxed">
                        <div className="font-semibold">{t("bookings.rejectedSummary")}</div>
                        {b.driver_note && (
                          <p>
                            {t("bookings.driverNoteLabel")}: {b.driver_note}
                          </p>
                        )}
                        <p>{t("bookings.nextStepRejectedDesc")}</p>
                      </div>
                    </Alert>
                  )}

                  {b.status === "expired" && (
                    <Alert variant="warning">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-1 text-xs leading-relaxed">
                        <div className="font-semibold">{t("bookings.expiredSummary")}</div>
                        <p>{t("bookings.nextStepExpiredDesc")}</p>
                      </div>
                    </Alert>
                  )}

                  {b.status === "cancelled" && (
                    <Alert variant="default">
                      <Info size={16} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                        <div className="font-semibold text-foreground">
                          {cancelledByText
                            ? t("bookings.cancelledBySummary", { actor: cancelledByText })
                            : t("bookings.cancelledSummary")}
                        </div>
                        {b.cancellation_reason && (
                          <p>
                            {t("bookings.cancelReasonLabel")}: {b.cancellation_reason}
                          </p>
                        )}
                        <p>{t("bookings.nextStepCancelledDesc")}</p>
                      </div>
                    </Alert>
                  )}

                  {b.status === "completed" && (
                    <Alert variant="success">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-0.5 text-xs leading-relaxed">
                        <div className="font-semibold">{t("bookings.completedSummary")}</div>
                        {b.agreed_fare_riel && (
                          <p>
                            {t("bookings.agreedFare", {
                              fare: `${formatRiel(b.agreed_fare_riel)} (${formatUsdApprox(b.agreed_fare_riel)})`,
                            })}
                          </p>
                        )}
                      </div>
                    </Alert>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                    {b.status === "accepted" && (
                      <Button
                        type="button"
                        variant="brand"
                        size="sm"
                        className="min-h-9"
                        disabled={busyId === b.id}
                        onClick={() => handleConfirm(b)}
                      >
                        <CheckCircle2 size={14} aria-hidden="true" /> {t("bookings.confirmBookingBtn")}
                      </Button>
                    )}
                    {ACTIVE_STATUSES.has(b.status) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-9"
                        disabled={busyId === b.id}
                        onClick={() => {
                          setCancelTarget(b);
                          setCancelReason("");
                        }}
                      >
                        <XCircle size={14} aria-hidden="true" /> {t("bookings.cancelBookingBtn")}
                      </Button>
                    )}
                    {!ACTIVE_STATUSES.has(b.status) && (
                      <Button asChild variant="outline" size="sm" className="min-h-9">
                        <Link to={`/destinations/${b.destination}`}>{t("bookings.bookAgain")}</Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("bookings.cancelModalTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCancelSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="cancel-reason-input">{t("bookings.cancelReasonOptional")}</Label>
              <Textarea
                id="cancel-reason-input"
                rows={2}
                maxLength={300}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9"
                onClick={() => setCancelTarget(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                className="min-h-9"
                disabled={busyId === cancelTarget?.id}
              >
                {t("bookings.confirmCancelBtn")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
