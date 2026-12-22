import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Ban,
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { extractApiError } from "@/api/client";
import {
  approveDriver,
  getManageBookings,
  getManageDrivers,
  rejectDriver,
  suspendDriver,
} from "@/api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label, Separator, Textarea } from "@/components/ui/input";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDateTime, formatRiel } from "@/utils/format";

const DRIVER_FILTERS = ["pending", "approved", "rejected", "suspended", "all"];
const BOOKING_FILTERS = [
  "all",
  "pending",
  "accepted",
  "confirmed",
  "completed",
  "cancelled",
  "rejected",
  "expired",
];

function driverDocPath(driverId) {
  return `/api/bookings/drivers/${driverId}/document/`;
}

export function ManageDriversPage() {
  const { t } = useTranslation();

  const [section, setSection] = useState("drivers"); // drivers | bookings

  // Drivers list state
  const [driverFilter, setDriverFilter] = useState("pending");
  const [driverPage, setDriverPage] = useState(1);
  const [driversData, setDriversData] = useState({ count: 0, results: [], next: null, previous: null });
  const [driversLoading, setDriversLoading] = useState(true);
  const [driversError, setDriversError] = useState("");

  // Selected driver review modal
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [actionMode, setActionMode] = useState(null); // null | "reject" | "suspend"
  const [actionReason, setActionReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [docLoadFailed, setDocLoadFailed] = useState(false);

  // Bookings list state
  const [bookingFilter, setBookingFilter] = useState("all");
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingsData, setBookingsData] = useState({ count: 0, results: [], next: null, previous: null });
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState("");

  const loadDrivers = useCallback(async () => {
    setDriversLoading(true);
    setDriversError("");
    try {
      const params = { page: driverPage };
      if (driverFilter !== "all") params.approval_status = driverFilter;
      const res = await getManageDrivers(params);
      setDriversData(Array.isArray(res) ? { count: res.length, results: res, next: null, previous: null } : res);
    } catch (err) {
      setDriversError(extractApiError(err, t("manage.drivers.loadError")).message);
    } finally {
      setDriversLoading(false);
    }
  }, [driverFilter, driverPage, t]);

  const loadBookings = useCallback(async () => {
    setBookingsLoading(true);
    setBookingsError("");
    try {
      const params = { page: bookingPage };
      if (bookingFilter !== "all") params.status = bookingFilter;
      const res = await getManageBookings(params);
      setBookingsData(Array.isArray(res) ? { count: res.length, results: res, next: null, previous: null } : res);
    } catch (err) {
      setBookingsError(extractApiError(err, t("manage.drivers.loadBookingsError")).message);
    } finally {
      setBookingsLoading(false);
    }
  }, [bookingFilter, bookingPage, t]);

  useEffect(() => {
    if (section === "drivers") loadDrivers();
  }, [section, loadDrivers]);

  useEffect(() => {
    if (section === "bookings") loadBookings();
  }, [section, loadBookings]);

  const openReview = (driver) => {
    setSelectedDriver(driver);
    setActionMode(null);
    setActionReason("");
    setActionError("");
    setDocLoadFailed(false);
  };

  const handleApprove = async (driver) => {
    if (!driver || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    setActionMsg("");
    try {
      const updated = await approveDriver(driver.id);
      setActionMsg(t("manage.drivers.approvedMsg", { name: updated.display_name }));
      setSelectedDriver(null);
      await loadDrivers();
    } catch (err) {
      setActionError(extractApiError(err, t("manage.drivers.actionError")).message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitReasonAction = async (e) => {
    e.preventDefault();
    if (!selectedDriver || !actionMode || actionBusy) return;
    const trimmed = actionReason.trim();
    if (!trimmed) {
      setActionError(t("manage.drivers.reasonRequired"));
      return;
    }
    setActionBusy(true);
    setActionError("");
    setActionMsg("");
    try {
      const updated =
        actionMode === "reject"
          ? await rejectDriver(selectedDriver.id, trimmed)
          : await suspendDriver(selectedDriver.id, trimmed);
      setActionMsg(
        actionMode === "reject"
          ? t("manage.drivers.rejectedMsg", { name: updated.display_name })
          : t("manage.drivers.suspendedMsg", { name: updated.display_name })
      );
      setSelectedDriver(null);
      setActionMode(null);
      setActionReason("");
      await loadDrivers();
    } catch (err) {
      setActionError(extractApiError(err, t("manage.drivers.actionError")).message);
    } finally {
      setActionBusy(false);
    }
  };

  const drivers = driversData.results || [];
  const bookings = bookingsData.results || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("manage.drivers.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("manage.drivers.subtitle")}</p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-muted p-1 gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={section === "drivers"}
            onClick={() => setSection("drivers")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              section === "drivers"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Car size={14} strokeWidth={2} />
            {t("manage.drivers.tabDrivers")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === "bookings"}
            onClick={() => setSection("bookings")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              section === "bookings"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Calendar size={14} strokeWidth={2} />
            {t("manage.drivers.tabBookings")}
          </button>
        </div>
      </div>

      {actionMsg && (
        <Alert variant="success">
          <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{actionMsg}</span>
        </Alert>
      )}

      {section === "drivers" ? (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1">
            {DRIVER_FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDriverFilter(key);
                  setDriverPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  driverFilter === key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {key === "all" ? t("manage.freshness.allStatuses") : t(`status.${key}`)}
              </button>
            ))}
          </div>

          {driversError && <ErrorAlert message={driversError} onRetry={loadDrivers} />}

          {driversLoading ? (
            <LoadingState message={t("common.loading")} />
          ) : drivers.length === 0 ? (
            <EmptyState
              title={t("manage.drivers.emptyTitle")}
              description={t("manage.drivers.emptyDesc")}
            />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("manage.drivers.colDriver")}</TableHead>
                    <TableHead>{t("manage.drivers.colPhone")}</TableHead>
                    <TableHead>{t("manage.drivers.colVehicle")}</TableHead>
                    <TableHead>{t("manage.drivers.colRoutes")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                    <TableHead>{t("manage.drivers.colApplied")}</TableHead>
                    <TableHead className="text-right">{t("manage.freshness.colActions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {drivers.map((driver) => (
                    <TableRow key={driver.id}>
                      <TableCell>
                        <div className="font-semibold text-foreground">{driver.display_name}</div>
                        <div className="text-xs text-muted-foreground">@{driver.username}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-mono text-foreground">{driver.phone || "—"}</div>
                        {driver.phone_verified && (
                          <Badge variant="success" className="mt-1 text-[10px]">
                            {t("common.verified")}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-foreground capitalize">
                          {driver.vehicle_type.replace("_", " ")} · {driver.vehicle_plate}
                        </div>
                        <div className="text-muted-foreground">
                          {t("manage.drivers.maxSeats", { count: driver.max_passengers })}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {(driver.destinations || []).length}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge value={driver.approval_status} />
                          {driver.approval_status === "approved" && !driver.is_accepting_bookings && (
                            <Badge variant="outline">{t("manage.drivers.paused")}</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(driver.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button type="button" variant="outline" size="sm" onClick={() => openReview(driver)}>
                          <Eye size={14} strokeWidth={2} />
                          {t("manage.drivers.reviewBtn")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {(driversData.previous || driversData.next) && (
                <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span>{t("manage.drivers.totalCount", { count: driversData.count })}</span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!driversData.previous}
                      onClick={() => setDriverPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!driversData.next}
                      onClick={() => setDriverPage((p) => p + 1)}
                    >
                      <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1">
            {BOOKING_FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setBookingFilter(key);
                  setBookingPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  bookingFilter === key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {key === "all" ? t("manage.freshness.allStatuses") : t(`status.${key}`)}
              </button>
            ))}
          </div>

          {bookingsError && <ErrorAlert message={bookingsError} onRetry={loadBookings} />}

          {bookingsLoading ? (
            <LoadingState message={t("common.loading")} />
          ) : bookings.length === 0 ? (
            <EmptyState
              title={t("manage.drivers.emptyBookingsTitle")}
              description={t("manage.drivers.emptyBookingsDesc")}
            />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>{t("manage.drivers.colDestination")}</TableHead>
                    <TableHead>{t("manage.drivers.colDriver")}</TableHead>
                    <TableHead>{t("manage.drivers.colVisitor")}</TableHead>
                    <TableHead>{t("manage.drivers.colSchedule")}</TableHead>
                    <TableHead>{t("manage.drivers.colFare")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bookings.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">#{b.id}</TableCell>
                      <TableCell>
                        <div className="font-semibold text-foreground">{b.destination_name_en}</div>
                        <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {b.pickup_location}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-foreground">{b.driver_name}</div>
                        {b.driver_phone && <div className="font-mono text-muted-foreground">{b.driver_phone}</div>}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-foreground">{b.visitor_name}</div>
                        {b.visitor_phone && <div className="font-mono text-muted-foreground">{b.visitor_phone}</div>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        <div className="font-medium text-foreground">
                          {formatDate(b.travel_date)} · {(b.pickup_time || "").slice(0, 5)}
                        </div>
                        <div className="text-muted-foreground">
                          {t("manage.drivers.passengerCount", { count: b.passenger_count })} · {b.duration_minutes}m
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium tabular-nums">
                        {b.agreed_fare_riel
                          ? formatRiel(b.agreed_fare_riel)
                          : b.quoted_fare_riel
                            ? formatRiel(b.quoted_fare_riel)
                            : "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={b.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {(bookingsData.previous || bookingsData.next) && (
                <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span>{t("manage.drivers.totalCount", { count: bookingsData.count })}</span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!bookingsData.previous}
                      onClick={() => setBookingPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!bookingsData.next}
                      onClick={() => setBookingPage((p) => p + 1)}
                    >
                      <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      <Dialog open={Boolean(selectedDriver)} onOpenChange={(open) => !open && setSelectedDriver(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedDriver && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{selectedDriver.display_name}</span>
                  <StatusBadge value={selectedDriver.approval_status} />
                </DialogTitle>
                <DialogDescription>
                  @{selectedDriver.username} · {t("manage.drivers.appliedOn", { date: formatDateTime(selectedDriver.created_at) })}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                {actionError && <ErrorAlert message={actionError} />}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Phone size={13} /> {t("manage.drivers.colPhone")}
                    </div>
                    <div className="font-mono font-medium">{selectedDriver.phone || "—"}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Car size={13} /> {t("manage.drivers.colVehicle")}
                    </div>
                    <div className="font-medium capitalize">
                      {selectedDriver.vehicle_type.replace("_", " ")} · {selectedDriver.vehicle_plate}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <FileText size={13} /> {t("manage.drivers.nationalId")}
                    </div>
                    <div className="font-mono font-medium">{selectedDriver.national_id_number}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Users size={13} /> {t("manage.drivers.licenseAndSeats")}
                    </div>
                    <div className="font-medium">
                      {selectedDriver.license_number || "—"} ·{" "}
                      {t("manage.drivers.maxSeats", { count: selectedDriver.max_passengers })}
                    </div>
                  </div>
                </div>

                {selectedDriver.languages_spoken && (
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">{t("manage.drivers.languages")}:</strong>{" "}
                    {selectedDriver.languages_spoken}
                  </p>
                )}
                {selectedDriver.bio && (
                  <p className="rounded-lg border border-border bg-background p-3 text-xs leading-relaxed">
                    {selectedDriver.bio}
                  </p>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <MapPin size={14} /> {t("manage.drivers.destinationsServed")}
                  </div>
                  {(selectedDriver.destinations || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("manage.drivers.noRoutesYet")}</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedDriver.destinations.map((d) => (
                        <Badge key={d.destination} variant="secondary">
                          {d.destination_name_en}
                          {d.default_fare_riel ? ` · ${formatRiel(d.default_fare_riel)}` : ""}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selectedDriver.vehicle_photo_url && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold">{t("manage.drivers.vehiclePhoto")}</div>
                      <img
                        src={selectedDriver.vehicle_photo_url}
                        alt={selectedDriver.vehicle_plate}
                        className="max-h-48 w-full rounded-lg border border-border object-cover"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{t("manage.drivers.idDocument")}</span>
                      {selectedDriver.has_id_document && (
                        <a
                          href={driverDocPath(selectedDriver.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-normal text-primary underline"
                        >
                          <ExternalLink size={12} /> {t("manage.drivers.openDoc")}
                        </a>
                      )}
                    </div>
                    {selectedDriver.has_id_document && !docLoadFailed ? (
                      <img
                        src={driverDocPath(selectedDriver.id)}
                        alt={t("manage.drivers.idDocument")}
                        onError={() => setDocLoadFailed(true)}
                        className="max-h-48 w-full rounded-lg border border-border object-contain bg-muted/20"
                      />
                    ) : (
                      <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                        {t("manage.drivers.noIdDocument")}
                      </p>
                    )}
                  </div>
                </div>

                {selectedDriver.review_note && (
                  <Alert variant="warning">
                    <span className="text-xs">
                      <strong>{selectedDriver.reviewed_by_username || "Admin"}:</strong>{" "}
                      {selectedDriver.review_note}
                    </span>
                  </Alert>
                )}

                <Separator />

                {actionMode ? (
                  <form onSubmit={handleSubmitReasonAction} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="driver-review-reason">
                        {actionMode === "reject"
                          ? t("manage.drivers.rejectReasonLabel")
                          : t("manage.drivers.suspendReasonLabel")}
                      </Label>
                      <Textarea
                        id="driver-review-reason"
                        rows={3}
                        maxLength={400}
                        value={actionReason}
                        onChange={(e) => setActionReason(e.target.value)}
                        placeholder={t("manage.drivers.reasonPlaceholder")}
                        required
                      />
                    </div>
                    <DialogFooter className="gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => {
                          setActionMode(null);
                          setActionReason("");
                          setActionError("");
                        }}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button type="submit" variant="destructive" size="sm" disabled={actionBusy}>
                        {actionBusy
                          ? t("common.saving")
                          : actionMode === "reject"
                            ? t("manage.drivers.confirmReject")
                            : t("manage.drivers.confirmSuspend")}
                      </Button>
                    </DialogFooter>
                  </form>
                ) : (
                  <DialogFooter className="flex flex-wrap gap-2">
                    {selectedDriver.approval_status !== "approved" && (
                      <Button
                        type="button"
                        variant="brand"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleApprove(selectedDriver)}
                      >
                        <ShieldCheck size={15} strokeWidth={2} />
                        {t("manage.drivers.approveBtn")}
                      </Button>
                    )}
                    {selectedDriver.approval_status === "pending" && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => {
                          setActionMode("reject");
                          setActionError("");
                        }}
                      >
                        <XCircle size={15} strokeWidth={2} />
                        {t("manage.drivers.rejectBtn")}
                      </Button>
                    )}
                    {selectedDriver.approval_status === "approved" && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => {
                          setActionMode("suspend");
                          setActionError("");
                        }}
                      >
                        <Ban size={15} strokeWidth={2} />
                        {t("manage.drivers.suspendBtn")}
                      </Button>
                    )}
                  </DialogFooter>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
