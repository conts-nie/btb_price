import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Link2,
  MapPin,
  MapPinned,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { extractApiError } from "@/api/client";
import {
  approveManageDestinationRequest,
  getManageDestinationRequests,
  rejectManageDestinationRequest,
} from "@/api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select, Separator, Textarea } from "@/components/ui/input";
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

const STATUS_FILTERS = ["pending", "approved", "rejected", "all"];

function buildEditForm(req) {
  return {
    name_en: req.name_en || "",
    name_km: req.name_km || "",
    area: req.area ? String(req.area) : "",
    location: req.location ? String(req.location) : "",
    address: req.address || "",
    latitude: req.latitude != null ? String(req.latitude) : "",
    longitude: req.longitude != null ? String(req.longitude) : "",
    estimated_duration_minutes: String(req.estimated_duration_minutes || 120),
    suggested_fare_riel: req.estimated_fare_riel ? String(req.estimated_fare_riel) : "",
    description_en: req.description_en || "",
    description_km: req.description_km || "",
    is_active: true,
    review_note: "",
  };
}

export function DestinationRequestsPanel({
  areas = [],
  locations = [],
  activeDestinations = [],
  onPendingCountChange,
  onDestinationCreated,
}) {
  const { t } = useTranslation();

  const [statusFilter, setStatusFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("");

  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, all: 0 });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bannerMsg, setBannerMsg] = useState("");

  // Inspect / review modal state
  const [selected, setSelected] = useState(null);
  const [actionTab, setActionTab] = useState("create_new"); // create_new | link_existing | reject
  const [editForm, setEditForm] = useState(null);
  const [mapError, setMapError] = useState("");
  const [areaValidation, setAreaValidation] = useState({
    outsideArea: false,
    confirmed: false,
    detectedArea: "",
    areaLabel: "",
  });
  const [replacementPhoto, setReplacementPhoto] = useState(null);
  const [clearPhoto, setClearPhoto] = useState(false);
  const [linkDestinationId, setLinkDestinationId] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (statusFilter !== "all") params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      if (areaFilter) params.area = areaFilter;

      const data = await getManageDestinationRequests(params);
      const list = Array.isArray(data) ? data : data?.results || [];
      const nextCounts = data?.counts || {
        pending: list.filter((r) => r.status === "pending").length,
        approved: list.filter((r) => r.status === "approved").length,
        rejected: list.filter((r) => r.status === "rejected").length,
        all: list.length,
      };
      setRows(list);
      setCounts(nextCounts);
      if (typeof onPendingCountChange === "function") {
        onPendingCountChange(nextCounts.pending ?? 0);
      }
    } catch (err) {
      setError(extractApiError(err, t("manage.destRequests.loadError")).message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, areaFilter, onPendingCountChange, t]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const hasFilters = Boolean(search.trim() || areaFilter);

  const filteredLocations = useMemo(() => {
    if (!editForm?.area) return locations;
    const hasAreaField = locations.some((loc) => loc.area != null);
    if (!hasAreaField) return locations;
    return locations.filter((loc) => String(loc.area) === String(editForm.area));
  }, [locations, editForm?.area]);

  const selectedAreaName = useMemo(
    () => areas.find((a) => String(a.id) === String(editForm?.area))?.name || "",
    [areas, editForm?.area]
  );

  const openReview = (req) => {
    setSelected(req);
    setEditForm(buildEditForm(req));
    setMapError("");
    setAreaValidation({ outsideArea: false, confirmed: false, detectedArea: "", areaLabel: "" });
    setReplacementPhoto(null);
    setClearPhoto(false);
    const firstActiveDup = (req.potential_duplicates || []).find((d) => d.is_active);
    setLinkDestinationId(firstActiveDup ? String(firstActiveDup.id) : "");
    setLinkNote("");
    setRejectReason("");
    setActionTab("create_new");
    setModalError("");
    setFieldErrors({});
  };

  const handleRequestMapChange = useCallback(
    ({ latitude: nextLat, longitude: nextLng, address: nextAddress }) => {
      setMapError("");
      setEditForm((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          latitude: nextLat || "",
          longitude: nextLng || "",
          address: nextLat ? (nextAddress ?? prev.address) : prev.address,
        };
      });
    },
    []
  );

  const handleRequestAreaValidationChange = useCallback((state) => {
    setAreaValidation(state);
    if (!state.outsideArea || state.confirmed) {
      setMapError("");
    }
  }, []);

  const handleEditAreaChange = (nextArea) => {
    setMapError("");
    setEditForm((prev) => {
      if (!prev) return prev;
      if (!prev.location) return { ...prev, area: nextArea };
      const currentLoc = locations.find((loc) => String(loc.id) === String(prev.location));
      const stillMatches =
        !nextArea ||
        !currentLoc ||
        currentLoc.area == null ||
        String(currentLoc.area) === String(nextArea);
      return {
        ...prev,
        area: nextArea,
        location: stillMatches ? prev.location : "",
      };
    });
  };

  const handleApproveCreate = async (e) => {
    e.preventDefault();
    if (!selected || !editForm || busy) return;
    setModalError("");
    setFieldErrors({});

    const localErrors = {};
    if (editForm.name_en.trim().length < 2) {
      localErrors.name_en = t("manage.destRequests.nameMinError");
    }
    if (!editForm.area) {
      localErrors.area = t("manage.destRequests.areaRequired");
    }
    const dur = Number(editForm.estimated_duration_minutes);
    if (!Number.isInteger(dur) || dur < 15 || dur > 720) {
      localErrors.estimated_duration_minutes = t("manage.destRequests.durationRangeError");
    }
    const hasLat = editForm.latitude.trim() !== "";
    const hasLng = editForm.longitude.trim() !== "";
    if (hasLat !== hasLng) {
      localErrors.latitude = t("manage.destRequests.coordsPairError");
    }
    if (hasLat && hasLng && areaValidation.outsideArea && !areaValidation.confirmed) {
      setMapError(
        t("submit.mapOutsideConfirmRequired", {
          area: areaValidation.areaLabel || selectedAreaName,
        })
      );
      return;
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setModalError(t("manage.destRequests.checkFieldsError"));
      return;
    }

    setBusy(true);
    setBannerMsg("");
    try {
      let payload;
      if (replacementPhoto) {
        const fd = new FormData();
        fd.append("mode", "create_new");
        fd.append("name_en", editForm.name_en.trim());
        fd.append("name_km", editForm.name_km.trim());
        fd.append("area", editForm.area);
        fd.append("location", editForm.location || "");
        fd.append("address", editForm.address.trim());
        fd.append("latitude", editForm.latitude.trim());
        fd.append("longitude", editForm.longitude.trim());
        fd.append("estimated_duration_minutes", String(dur));
        fd.append("suggested_fare_riel", editForm.suggested_fare_riel.trim());
        fd.append("description_en", editForm.description_en.trim());
        fd.append("description_km", editForm.description_km.trim());
        fd.append("is_active", editForm.is_active ? "true" : "false");
        fd.append("review_note", editForm.review_note.trim());
        fd.append("photo", replacementPhoto);
        payload = fd;
      } else {
        payload = {
          mode: "create_new",
          name_en: editForm.name_en.trim(),
          name_km: editForm.name_km.trim(),
          area: Number(editForm.area),
          location: editForm.location ? Number(editForm.location) : null,
          address: editForm.address.trim(),
          latitude: hasLat ? editForm.latitude.trim() : null,
          longitude: hasLng ? editForm.longitude.trim() : null,
          estimated_duration_minutes: dur,
          suggested_fare_riel: editForm.suggested_fare_riel.trim()
            ? Number(editForm.suggested_fare_riel.trim())
            : null,
          description_en: editForm.description_en.trim(),
          description_km: editForm.description_km.trim(),
          is_active: editForm.is_active,
          clear_photo: clearPhoto,
          review_note: editForm.review_note.trim(),
        };
      }

      const updated = await approveManageDestinationRequest(selected.id, payload);
      setBannerMsg(
        t("manage.destRequests.approvedCreatedMsg", {
          name: updated.resolved_destination_name_en || updated.name_en,
          driver: updated.driver_name,
        })
      );
      setSelected(null);
      await loadRequests();
      if (typeof onDestinationCreated === "function") {
        onDestinationCreated();
      }
    } catch (err) {
      const parsed = extractApiError(err, t("manage.destRequests.approveError"));
      setModalError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setBusy(false);
    }
  };

  const handleApproveLink = async (e) => {
    e.preventDefault();
    if (!selected || busy) return;
    setModalError("");
    setFieldErrors({});

    if (!linkDestinationId) {
      setFieldErrors({ existing_destination: t("manage.destRequests.selectExistingRequired") });
      setModalError(t("manage.destRequests.selectExistingRequired"));
      return;
    }

    setBusy(true);
    setBannerMsg("");
    try {
      const updated = await approveManageDestinationRequest(selected.id, {
        mode: "link_existing",
        existing_destination: Number(linkDestinationId),
        review_note: linkNote.trim(),
      });
      setBannerMsg(
        t("manage.destRequests.approvedLinkedMsg", {
          name: updated.resolved_destination_name_en || updated.name_en,
          driver: updated.driver_name,
        })
      );
      setSelected(null);
      await loadRequests();
      if (typeof onDestinationCreated === "function") {
        onDestinationCreated();
      }
    } catch (err) {
      const parsed = extractApiError(err, t("manage.destRequests.approveError"));
      setModalError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    if (!selected || busy) return;
    setModalError("");
    setFieldErrors({});
    setBusy(true);
    setBannerMsg("");
    try {
      const updated = await rejectManageDestinationRequest(selected.id, rejectReason);
      setBannerMsg(
        t("manage.destRequests.rejectedMsg", {
          name: updated.name_en,
          driver: updated.driver_name,
        })
      );
      setSelected(null);
      await loadRequests();
    } catch (err) {
      const parsed = extractApiError(err, t("manage.destRequests.rejectError"));
      setModalError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setBusy(false);
    }
  };

  const formatDuplicateReason = (reason, distanceMeters) => {
    if (reason === "exact_name") return t("manage.destRequests.dupExactName");
    if (reason === "similar_name") return t("manage.destRequests.dupSimilarName");
    if (reason === "nearby_coords") {
      return distanceMeters != null
        ? t("manage.destRequests.dupNearbyMeters", { meters: distanceMeters })
        : t("manage.destRequests.dupNearby");
    }
    return reason;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1"
          role="tablist"
          aria-label={t("manage.destRequests.statusFilterLabel")}
        >
          {STATUS_FILTERS.map((key) => {
            const countVal = counts[key] ?? 0;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={statusFilter === key}
                onClick={() => setStatusFilter(key)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  statusFilter === key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>
                  {key === "all" ? t("manage.freshness.allStatuses") : t(`status.${key}`)}
                </span>
                <Badge
                  variant={key === "pending" && countVal > 0 ? "warning" : "secondary"}
                  className="px-1.5 py-0 text-[10px]"
                >
                  {countVal}
                </Badge>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadRequests}
          disabled={loading}
        >
          <RefreshCw size={14} strokeWidth={2} />
          {t("manage.freshness.refresh")}
        </Button>
      </div>

      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("manage.destRequests.searchPlaceholder")}
                aria-label={t("manage.destRequests.searchPlaceholder")}
                className="h-9 pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label={t("browse.clearSearch")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} strokeWidth={2} />
                </button>
              )}
            </div>
            <div className="sm:col-span-4">
              <Select
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                aria-label={t("manage.destinations.colArea")}
                className="h-9 min-w-0"
              >
                <option value="">{t("manage.destinations.allAreas")}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center justify-end gap-2 sm:col-span-2">
              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setAreaFilter("");
                  }}
                >
                  <RotateCcw size={14} />
                  {t("common.resetFilters")}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {bannerMsg && (
        <Alert variant="success">
          <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{bannerMsg}</span>
        </Alert>
      )}
      {error && <ErrorAlert message={error} onRetry={loadRequests} />}

      {loading ? (
        <LoadingState message={t("common.loading")} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            statusFilter === "pending"
              ? t("manage.destRequests.emptyPendingTitle")
              : t("manage.destRequests.emptyTitle")
          }
          description={
            statusFilter === "pending"
              ? t("manage.destRequests.emptyPendingDesc")
              : t("manage.destRequests.emptyDesc")
          }
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("manage.destinations.colName")}</TableHead>
                <TableHead>{t("manage.destRequests.colLocation")}</TableHead>
                <TableHead>{t("manage.drivers.colDriver")}</TableHead>
                <TableHead>{t("manage.destRequests.colEstimate")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("manage.destRequests.colSubmitted")}</TableHead>
                <TableHead className="text-right">{t("manage.freshness.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((req) => {
                const dupCount = (req.potential_duplicates || []).length;
                return (
                  <TableRow key={req.id}>
                    <TableCell>
                      <div className="flex items-start gap-3">
                        {req.photo_url ? (
                          <img
                            src={req.photo_url}
                            alt={req.name_en}
                            className="h-10 w-14 rounded object-cover border border-border shrink-0"
                          />
                        ) : (
                          <div className="grid h-10 w-14 place-items-center rounded border border-border bg-muted text-muted-foreground shrink-0">
                            <ImageIcon size={16} />
                          </div>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-foreground">{req.name_en}</div>
                          {req.name_km && (
                            <div className="text-xs text-muted-foreground">{req.name_km}</div>
                          )}
                          {req.description_en && (
                            <p className="text-xs text-muted-foreground line-clamp-1 max-w-[240px]">
                              {req.description_en}
                            </p>
                          )}
                          {req.status === "pending" && dupCount > 0 && (
                            <Badge variant="warning" className="mt-1 gap-1 text-[10px]">
                              <AlertTriangle size={11} />
                              {t("manage.destRequests.possibleDuplicateBadge", { count: dupCount })}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-foreground">{req.area_name || "—"}</div>
                      {req.address && (
                        <div className="text-muted-foreground max-w-[200px] truncate" title={req.address}>
                          {req.address}
                        </div>
                      )}
                      {req.latitude != null && req.longitude != null && (
                        <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                          <MapPin size={10} />
                          {Number(req.latitude).toFixed(4)}, {Number(req.longitude).toFixed(4)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-foreground">{req.driver_name}</div>
                      <div className="text-muted-foreground">@{req.driver_username}</div>
                      {req.driver_vehicle_plate && (
                        <div className="text-muted-foreground capitalize">
                          {(req.driver_vehicle_type || "").replace("_", " ")} · {req.driver_vehicle_plate}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <div className="font-semibold text-foreground tabular-nums">
                        {req.estimated_price_usd ? `$${req.estimated_price_usd}` : "—"}
                        {req.estimated_fare_riel ? (
                          <span className="ml-1 font-normal text-muted-foreground">
                            ({formatRiel(req.estimated_fare_riel)})
                          </span>
                        ) : null}
                      </div>
                      <div className="text-muted-foreground tabular-nums">
                        {req.estimated_duration_minutes} min
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <StatusBadge value={req.status} />
                        {req.status === "approved" && req.resolved_destination_name_en && (
                          <div className="text-[11px] text-muted-foreground">
                            {req.resolution_type === "linked_existing"
                              ? t("manage.destRequests.linkedShort", {
                                  name: req.resolved_destination_name_en,
                                })
                              : t("manage.destRequests.createdShort", {
                                  name: req.resolved_destination_name_en,
                                })}
                          </div>
                        )}
                        {req.status === "rejected" && req.review_note && (
                          <div
                            className="text-[11px] text-muted-foreground max-w-[180px] truncate"
                            title={req.review_note}
                          >
                            {req.review_note}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDate(req.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant={req.status === "pending" ? "brand" : "outline"}
                        size="sm"
                        onClick={() => openReview(req)}
                      >
                        <Eye size={14} strokeWidth={2} />
                        {req.status === "pending"
                          ? t("manage.destRequests.reviewBtn")
                          : t("manage.destRequests.inspectBtn")}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Inspection, Editing, Approval & Rejection Modal */}
      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{selected.name_en}</span>
                  <StatusBadge value={selected.status} />
                </DialogTitle>
                <DialogDescription>
                  {t("manage.destRequests.submittedMeta", {
                    driver: selected.driver_name,
                    date: formatDateTime(selected.created_at),
                  })}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                {/* 1. Submitting Driver Info */}
                <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("manage.destRequests.driverInfoHeading")}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                    <div>
                      <div className="font-semibold text-foreground">{selected.driver_name}</div>
                      <div className="text-muted-foreground">@{selected.driver_username}</div>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <Phone size={13} className="mt-0.5 text-muted-foreground shrink-0" />
                      <span className="font-mono text-foreground">{selected.driver_phone || "—"}</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <Car size={13} className="mt-0.5 text-muted-foreground shrink-0" />
                      <span className="capitalize text-foreground">
                        {(selected.driver_vehicle_type || "").replace("_", " ")} ·{" "}
                        {selected.driver_vehicle_plate}
                      </span>
                    </div>
                  </div>
                  {selected.driver_note && (
                    <div className="rounded-md border border-border bg-background px-3 py-2 text-xs">
                      <strong className="text-foreground">
                        {t("manage.destRequests.driverNoteLabel")}:
                      </strong>{" "}
                      <span className="text-muted-foreground">{selected.driver_note}</span>
                    </div>
                  )}
                </div>

                {/* 2. Original Submitted Details (Immutable Snapshot) */}
                <div className="rounded-lg border border-border bg-background p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("manage.destRequests.originalSubmissionHeading")}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="secondary" className="tabular-nums">
                        {selected.estimated_price_usd ? `$${selected.estimated_price_usd}` : "—"}
                        {selected.estimated_fare_riel
                          ? ` (${formatRiel(selected.estimated_fare_riel)})`
                          : ""}
                      </Badge>
                      <Badge variant="outline" className="gap-1 tabular-nums">
                        <Clock size={11} />
                        {selected.estimated_duration_minutes} min
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">{t("manage.destinations.nameEn")}: </span>
                      <span className="font-medium text-foreground">{selected.name_en}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t("manage.destinations.nameKm")}: </span>
                      <span className="font-medium text-foreground">{selected.name_km || "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t("manage.destinations.colArea")}: </span>
                      <span className="font-medium text-foreground">{selected.area_name || "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t("manage.destRequests.colLocation")}:{" "}
                      </span>
                      <span className="font-medium text-foreground">{selected.address || "—"}</span>
                    </div>
                  </div>

                  {selected.latitude != null && selected.longitude != null && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                        <MapPinned size={13} />
                        {selected.latitude}, {selected.longitude}
                      </span>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${selected.latitude},${selected.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary underline"
                      >
                        <ExternalLink size={12} />
                        {t("driverRequests.openInMaps")}
                      </a>
                    </div>
                  )}

                  {(selected.description_en || selected.description_km) && (
                    <div className="space-y-1 text-xs">
                      {selected.description_en && (
                        <p className="text-foreground leading-relaxed">{selected.description_en}</p>
                      )}
                      {selected.description_km && (
                        <p className="text-muted-foreground leading-relaxed">{selected.description_km}</p>
                      )}
                    </div>
                  )}

                  {selected.photo_url && (
                    <div>
                      <img
                        src={selected.photo_url}
                        alt={selected.name_en}
                        className="max-h-44 rounded-lg border border-border object-cover"
                      />
                    </div>
                  )}
                </div>

                {/* Already-reviewed summary */}
                {selected.status !== "pending" && (
                  <div className="space-y-2">
                    <Alert variant={selected.status === "approved" ? "success" : "warning"}>
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold">
                          {selected.status === "approved"
                            ? selected.resolution_type === "linked_existing"
                              ? t("manage.destRequests.resolvedLinkedSummary", {
                                  name: selected.resolved_destination_name_en || selected.name_en,
                                })
                              : t("manage.destRequests.resolvedCreatedSummary", {
                                  name: selected.resolved_destination_name_en || selected.name_en,
                                })
                            : t("manage.destRequests.resolvedRejectedSummary")}
                        </div>
                        {selected.reviewed_at && (
                          <div className="text-muted-foreground">
                            {t("manage.destRequests.reviewedByMeta", {
                              reviewer: selected.reviewed_by_username || "Moderator",
                              date: formatDateTime(selected.reviewed_at),
                            })}
                          </div>
                        )}
                        {selected.review_note && (
                          <div className="pt-1">
                            <strong>{t("manage.destRequests.moderatorNoteLabel")}:</strong>{" "}
                            {selected.review_note}
                          </div>
                        )}
                      </div>
                    </Alert>

                    {selected.approved_overrides &&
                      Object.keys(selected.approved_overrides).length > 0 && (
                        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                          <div className="font-semibold text-foreground">
                            {t("manage.destRequests.overridesSavedTitle")}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.keys(selected.approved_overrides).map((field) => (
                              <Badge key={field} variant="outline" className="font-mono text-[11px]">
                                {field}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {/* Pending review actions */}
                {selected.status === "pending" && editForm && (
                  <>
                    {/* Duplicate detection warning */}
                    {(selected.potential_duplicates || []).length > 0 && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3.5 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                          <AlertTriangle size={15} className="shrink-0" />
                          {t("manage.destRequests.duplicateWarningTitle")}
                        </div>
                        <p className="text-xs text-amber-800">
                          {t("manage.destRequests.duplicateWarningDesc")}
                        </p>
                        <div className="space-y-1.5">
                          {selected.potential_duplicates.map((dup) => (
                            <div
                              key={dup.id}
                              className="flex flex-col gap-2 rounded-md border border-amber-200 bg-background px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0 text-xs space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-foreground">{dup.name_en}</span>
                                  {dup.name_km && (
                                    <span className="text-muted-foreground">({dup.name_km})</span>
                                  )}
                                  {!dup.is_active && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      {t("common.inactive")}
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                                  <span>{dup.area_name}</span>
                                  {(dup.match_reasons || []).map((r) => (
                                    <Badge key={r} variant="warning" className="text-[10px]">
                                      {formatDuplicateReason(r, dup.distance_meters)}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                              {dup.is_active && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setLinkDestinationId(String(dup.id));
                                    setActionTab("link_existing");
                                    setModalError("");
                                    setFieldErrors({});
                                  }}
                                >
                                  <Link2 size={14} />
                                  {t("manage.destRequests.useExistingBtn")}
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <Separator />

                    {/* Moderator decision switcher */}
                    <div
                      className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1"
                      role="tablist"
                      aria-label={t("manage.destRequests.decisionModeLabel")}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={actionTab === "create_new"}
                        onClick={() => {
                          setActionTab("create_new");
                          setModalError("");
                          setFieldErrors({});
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                          actionTab === "create_new"
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <ShieldCheck size={14} />
                        {t("manage.destRequests.modeCreateNew")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={actionTab === "link_existing"}
                        onClick={() => {
                          setActionTab("link_existing");
                          setModalError("");
                          setFieldErrors({});
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                          actionTab === "link_existing"
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Link2 size={14} />
                        {t("manage.destRequests.modeLinkExisting")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={actionTab === "reject"}
                        onClick={() => {
                          setActionTab("reject");
                          setModalError("");
                          setFieldErrors({});
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                          actionTab === "reject"
                            ? "bg-background text-destructive shadow-xs"
                            : "text-muted-foreground hover:text-destructive"
                        }`}
                      >
                        <XCircle size={14} />
                        {t("manage.destRequests.modeReject")}
                      </button>
                    </div>

                    {modalError && <ErrorAlert message={modalError} />}

                    {/* Mode 1: Edit details & Approve as new destination */}
                    {actionTab === "create_new" && (
                      <form onSubmit={handleApproveCreate} className="space-y-3.5" noValidate>
                        <p className="text-xs text-muted-foreground">
                          {t("manage.destRequests.editBeforeApproveHint")}
                        </p>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-name-en">
                              {t("manage.destinations.nameEn")} *
                            </Label>
                            <Input
                              id="req-approve-name-en"
                              value={editForm.name_en}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, name_en: e.target.value }))
                              }
                              required
                            />
                            {fieldErrors.name_en && (
                              <p className="text-xs text-destructive">{fieldErrors.name_en}</p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-name-km">
                              {t("manage.destinations.nameKm")}
                            </Label>
                            <Input
                              id="req-approve-name-km"
                              value={editForm.name_km}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, name_km: e.target.value }))
                              }
                            />
                            {fieldErrors.name_km && (
                              <p className="text-xs text-destructive">{fieldErrors.name_km}</p>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-area">
                              {t("manage.destinations.colArea")} *
                            </Label>
                            <Select
                              id="req-approve-area"
                              value={editForm.area}
                              onChange={(e) => handleEditAreaChange(e.target.value)}
                              required
                            >
                              <option value="">—</option>
                              {areas.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                            </Select>
                            {fieldErrors.area && (
                              <p className="text-xs text-destructive">{fieldErrors.area}</p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-location">
                              {t("manage.destinations.linkedLocation")}
                            </Label>
                            <Select
                              id="req-approve-location"
                              value={editForm.location}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, location: e.target.value }))
                              }
                            >
                              <option value="">{t("manage.destinations.noneOption")}</option>
                              {filteredLocations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.name}
                                </option>
                              ))}
                            </Select>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="req-approve-address">
                            {t("manage.destRequests.addressLabel")}
                          </Label>
                          <Input
                            id="req-approve-address"
                            value={editForm.address}
                            onChange={(e) =>
                              setEditForm((p) => ({ ...p, address: e.target.value }))
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label>{t("manage.destinations.mapPickerLabel")}</Label>
                          <LocationPickerMap
                            key={`req-${selected.id}`}
                            latitude={editForm.latitude}
                            longitude={editForm.longitude}
                            address={editForm.address}
                            selectedAreaName={selectedAreaName}
                            initialName={editForm.name_en || ""}
                            initialSource={selected.latitude != null ? "saved" : "initial"}
                            onChange={handleRequestMapChange}
                            onAreaValidationChange={handleRequestAreaValidationChange}
                            error={mapError || fieldErrors.latitude || fieldErrors.longitude}
                            required={false}
                            mapClassName="h-[240px] sm:h-[290px]"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-duration">
                              {t("manage.destinations.durationMinutes")} *
                            </Label>
                            <Input
                              id="req-approve-duration"
                              type="number"
                              min="15"
                              max="720"
                              value={editForm.estimated_duration_minutes}
                              onChange={(e) =>
                                setEditForm((p) => ({
                                  ...p,
                                  estimated_duration_minutes: e.target.value,
                                }))
                              }
                              required
                            />
                            {fieldErrors.estimated_duration_minutes && (
                              <p className="text-xs text-destructive">
                                {fieldErrors.estimated_duration_minutes}
                              </p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-fare">
                              {t("manage.destinations.suggestedFareRiel")}
                            </Label>
                            <Input
                              id="req-approve-fare"
                              type="number"
                              min="1"
                              value={editForm.suggested_fare_riel}
                              onChange={(e) =>
                                setEditForm((p) => ({
                                  ...p,
                                  suggested_fare_riel: e.target.value,
                                }))
                              }
                            />
                            {fieldErrors.suggested_fare_riel && (
                              <p className="text-xs text-destructive">
                                {fieldErrors.suggested_fare_riel}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-desc-en">
                              {t("manage.destinations.descEn")}
                            </Label>
                            <Textarea
                              id="req-approve-desc-en"
                              rows={2}
                              value={editForm.description_en}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, description_en: e.target.value }))
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="req-approve-desc-km">
                              {t("manage.destinations.descKm")}
                            </Label>
                            <Textarea
                              id="req-approve-desc-km"
                              rows={2}
                              value={editForm.description_km}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, description_km: e.target.value }))
                              }
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="req-approve-photo">
                            {t("manage.destinations.photoLabel")}
                          </Label>
                          {selected.photo_url && !replacementPhoto && (
                            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                              <input
                                type="checkbox"
                                checked={clearPhoto}
                                onChange={(e) => setClearPhoto(e.target.checked)}
                              />
                              <span>{t("manage.destRequests.discardDriverPhoto")}</span>
                            </label>
                          )}
                          <Input
                            id="req-approve-photo"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              setReplacementPhoto(f);
                              if (f) setClearPhoto(false);
                            }}
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="req-approve-note">
                            {t("manage.destRequests.approvalNoteLabel")}
                          </Label>
                          <Textarea
                            id="req-approve-note"
                            rows={2}
                            maxLength={400}
                            value={editForm.review_note}
                            onChange={(e) =>
                              setEditForm((p) => ({ ...p, review_note: e.target.value }))
                            }
                            placeholder={t("manage.destRequests.approvalNotePlaceholder")}
                          />
                        </div>

                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editForm.is_active}
                            onChange={(e) =>
                              setEditForm((p) => ({ ...p, is_active: e.target.checked }))
                            }
                          />
                          <span>{t("manage.destinations.activeLabel")}</span>
                        </label>

                        <DialogFooter className="gap-2 pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => setSelected(null)}
                          >
                            {t("common.cancel")}
                          </Button>
                          <Button type="submit" variant="brand" size="sm" disabled={busy}>
                            <ShieldCheck size={15} strokeWidth={2} />
                            {busy
                              ? t("common.saving")
                              : t("manage.destRequests.approveCreateBtn")}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}

                    {/* Mode 2: Link to an existing official destination without overwriting it */}
                    {actionTab === "link_existing" && (
                      <form onSubmit={handleApproveLink} className="space-y-3.5" noValidate>
                        <p className="text-xs text-muted-foreground">
                          {t("manage.destRequests.linkExistingHint")}
                        </p>

                        <div className="space-y-1">
                          <Label htmlFor="req-link-existing">
                            {t("manage.destRequests.existingDestinationLabel")} *
                          </Label>
                          <Select
                            id="req-link-existing"
                            value={linkDestinationId}
                            onChange={(e) => setLinkDestinationId(e.target.value)}
                            required
                          >
                            <option value="">{t("manage.destRequests.chooseExistingOption")}</option>
                            {activeDestinations.map((dest) => (
                              <option key={dest.id} value={dest.id}>
                                {dest.name_en}
                                {dest.area_name ? ` — ${dest.area_name}` : ""}
                              </option>
                            ))}
                          </Select>
                          {fieldErrors.existing_destination && (
                            <p className="text-xs text-destructive">
                              {fieldErrors.existing_destination}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="req-link-note">
                            {t("manage.destRequests.approvalNoteLabel")}
                          </Label>
                          <Textarea
                            id="req-link-note"
                            rows={2}
                            maxLength={400}
                            value={linkNote}
                            onChange={(e) => setLinkNote(e.target.value)}
                            placeholder={t("manage.destRequests.linkNotePlaceholder")}
                          />
                        </div>

                        <DialogFooter className="gap-2 pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => setSelected(null)}
                          >
                            {t("common.cancel")}
                          </Button>
                          <Button type="submit" variant="brand" size="sm" disabled={busy}>
                            <Link2 size={15} strokeWidth={2} />
                            {busy
                              ? t("common.saving")
                              : t("manage.destRequests.approveLinkBtn")}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}

                    {/* Mode 3: Reject with optional reason */}
                    {actionTab === "reject" && (
                      <form onSubmit={handleReject} className="space-y-3.5" noValidate>
                        <p className="text-xs text-muted-foreground">
                          {t("manage.destRequests.rejectHint")}
                        </p>

                        <div className="space-y-1">
                          <Label htmlFor="req-reject-reason">
                            {t("manage.destRequests.rejectReasonLabel")}
                          </Label>
                          <Textarea
                            id="req-reject-reason"
                            rows={3}
                            maxLength={400}
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder={t("manage.destRequests.rejectReasonPlaceholder")}
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {t("manage.destRequests.rejectReasonHelper")}
                          </p>
                        </div>

                        <DialogFooter className="gap-2 pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => setSelected(null)}
                          >
                            {t("common.cancel")}
                          </Button>
                          <Button type="submit" variant="destructive" size="sm" disabled={busy}>
                            <XCircle size={15} strokeWidth={2} />
                            {busy
                              ? t("common.saving")
                              : t("manage.destRequests.confirmRejectBtn")}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
