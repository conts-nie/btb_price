import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  MapPin,
  MapPinned,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import {
  createDestinationRequest,
  deleteDestinationRequest,
  getMyDestinationRequests,
} from "@/api/bookings";
import { getAreas } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Separator, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { useLanguage } from "@/hooks/useLanguage";
import { DEFAULT_USD_RATE, formatDateTime, formatRiel } from "@/utils/format";

const STATUS_TABS = ["all", "pending", "approved", "rejected"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function DriverDestinationRequestsPage() {
  const { t } = useTranslation();
  const { pickName } = useLanguage();

  const [areas, setAreas] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [statusTab, setStatusTab] = useState("all");

  // Form state (preserved on validation failure)
  const [nameEn, setNameEn] = useState("");
  const [nameKm, setNameKm] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("120");
  const [priceUsd, setPriceUsd] = useState("");
  const [descriptionEn, setDescriptionEn] = useState("");
  const [descriptionKm, setDescriptionKm] = useState("");
  const [driverNote, setDriverNote] = useState("");
  const [photo, setPhoto] = useState(null);
  const [photoKey, setPhotoKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [successMsg, setSuccessMsg] = useState("");
  const [withdrawingId, setWithdrawingId] = useState(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const data = await getMyDestinationRequests();
      setRequests(Array.isArray(data) ? data : data?.results || []);
    } catch (err) {
      setListError(extractApiError(err, t("driverRequests.loadError")).message);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    getAreas()
      .then((rows) => {
        const list = rows || [];
        setAreas(list);
        if (list.length > 0) {
          setArea((prev) => prev || String(list[0].id));
        }
      })
      .catch(() => {});
    loadRequests();
  }, [loadRequests]);

  const approxRiel = useMemo(() => {
    const parsed = Number(priceUsd);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.round(parsed * DEFAULT_USD_RATE);
  }, [priceUsd]);

  const countsByStatus = useMemo(() => {
    const counts = { all: requests.length, pending: 0, approved: 0, rejected: 0 };
    for (const r of requests) {
      if (r.status in counts) counts[r.status] += 1;
    }
    return counts;
  }, [requests]);

  const visibleRequests = useMemo(() => {
    if (statusTab === "all") return requests;
    return requests.filter((r) => r.status === statusTab);
  }, [requests, statusTab]);

  const clearFieldError = (...keys) => {
    setFieldErrors((prev) => {
      if (!keys.some((k) => prev[k])) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0] || null;
    clearFieldError("photo");
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhoto(null);
      setFieldErrors((prev) => ({ ...prev, photo: t("errors.photoTooLarge") }));
      return;
    }
    if (file.type && !ALLOWED_PHOTO_TYPES.has(file.type)) {
      setPhoto(null);
      setFieldErrors((prev) => ({ ...prev, photo: t("errors.photoInvalidType") }));
      return;
    }
    setPhoto(file);
  };

  const validateClient = () => {
    const errs = {};
    if (nameEn.trim().length < 2) {
      errs.name_en = t("driverRequests.nameRequired");
    }
    if (!area) {
      errs.area = t("driverRequests.areaRequired");
    }
    if (address.trim().length < 2) {
      errs.address = t("driverRequests.locationRequired");
    }
    const dur = Number(durationMinutes);
    if (!Number.isInteger(dur) || dur < 15 || dur > 720) {
      errs.estimated_duration_minutes = t("driverRequests.durationInvalid");
    }
    const usd = Number(priceUsd);
    if (!priceUsd.trim() || !Number.isFinite(usd) || usd < 0.01 || usd > 2500) {
      errs.estimated_price_usd = t("driverRequests.priceUsdInvalid");
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError("");
    setSuccessMsg("");

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      const firstIdMap = {
        name_en: "dr-name-en",
        area: "dr-area",
        address: "dr-address",
        estimated_duration_minutes: "dr-duration",
        estimated_price_usd: "dr-price-usd",
      };
      const firstKey = Object.keys(clientErrors)[0];
      if (firstIdMap[firstKey]) {
        document.getElementById(firstIdMap[firstKey])?.focus?.();
      }
      return;
    }

    const fd = new FormData();
    fd.append("name_en", nameEn.trim());
    if (nameKm.trim()) fd.append("name_km", nameKm.trim());
    fd.append("area", area);
    fd.append("address", address.trim());
    fd.append("estimated_duration_minutes", String(Number(durationMinutes)));
    fd.append("estimated_price_usd", Number(priceUsd).toFixed(2));
    if (descriptionEn.trim()) fd.append("description_en", descriptionEn.trim());
    if (descriptionKm.trim()) fd.append("description_km", descriptionKm.trim());
    if (driverNote.trim()) fd.append("driver_note", driverNote.trim());
    if (photo) fd.append("photo", photo);

    setSubmitting(true);
    setFieldErrors({});
    try {
      const created = await createDestinationRequest(fd);
      setSuccessMsg(t("driverRequests.submittedSuccess", { name: created.name_en }));
      setNameEn("");
      setNameKm("");
      setAddress("");
      setDurationMinutes("120");
      setPriceUsd("");
      setDescriptionEn("");
      setDescriptionKm("");
      setDriverNote("");
      setPhoto(null);
      setPhotoKey((k) => k + 1);
      await loadRequests();
    } catch (err) {
      const parsed = extractApiError(err, t("driverRequests.submitError"));
      setFormError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (req) => {
    if (withdrawingId) return;
    setWithdrawingId(req.id);
    setListError("");
    setSuccessMsg("");
    try {
      await deleteDestinationRequest(req.id);
      setSuccessMsg(t("driverRequests.withdrawnSuccess", { name: req.name_en }));
      await loadRequests();
    } catch (err) {
      setListError(extractApiError(err, t("driverRequests.withdrawError")).message);
    } finally {
      setWithdrawingId(null);
    }
  };

  const invalidClass = "border-destructive focus-visible:ring-destructive";

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <header className="space-y-1.5">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <MapPinned size={26} strokeWidth={2} className="text-amber-600" aria-hidden="true" />
          {t("driverRequests.title")}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("driverRequests.subtitle")}</p>
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-destructive" aria-hidden="true">*</span>{" "}
          {t("submit.requiredLegend")}
        </p>
      </header>

      {successMsg && (
        <Alert variant="success">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <span>{successMsg}</span>
        </Alert>
      )}

      {/* Submission Form */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">{t("driverRequests.formTitle")}</CardTitle>
          <CardDescription>{t("driverRequests.formDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {formError && <ErrorAlert message={formError} />}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-name-en">
                  {t("driverRequests.nameEnLabel")}{" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id="dr-name-en"
                  maxLength={150}
                  value={nameEn}
                  onChange={(e) => {
                    setNameEn(e.target.value);
                    clearFieldError("name_en");
                  }}
                  placeholder={t("driverRequests.nameEnPlaceholder")}
                  className={`h-10 ${fieldErrors.name_en ? invalidClass : ""}`}
                  aria-invalid={Boolean(fieldErrors.name_en)}
                  aria-describedby={fieldErrors.name_en ? "dr-name-en-error" : undefined}
                  required
                />
                {fieldErrors.name_en && (
                  <p id="dr-name-en-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.name_en}
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-name-km">{t("driverRequests.nameKmLabel")}</Label>
                <Input
                  id="dr-name-km"
                  maxLength={150}
                  value={nameKm}
                  onChange={(e) => setNameKm(e.target.value)}
                  placeholder={t("driverRequests.nameKmPlaceholder")}
                  className="h-10"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-area">
                  {t("common.area")}{" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Select
                  id="dr-area"
                  value={area}
                  onChange={(e) => {
                    setArea(e.target.value);
                    clearFieldError("area");
                  }}
                  className={`h-10 min-w-0 ${fieldErrors.area ? invalidClass : ""}`}
                  aria-invalid={Boolean(fieldErrors.area)}
                  aria-describedby={fieldErrors.area ? "dr-area-error" : undefined}
                  required
                >
                  <option value="">{t("submit.chooseArea")}</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                {fieldErrors.area && (
                  <p id="dr-area-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.area}
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-address">
                  {t("driverRequests.locationLabel")}{" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id="dr-address"
                  maxLength={255}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    clearFieldError("address");
                  }}
                  placeholder={t("driverRequests.locationPlaceholder")}
                  className={`h-10 ${fieldErrors.address ? invalidClass : ""}`}
                  aria-invalid={Boolean(fieldErrors.address)}
                  aria-describedby={fieldErrors.address ? "dr-address-error" : undefined}
                  required
                />
                {fieldErrors.address && (
                  <p id="dr-address-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.address}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-duration">
                  {t("driverRequests.durationLabel")}{" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id="dr-duration"
                  type="number"
                  min={15}
                  max={720}
                  step={5}
                  value={durationMinutes}
                  onChange={(e) => {
                    setDurationMinutes(e.target.value);
                    clearFieldError("estimated_duration_minutes");
                  }}
                  placeholder="120"
                  className={`h-10 ${fieldErrors.estimated_duration_minutes ? invalidClass : ""}`}
                  aria-invalid={Boolean(fieldErrors.estimated_duration_minutes)}
                  aria-describedby={
                    fieldErrors.estimated_duration_minutes ? "dr-duration-error" : "dr-duration-help"
                  }
                  required
                />
                {fieldErrors.estimated_duration_minutes ? (
                  <p id="dr-duration-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.estimated_duration_minutes}
                  </p>
                ) : (
                  <p id="dr-duration-help" className="text-xs text-muted-foreground">
                    {t("driverRequests.durationHint")}
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dr-price-usd">
                  {t("driverRequests.priceUsdLabel")}{" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <div className="relative">
                  <DollarSign
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="dr-price-usd"
                    type="number"
                    min="0.01"
                    max="2500"
                    step="0.01"
                    value={priceUsd}
                    onChange={(e) => {
                      setPriceUsd(e.target.value);
                      clearFieldError("estimated_price_usd");
                    }}
                    placeholder="10.00"
                    className={`h-10 pl-8 ${fieldErrors.estimated_price_usd ? invalidClass : ""}`}
                    aria-invalid={Boolean(fieldErrors.estimated_price_usd)}
                    aria-describedby={
                      fieldErrors.estimated_price_usd ? "dr-price-usd-error" : "dr-price-usd-help"
                    }
                    required
                  />
                </div>
                {fieldErrors.estimated_price_usd ? (
                  <p id="dr-price-usd-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.estimated_price_usd}
                  </p>
                ) : (
                  <p id="dr-price-usd-help" className="text-xs text-muted-foreground">
                    {approxRiel
                      ? t("driverRequests.priceKhrApprox", { riel: formatRiel(approxRiel) })
                      : t("driverRequests.priceUsdHint")}
                  </p>
                )}
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dr-desc-en">{t("driverRequests.descEnLabel")}</Label>
                <Textarea
                  id="dr-desc-en"
                  rows={2}
                  maxLength={2000}
                  value={descriptionEn}
                  onChange={(e) => setDescriptionEn(e.target.value)}
                  placeholder={t("driverRequests.descEnPlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dr-desc-km">{t("driverRequests.descKmLabel")}</Label>
                <Textarea
                  id="dr-desc-km"
                  rows={2}
                  maxLength={2000}
                  value={descriptionKm}
                  onChange={(e) => setDescriptionKm(e.target.value)}
                  placeholder={t("driverRequests.descKmPlaceholder")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="dr-note">{t("driverRequests.additionalInfoLabel")}</Label>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {driverNote.length}/400
                  </span>
                </div>
                <Textarea
                  id="dr-note"
                  rows={2}
                  maxLength={400}
                  value={driverNote}
                  onChange={(e) => setDriverNote(e.target.value)}
                  placeholder={t("driverRequests.additionalInfoPlaceholder")}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dr-photo">{t("driverRequests.photoLabel")}</Label>
                <Input
                  key={photoKey}
                  id="dr-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  className="h-10"
                />
                {fieldErrors.photo && (
                  <p role="alert" className="text-xs text-destructive">
                    {fieldErrors.photo}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-muted-foreground">{t("driverRequests.pendingReviewNote")}</p>
              <Button type="submit" variant="brand" disabled={submitting}>
                <Send size={15} strokeWidth={2} />
                {submitting ? t("common.saving") : t("driverRequests.submitBtn")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* My Submitted Requests */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {t("driverRequests.myRequestsTitle")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("driverRequests.myRequestsSubtitle")}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={loadRequests} disabled={loading}>
            <RefreshCw size={14} /> {t("manage.freshness.refresh")}
          </Button>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1" role="tablist">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={statusTab === tab}
              onClick={() => setStatusTab(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                statusTab === tab
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab === "all" ? t("common.all") : t(`status.${tab}`)} ({countsByStatus[tab]})
            </button>
          ))}
        </div>

        {listError && <ErrorAlert message={listError} onRetry={loadRequests} />}

        {loading ? (
          <LoadingState message={t("common.loading")} />
        ) : visibleRequests.length === 0 ? (
          <EmptyState
            title={t("driverRequests.emptyTitle")}
            description={t("driverRequests.emptyDesc")}
          />
        ) : (
          <div className="space-y-3">
            {visibleRequests.map((req) => {
              const displayName = pickName(req, "name_en", "name_km");
              const displayDesc = pickName(req, "description_en", "description_km");
              const hasCoords = req.latitude !== null && req.longitude !== null;
              return (
                <Card key={req.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {req.photo_url && (
                          <img
                            src={req.photo_url}
                            alt={displayName}
                            className="h-14 w-20 rounded-md object-cover border border-border shrink-0"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-foreground">{displayName}</h3>
                            <StatusBadge value={req.status} />
                          </div>
                          {req.name_km && req.name_en && req.name_km !== displayName && (
                            <p className="text-xs text-muted-foreground">{req.name_km}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {req.area_name && (
                              <Badge variant="secondary">
                                <MapPin size={11} /> {req.area_name}
                              </Badge>
                            )}
                            <span className="inline-flex items-center gap-1 tabular-nums font-medium text-foreground">
                              <DollarSign size={12} /> ${req.estimated_price_usd} (
                              {formatRiel(req.estimated_fare_riel)})
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock size={12} /> {req.estimated_duration_minutes} min
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateTime(req.created_at)}
                        </span>
                        {req.status === "pending" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={withdrawingId === req.id}
                            onClick={() => handleWithdraw(req)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 size={14} /> {t("driverRequests.withdrawBtn")}
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="text-xs text-muted-foreground space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>
                          <strong className="text-foreground">{t("driverRequests.locationLabel")}:</strong>{" "}
                          {req.address}
                        </span>
                        {hasCoords && (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${req.latitude},${req.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <ExternalLink size={11} /> {req.latitude}, {req.longitude}
                          </a>
                        )}
                      </div>
                      {displayDesc && <p className="leading-relaxed">{displayDesc}</p>}
                      {req.driver_note && (
                        <p>
                          <strong className="text-foreground">
                            {t("driverRequests.additionalInfoLabel")}:
                          </strong>{" "}
                          {req.driver_note}
                        </p>
                      )}
                    </div>

                    {req.status === "approved" && req.resolved_destination && (
                      <Alert variant="success">
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                        <div className="flex flex-1 flex-wrap items-center justify-between gap-2 text-xs">
                          <span>
                            {t("driverRequests.approvedBanner", {
                              name: req.resolved_destination_name_en || req.name_en,
                            })}
                          </span>
                          <Button asChild variant="outline" size="sm" className="bg-background h-7 text-xs">
                            <Link to={`/destinations/${req.resolved_destination}`}>
                              {t("driverRequests.viewDestinationBtn")}
                            </Link>
                          </Button>
                        </div>
                      </Alert>
                    )}

                    {req.review_note && (
                      <Alert variant={req.status === "rejected" ? "destructive" : "info"}>
                        <span className="text-xs">
                          <strong>{t("driverRequests.moderatorNoteLabel")}:</strong> {req.review_note}
                        </span>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
