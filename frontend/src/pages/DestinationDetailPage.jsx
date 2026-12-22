import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Calendar,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock,
  Globe,
  MapPin,
  MapPinned,
  Navigation,
  Send,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";
import { createBooking, getDestinationDetail, getDestinationDrivers } from "@/api/bookings";
import { getAreas } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { formatRiel, formatUsdApprox } from "@/utils/format";

function todayIso() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

const DURATION_OPTIONS = [60, 90, 120, 150, 180, 240, 360];

export function DestinationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { pickName } = useLanguage();
  const { isAuthenticated, canBookDrivers, isModerator } = useAuth();

  const [destination, setDestination] = useState(null);
  const [areas, setAreas] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [driversLoading, setDriversLoading] = useState(false);
  const [error, setError] = useState("");
  const [driversError, setDriversError] = useState("");

  const [travelDate, setTravelDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [duration, setDuration] = useState("");

  // Booking request modal
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupArea, setPickupArea] = useState("");
  const [passengers, setPassengers] = useState("1");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [pickupError, setPickupError] = useState("");
  const [successBooking, setSuccessBooking] = useState(null);

  useEffect(() => {
    getAreas()
      .then((rows) => setAreas(rows || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getDestinationDetail(id)
      .then((data) => {
        if (!active) return;
        setDestination(data);
        setDuration(String(data.estimated_duration_minutes || 120));
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiError(err, t("bookings.loadDestinationsError")).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, t]);

  const hasSlot = Boolean(travelDate && pickupTime);

  const loadDrivers = useCallback(async () => {
    setDriversLoading(true);
    setDriversError("");
    try {
      const params = {};
      if (travelDate && pickupTime) {
        params.date = travelDate;
        params.time = pickupTime;
        if (duration) params.duration = duration;
      }
      const rows = await getDestinationDrivers(id, params);
      setDrivers(Array.isArray(rows) ? rows : rows?.results || []);
    } catch (err) {
      setDriversError(extractApiError(err, t("bookings.loadDriversError")).message);
    } finally {
      setDriversLoading(false);
    }
  }, [id, travelDate, pickupTime, duration, t]);

  useEffect(() => {
    loadDrivers();
  }, [loadDrivers]);

  const openBookingModal = (driver) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/destinations/${id}` } });
      return;
    }
    setSelectedDriver(driver);
    setPickupLocation("");
    setPickupArea("");
    setPassengers("1");
    setMessage("");
    setSubmitError("");
    setPickupError("");
  };

  const handleSubmitBooking = async (e) => {
    e.preventDefault();
    if (!selectedDriver || !destination || submitting) return;
    setSubmitError("");
    setPickupError("");
    if (pickupLocation.trim().length < 2) {
      setPickupError(t("bookings.pickupRequired"));
      document.getElementById("req-pickup")?.focus?.();
      return;
    }
    setSubmitting(true);
    try {
      const created = await createBooking({
        driver: selectedDriver.id,
        destination: destination.id,
        pickup_location: pickupLocation.trim(),
        pickup_area: pickupArea ? Number(pickupArea) : null,
        travel_date: travelDate,
        pickup_time: pickupTime,
        duration_minutes: duration ? Number(duration) : destination.estimated_duration_minutes,
        passenger_count: Number(passengers) || 1,
        visitor_message: message.trim(),
      });
      setSelectedDriver(null);
      setSuccessBooking(created);
      await loadDrivers();
    } catch (err) {
      setSubmitError(extractApiError(err, t("bookings.createError")).message);
      if (err?.response?.status === 409) {
        await loadDrivers();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState message={t("common.loading")} />;
  if (error) return <ErrorAlert message={error} />;
  if (!destination) return null;

  const destName = pickName(destination, "name_en", "name_km");
  const destDesc = pickName(destination, "description_en", "description_km");
  const durSet = Array.from(
    new Set([...DURATION_OPTIONS, destination.estimated_duration_minutes || 120])
  ).sort((a, b) => a - b);

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link to="/destinations" className="hover:text-foreground hover:underline">
          {t("bookings.destinationsTitle")}
        </Link>
        <ChevronRight size={14} />
        <span className="text-foreground font-medium">{destName}</span>
      </nav>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3">
          <div className="aspect-[16/10] md:aspect-auto bg-muted flex items-center justify-center overflow-hidden">
            {destination.photo_url ? (
              <img src={destination.photo_url} alt={destName} className="h-full w-full object-cover" />
            ) : (
              <MapPinned size={40} className="text-muted-foreground/40" aria-hidden="true" />
            )}
          </div>
          <CardContent className="p-5 md:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {destination.area_name && (
                <Badge variant="secondary">
                  <MapPin size={12} /> {destination.area_name}
                </Badge>
              )}
              <Badge variant="outline">
                <Clock size={12} /> ~{destination.estimated_duration_minutes} min
              </Badge>
              {destination.suggested_fare_riel && (
                <Badge variant="info">
                  {t("bookings.guideFare")}: {formatRiel(destination.suggested_fare_riel)} (
                  {formatUsdApprox(destination.suggested_fare_riel)})
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{destName}</h1>
            {destination.address && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin size={13} className="shrink-0" aria-hidden="true" />
                <span>{destination.address}</span>
              </p>
            )}
            {destDesc && <p className="text-sm leading-relaxed text-muted-foreground">{destDesc}</p>}
            {destination.directions_url && (
              <Button asChild variant="outline" size="sm">
                <a href={destination.directions_url} target="_blank" rel="noreferrer">
                  <Navigation size={14} /> {t("itemDetail.directions")}
                </a>
              </Button>
            )}
          </CardContent>
        </div>
      </Card>

      {successBooking && (
        <Alert variant="success">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <span>
              {t("bookings.requestSentBanner", {
                driver: successBooking.driver_name,
                id: successBooking.id,
              })}
            </span>
            <Button asChild variant="outline" size="sm" className="bg-background">
              <Link to="/my-bookings">{t("bookings.viewMyBookings")}</Link>
            </Button>
          </div>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar size={18} className="text-amber-600" />
            {t("bookings.checkAvailabilityTitle")}
          </CardTitle>
          <CardDescription>{t("bookings.checkAvailabilityDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground sm:grid-cols-3">
            <li>
              <strong className="text-foreground">1.</strong> {t("bookings.howItWorksStep1")}
            </li>
            <li>
              <strong className="text-foreground">2.</strong> {t("bookings.howItWorksStep2")}
            </li>
            <li>
              <strong className="text-foreground">3.</strong> {t("bookings.howItWorksStep3")}
            </li>
          </ol>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="book-date">{t("bookings.travelDate")}</Label>
              <Input
                id="book-date"
                type="date"
                className="h-10"
                min={todayIso()}
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-time">{t("bookings.pickupTime")}</Label>
              <Input
                id="book-time"
                type="time"
                className="h-10"
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-duration">{t("bookings.durationLabel")}</Label>
              <Select
                id="book-duration"
                className="h-10 min-w-0"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              >
                {durSet.map((m) => (
                  <option key={m} value={m}>
                    {m} min ({Math.round((m / 60) * 10) / 10}h)
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t("bookings.availableDriversHeading")}
          </h2>
          {!hasSlot && (
            <span className="text-xs text-muted-foreground">{t("bookings.pickDateTimeHint")}</span>
          )}
        </div>

        {driversError && <ErrorAlert message={driversError} onRetry={loadDrivers} />}

        {driversLoading ? (
          <LoadingState message={t("common.loading")} />
        ) : drivers.length === 0 ? (
          <EmptyState
            title={t("bookings.noDriversTitle")}
            description={t("bookings.noDriversDesc")}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {drivers.map((driver) => {
              const fare = driver.default_fare_riel || destination.suggested_fare_riel;
              const driverDuration =
                driver.estimated_duration_minutes || destination.estimated_duration_minutes;
              const isAvailable = driver.is_available === true;
              const isUnavailable = hasSlot && driver.is_available === false;
              return (
                <Card key={driver.id} className={isUnavailable ? "opacity-75" : ""}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        {driver.avatar_url ? (
                          <img
                            src={driver.avatar_url}
                            alt={driver.display_name}
                            className="h-12 w-12 rounded-full object-cover border border-border shrink-0"
                          />
                        ) : (
                          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-amber-100 text-sm font-bold text-amber-900">
                            {(driver.display_name || "D").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="space-y-0.5">
                          <h3 className="font-semibold text-foreground">{driver.display_name}</h3>
                          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 capitalize">
                              <Car size={12} /> {driver.vehicle_type.replace("_", " ")} ·{" "}
                              {driver.vehicle_plate}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} /> {t("manage.drivers.maxSeats", { count: driver.max_passengers })}
                            </span>
                          </p>
                          {driver.languages_spoken && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Globe size={12} /> {driver.languages_spoken}
                            </p>
                          )}
                        </div>
                      </div>

                      {!hasSlot ? (
                        <Badge variant="outline">{t("bookings.selectTimeBadge")}</Badge>
                      ) : isAvailable ? (
                        <Badge variant="success" data-testid={`driver-avail-${driver.id}`}>
                          <CheckCircle2 size={12} /> {t("bookings.available")}
                        </Badge>
                      ) : (
                        <Badge variant="destructive" data-testid={`driver-busy-${driver.id}`}>
                          <XCircle size={12} />{" "}
                          {driver.busy_reason === "blocked"
                            ? t("bookings.unavailable")
                            : t("bookings.booked")}
                        </Badge>
                      )}
                    </div>

                    {driver.bio && (
                      <p className="text-xs leading-relaxed text-muted-foreground">{driver.bio}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <div className="min-w-0 space-y-0.5 text-xs">
                        {fare ? (
                          <div className="font-semibold text-foreground tabular-nums">
                            {t("bookings.estFare")}: {formatRiel(fare)}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({formatUsdApprox(fare)})
                            </span>
                          </div>
                        ) : (
                          <div className="text-muted-foreground">{t("bookings.fareOnAccept")}</div>
                        )}
                        {driverDuration && (
                          <div className="inline-flex items-center gap-1 text-muted-foreground tabular-nums">
                            <Clock size={12} aria-hidden="true" /> ~{driverDuration} min
                          </div>
                        )}
                        {!hasSlot && (
                          <div className="text-[11px] text-muted-foreground">
                            {t("bookings.pickDateTimeHint")}
                          </div>
                        )}
                        {isUnavailable && (
                          <div className="text-[11px] text-destructive">
                            {t("bookings.tryAnotherTimeHint")}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant={isAvailable ? "brand" : "outline"}
                        size="sm"
                        className="min-h-9"
                        disabled={!isAvailable}
                        onClick={() => openBookingModal(driver)}
                      >
                        {t("bookings.requestBookingBtn")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={Boolean(selectedDriver)} onOpenChange={(open) => !open && setSelectedDriver(null)}>
        <DialogContent className="max-w-md">
          {selectedDriver && (
            <>
              <DialogHeader>
                <DialogTitle>{t("bookings.requestModalTitle")}</DialogTitle>
                <DialogDescription>
                  {destName} · {selectedDriver.display_name} · {travelDate} {pickupTime}
                </DialogDescription>
              </DialogHeader>

              {!canBookDrivers && !isModerator ? (
                <div className="space-y-3">
                  <Alert variant="warning">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                    <span>{t("bookings.verifyPhoneToBook")}</span>
                  </Alert>
                  <DialogFooter>
                    <Button asChild variant="brand" size="sm">
                      <Link to="/profile">{t("nav.profile")}</Link>
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <form onSubmit={handleSubmitBooking} className="space-y-3.5" noValidate>
                  {submitError && <ErrorAlert message={submitError} />}

                  <div className="space-y-1.5">
                    <Label htmlFor="req-pickup">
                      {t("bookings.pickupLocation")}{" "}
                      <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="req-pickup"
                      className={`h-10 ${pickupError ? "border-destructive focus-visible:ring-destructive" : ""}`}
                      value={pickupLocation}
                      aria-invalid={Boolean(pickupError)}
                      aria-describedby={pickupError ? "req-pickup-error" : undefined}
                      onChange={(e) => {
                        setPickupLocation(e.target.value);
                        if (pickupError) setPickupError("");
                      }}
                      placeholder={t("bookings.pickupPlaceholder")}
                      required
                    />
                    {pickupError && (
                      <p id="req-pickup-error" role="alert" className="text-xs text-destructive">
                        {pickupError}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="req-area">{t("bookings.pickupAreaOptional")}</Label>
                      <Select
                        id="req-area"
                        value={pickupArea}
                        onChange={(e) => setPickupArea(e.target.value)}
                      >
                        <option value="">—</option>
                        {areas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="req-pax">{t("bookings.passengers")}</Label>
                      <Select
                        id="req-pax"
                        value={passengers}
                        onChange={(e) => setPassengers(e.target.value)}
                      >
                        {Array.from({ length: selectedDriver.max_passengers }, (_, i) => i + 1).map(
                          (n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          )
                        )}
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="req-msg">{t("bookings.messageOptional")}</Label>
                    <Textarea
                      id="req-msg"
                      rows={2}
                      maxLength={400}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={t("bookings.messagePlaceholder")}
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">{t("bookings.holdNotice")}</p>

                  <DialogFooter className="gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={() => setSelectedDriver(null)}
                    >
                      {t("common.cancel")}
                    </Button>
                    <Button type="submit" variant="brand" size="sm" disabled={submitting}>
                      <Send size={14} />
                      {submitting ? t("common.saving") : t("bookings.sendRequestBtn")}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
