import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Inbox,
  MapPin,
  MapPinned,
  Navigation,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { getAreas, getLocations } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import {
  createManageDestination,
  deleteManageDestination,
  getManageDestinationRequests,
  getManageDestinations,
  updateManageDestination,
} from "@/api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { LocationPickerMap } from "@/components/LocationPickerMap";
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
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRiel } from "@/utils/format";
import { DestinationRequestsPanel } from "./DestinationRequestsPanel";

const EMPTY_FORM = {
  name_en: "",
  name_km: "",
  area: "",
  location: "",
  address: "",
  latitude: "",
  longitude: "",
  estimated_duration_minutes: "120",
  suggested_fare_riel: "",
  description_en: "",
  description_km: "",
  is_active: true,
};

export function ManageDestinationsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const section = searchParams.get("tab") === "requests" ? "requests" : "official";

  const setSection = (nextSection) => {
    const next = new URLSearchParams(searchParams);
    if (nextSection === "requests") {
      next.set("tab", "requests");
    } else {
      next.delete("tab");
    }
    setSearchParams(next, { replace: true });
  };

  const [rows, setRows] = useState([]);
  const [activeDestinations, setActiveDestinations] = useState([]);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // all | active | inactive

  // Create / edit dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photo, setPhoto] = useState(null);
  const [clearPhoto, setClearPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [mapError, setMapError] = useState("");
  const [areaValidation, setAreaValidation] = useState({
    outsideArea: false,
    confirmed: false,
    detectedArea: "",
    areaLabel: "",
  });

  // Row quick toggle & safe delete dialog
  const [togglingId, setTogglingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([getAreas(), getLocations()])
      .then(([areaRows, locRows]) => {
        setAreas(areaRows || []);
        setLocations(locRows || []);
      })
      .catch(() => {});

    if (typeof getManageDestinationRequests === "function") {
      getManageDestinationRequests({ status: "pending" })
        .then((res) => {
          const pending =
            typeof res?.counts?.pending === "number"
              ? res.counts.pending
              : Array.isArray(res?.results)
                ? res.results.length
                : Array.isArray(res)
                  ? res.length
                  : 0;
          setPendingRequestCount(pending);
        })
        .catch(() => {});
    }
  }, []);

  const loadDestinations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (areaFilter) params.area = areaFilter;
      if (statusFilter === "active") params.is_active = "true";
      if (statusFilter === "inactive") params.is_active = "false";

      const destRows = await getManageDestinations(params);
      const list = Array.isArray(destRows) ? destRows : destRows?.results || [];
      setRows(list);
      if (!search.trim() && !areaFilter && statusFilter === "all") {
        setActiveDestinations(list.filter((d) => d.is_active !== false));
      }
    } catch (err) {
      setError(extractApiError(err, t("manage.destinations.loadError")).message);
    } finally {
      setLoading(false);
    }
  }, [search, areaFilter, statusFilter, t]);

  useEffect(() => {
    loadDestinations();
  }, [loadDestinations]);

  const refreshActiveDestinations = useCallback(() => {
    getManageDestinations({ is_active: "true" })
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.results || [];
        setActiveDestinations(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (section === "requests") {
      refreshActiveDestinations();
    }
  }, [section, refreshActiveDestinations]);

  const hasFilters = Boolean(search.trim() || areaFilter || statusFilter !== "all");

  const filteredLocations = useMemo(() => {
    if (!form.area) return locations;
    const hasAreaField = locations.some((loc) => loc.area != null);
    if (!hasAreaField) return locations;
    return locations.filter((loc) => String(loc.area) === String(form.area));
  }, [locations, form.area]);

  const selectedFormAreaName = useMemo(
    () => areas.find((a) => String(a.id) === String(form.area))?.name || "",
    [areas, form.area]
  );

  const handleMapLocationChange = useCallback(
    ({ latitude: nextLat, longitude: nextLng, address: nextAddress }) => {
      setMapError("");
      setForm((prev) => ({
        ...prev,
        latitude: nextLat || "",
        longitude: nextLng || "",
        address: nextLat ? (nextAddress ?? prev.address) : prev.address,
      }));
    },
    []
  );

  const handleAreaValidationChange = useCallback((state) => {
    setAreaValidation(state);
    if (!state.outsideArea || state.confirmed) {
      setMapError("");
    }
  }, []);

  const handleAreaChange = (nextArea) => {
    setMapError("");
    setForm((prev) => {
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

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, area: areas[0] ? String(areas[0].id) : "" });
    setPhoto(null);
    setClearPhoto(false);
    setFormError("");
    setFieldErrors({});
    setMapError("");
    setAreaValidation({ outsideArea: false, confirmed: false, detectedArea: "", areaLabel: "" });
    setDialogOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      name_en: row.name_en || "",
      name_km: row.name_km || "",
      area: row.area ? String(row.area) : "",
      location: row.location ? String(row.location) : "",
      address: row.address || "",
      latitude: row.latitude != null ? String(row.latitude) : "",
      longitude: row.longitude != null ? String(row.longitude) : "",
      estimated_duration_minutes: String(row.estimated_duration_minutes || 120),
      suggested_fare_riel: row.suggested_fare_riel ? String(row.suggested_fare_riel) : "",
      description_en: row.description_en || "",
      description_km: row.description_km || "",
      is_active: row.is_active !== false,
    });
    setPhoto(null);
    setClearPhoto(false);
    setFormError("");
    setFieldErrors({});
    setMapError("");
    setAreaValidation({ outsideArea: false, confirmed: false, detectedArea: "", areaLabel: "" });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError("");
    setFieldErrors({});
    setMapError("");

    const hasPin = Boolean(form.latitude.trim() && form.longitude.trim());
    if (hasPin && areaValidation.outsideArea && !areaValidation.confirmed) {
      setMapError(
        t("submit.mapOutsideConfirmRequired", {
          area: areaValidation.areaLabel || selectedFormAreaName,
        })
      );
      return;
    }

    const fd = new FormData();
    fd.append("name_en", form.name_en.trim());
    fd.append("name_km", form.name_km.trim());
    fd.append("area", form.area);
    fd.append("location", form.location || "");
    fd.append("address", form.address.trim());
    fd.append("latitude", form.latitude.trim());
    fd.append("longitude", form.longitude.trim());
    fd.append("estimated_duration_minutes", form.estimated_duration_minutes || "120");
    fd.append("suggested_fare_riel", form.suggested_fare_riel.trim());
    fd.append("description_en", form.description_en.trim());
    fd.append("description_km", form.description_km.trim());
    fd.append("is_active", form.is_active ? "true" : "false");
    if (photo) {
      fd.append("photo", photo);
    } else if (editing && clearPhoto) {
      fd.append("clear_photo", "true");
    }

    setSaving(true);
    try {
      if (editing) {
        await updateManageDestination(editing.id, fd);
        setMsg(t("manage.destinations.updatedMsg"));
      } else {
        await createManageDestination(fd);
        setMsg(t("manage.destinations.createdMsg"));
      }
      setDialogOpen(false);
      await loadDestinations();
    } catch (err) {
      const parsed = extractApiError(err, t("manage.destinations.saveError"));
      setFormError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row) => {
    if (togglingId) return;
    setTogglingId(row.id);
    setError("");
    setMsg("");
    try {
      const nextActive = !row.is_active;
      const fd = new FormData();
      fd.append("is_active", nextActive ? "true" : "false");
      await updateManageDestination(row.id, fd);
      setMsg(
        nextActive
          ? t("manage.destinations.activatedMsg", { name: row.name_en })
          : t("manage.destinations.deactivatedMsg", { name: row.name_en })
      );
      if (deleteTarget?.id === row.id) {
        setDeleteTarget(null);
      }
      await loadDestinations();
    } catch (err) {
      setError(extractApiError(err, t("manage.destinations.toggleError")).message);
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError("");
    setMsg("");
    try {
      await deleteManageDestination(deleteTarget.id);
      setMsg(t("manage.destinations.deletedMsg", { name: deleteTarget.name_en }));
      setDeleteTarget(null);
      await loadDestinations();
    } catch (err) {
      setError(extractApiError(err, t("manage.destinations.deleteError")).message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const areaNameById = Object.fromEntries(areas.map((a) => [String(a.id), a.name]));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("manage.destinations.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("manage.destinations.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-border bg-muted p-1 gap-1"
            role="tablist"
            aria-label={t("manage.destinations.title")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === "official"}
              onClick={() => setSection("official")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                section === "official"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <MapPinned size={14} strokeWidth={2} />
              {t("manage.destRequests.tabOfficial")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === "requests"}
              onClick={() => setSection("requests")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                section === "requests"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Inbox size={14} strokeWidth={2} />
              {t("manage.destRequests.tabRequests")}
              {pendingRequestCount > 0 && (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  {pendingRequestCount}
                </Badge>
              )}
            </button>
          </div>
          {section === "official" && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadDestinations}
                disabled={loading}
              >
                <RefreshCw size={15} strokeWidth={2} />
                {t("manage.freshness.refresh")}
              </Button>
              <Button type="button" variant="brand" size="sm" onClick={openCreate}>
                <Plus size={16} strokeWidth={2} />
                {t("manage.destinations.addBtn")}
              </Button>
            </>
          )}
        </div>
      </div>

      {section === "requests" ? (
        <DestinationRequestsPanel
          areas={areas}
          locations={locations}
          activeDestinations={activeDestinations}
          onPendingCountChange={setPendingRequestCount}
          onDestinationCreated={() => {
            loadDestinations();
            refreshActiveDestinations();
          }}
        />
      ) : (
        <>

      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("manage.destinations.searchPlaceholder")}
                aria-label={t("manage.destinations.searchPlaceholder")}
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
            <div className="sm:col-span-3">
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
            <div className="sm:col-span-2">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t("common.status")}
                className="h-9 min-w-0"
              >
                <option value="all">{t("manage.destinations.allStatuses")}</option>
                <option value="active">{t("common.active")}</option>
                <option value="inactive">{t("common.inactive")}</option>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {t("manage.destinations.totalCount", { count: rows.length })}
              </span>
              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setAreaFilter("");
                    setStatusFilter("all");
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

      {msg && (
        <Alert variant="success">
          <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{msg}</span>
        </Alert>
      )}
      {error && <ErrorAlert message={error} onRetry={loadDestinations} />}

      {loading ? (
        <LoadingState message={t("common.loading")} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            hasFilters
              ? t("manage.destinations.noFilteredTitle")
              : t("manage.destinations.emptyTitle")
          }
          description={
            hasFilters
              ? t("manage.destinations.noFilteredDesc")
              : t("manage.destinations.emptyDesc")
          }
          action={
            hasFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setAreaFilter("");
                  setStatusFilter("all");
                }}
              >
                <RotateCcw size={14} /> {t("common.resetFilters")}
              </Button>
            )
          }
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("manage.destinations.colName")}</TableHead>
                <TableHead>{t("manage.destinations.colArea")}</TableHead>
                <TableHead>{t("manage.destinations.colDuration")}</TableHead>
                <TableHead>{t("manage.destinations.colSuggestedFare")}</TableHead>
                <TableHead>{t("manage.destinations.colDrivers")}</TableHead>
                <TableHead>{t("manage.destinations.colBookings")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead className="text-right">{t("manage.freshness.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className={!row.is_active ? "opacity-75" : ""}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {row.photo_url ? (
                        <img
                          src={row.photo_url}
                          alt={row.name_en}
                          className="h-10 w-14 rounded object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="grid h-10 w-14 place-items-center rounded border border-border bg-muted text-muted-foreground shrink-0">
                          <ImageIcon size={16} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">{row.name_en}</div>
                        {row.name_km && (
                          <div className="text-xs text-muted-foreground">{row.name_km}</div>
                        )}
                        {(row.location_name || row.address || row.directions_url) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            {(row.location_name || row.address) && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={11} /> {row.location_name || row.address}
                              </span>
                            )}
                            {row.directions_url && (
                              <a
                                href={row.directions_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                              >
                                <Navigation size={10} /> {t("itemDetail.directions")}
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.area_name || areaNameById[String(row.area)] || "—"}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums whitespace-nowrap">
                    {row.estimated_duration_minutes} min
                  </TableCell>
                  <TableCell className="text-sm font-medium tabular-nums whitespace-nowrap">
                    {row.suggested_fare_riel ? formatRiel(row.suggested_fare_riel) : "—"}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">{row.driver_count ?? 0}</TableCell>
                  <TableCell className="text-sm tabular-nums">{row.booking_count ?? 0}</TableCell>
                  <TableCell>
                    <Badge variant={row.is_active ? "success" : "secondary"}>
                      {row.is_active ? t("common.active") : t("common.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={togglingId === row.id}
                        onClick={() => handleToggleActive(row)}
                        aria-label={
                          row.is_active
                            ? t("manage.destinations.toggleInactive")
                            : t("manage.destinations.toggleActive")
                        }
                        title={
                          row.is_active
                            ? t("manage.destinations.toggleInactive")
                            : t("manage.destinations.toggleActive")
                        }
                      >
                        <Power size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(row)}
                        aria-label={t("manage.destinations.editBtn")}
                        title={t("manage.destinations.editBtn")}
                      >
                        <Pencil size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-red-50 hover:text-destructive"
                        onClick={() => setDeleteTarget(row)}
                        aria-label={t("manage.destinations.deleteBtn")}
                        title={t("manage.destinations.deleteBtn")}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Create / Edit destination modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("manage.destinations.editTitle") : t("manage.destinations.addTitle")}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3.5" noValidate>
            {formError && <ErrorAlert message={formError} />}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="dest-name-en">{t("manage.destinations.nameEn")}</Label>
                <Input
                  id="dest-name-en"
                  value={form.name_en}
                  onChange={(e) => setForm((p) => ({ ...p, name_en: e.target.value }))}
                  required
                />
                {fieldErrors.name_en && (
                  <p className="text-xs text-destructive">{fieldErrors.name_en}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="dest-name-km">{t("manage.destinations.nameKm")}</Label>
                <Input
                  id="dest-name-km"
                  value={form.name_km}
                  onChange={(e) => setForm((p) => ({ ...p, name_km: e.target.value }))}
                />
                {fieldErrors.name_km && (
                  <p className="text-xs text-destructive">{fieldErrors.name_km}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="dest-area">{t("manage.destinations.colArea")}</Label>
                <Select
                  id="dest-area"
                  value={form.area}
                  onChange={(e) => handleAreaChange(e.target.value)}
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
                <Label htmlFor="dest-location">{t("manage.destinations.linkedLocation")}</Label>
                <Select
                  id="dest-location"
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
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

            <div className="space-y-1.5">
              <Label htmlFor="dest-address">{t("manage.destinations.addressLabel")}</Label>
              <Input
                id="dest-address"
                maxLength={255}
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                placeholder={t("manage.destinations.addressPlaceholder")}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t("manage.destinations.mapPickerLabel")}</Label>
              <LocationPickerMap
                key={editing ? `dest-${editing.id}` : "dest-new"}
                latitude={form.latitude}
                longitude={form.longitude}
                address={form.address}
                selectedAreaName={selectedFormAreaName}
                initialName={editing ? form.name_en || "" : ""}
                initialSource={editing ? "saved" : "initial"}
                onChange={handleMapLocationChange}
                onAreaValidationChange={handleAreaValidationChange}
                error={mapError || fieldErrors.latitude || fieldErrors.longitude}
                required={false}
                mapClassName="h-[240px] sm:h-[290px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="dest-duration">{t("manage.destinations.durationMinutes")}</Label>
                <Input
                  id="dest-duration"
                  type="number"
                  min="15"
                  max="720"
                  value={form.estimated_duration_minutes}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, estimated_duration_minutes: e.target.value }))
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
                <Label htmlFor="dest-fare">{t("manage.destinations.suggestedFareRiel")}</Label>
                <Input
                  id="dest-fare"
                  type="number"
                  min="1"
                  value={form.suggested_fare_riel}
                  onChange={(e) => setForm((p) => ({ ...p, suggested_fare_riel: e.target.value }))}
                  placeholder="40000"
                />
                {fieldErrors.suggested_fare_riel && (
                  <p className="text-xs text-destructive">{fieldErrors.suggested_fare_riel}</p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="dest-desc-en">{t("manage.destinations.descEn")}</Label>
              <Textarea
                id="dest-desc-en"
                rows={2}
                value={form.description_en}
                onChange={(e) => setForm((p) => ({ ...p, description_en: e.target.value }))}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="dest-desc-km">{t("manage.destinations.descKm")}</Label>
              <Textarea
                id="dest-desc-km"
                rows={2}
                value={form.description_km}
                onChange={(e) => setForm((p) => ({ ...p, description_km: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="dest-photo">{t("manage.destinations.photoLabel")}</Label>
              {editing?.photo_url && !photo && (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2.5">
                  <img
                    src={editing.photo_url}
                    alt={editing.name_en}
                    className={`h-12 w-16 rounded object-cover border border-border ${
                      clearPhoto ? "opacity-35 grayscale" : ""
                    }`}
                  />
                  <div className="flex-1 space-y-1">
                    <div className="text-xs font-medium text-foreground">
                      {t("manage.destinations.currentPhoto")}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearPhoto}
                        onChange={(e) => setClearPhoto(e.target.checked)}
                      />
                      <span>{t("manage.destinations.removePhoto")}</span>
                    </label>
                  </div>
                </div>
              )}
              <Input
                id="dest-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setPhoto(file);
                  if (file) setClearPhoto(false);
                }}
              />
              {fieldErrors.photo && (
                <p className="text-xs text-destructive">{fieldErrors.photo}</p>
              )}
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              />
              <span>{t("manage.destinations.activeLabel")}</span>
            </label>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                onClick={() => setDialogOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="brand" size="sm" disabled={saving}>
                {saving ? t("common.saving") : t("common.saveChanges")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Safe Delete Confirmation modal */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          {deleteTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {t("manage.destinations.deleteConfirmTitle", { name: deleteTarget.name_en })}
                </DialogTitle>
                <DialogDescription>{t("manage.destinations.deleteConfirmDesc")}</DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                {(deleteTarget.booking_count ?? 0) > 0 ? (
                  <Alert variant="warning">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span className="text-xs">
                      {t("manage.destinations.deleteBookingsBlocked", {
                        count: deleteTarget.booking_count,
                      })}
                    </span>
                  </Alert>
                ) : (deleteTarget.driver_count ?? 0) > 0 ? (
                  <Alert variant="warning">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span className="text-xs">
                      {t("manage.destinations.deleteDriversWarning", {
                        count: deleteTarget.driver_count,
                      })}
                    </span>
                  </Alert>
                ) : null}
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  {t("common.cancel")}
                </Button>
                {(deleteTarget.booking_count ?? 0) > 0 ? (
                  deleteTarget.is_active && (
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      disabled={togglingId === deleteTarget.id}
                      onClick={() => handleToggleActive(deleteTarget)}
                    >
                      {t("manage.destinations.deactivateInsteadBtn")}
                    </Button>
                  )
                ) : (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={deleting}
                    onClick={handleConfirmDelete}
                  >
                    {deleting ? t("common.saving") : t("manage.destinations.confirmDeleteBtn")}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
        </>
      )}
    </div>
  );
}
