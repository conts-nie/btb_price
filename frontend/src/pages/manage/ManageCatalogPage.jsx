import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Navigation,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { extractApiError } from "../../api/client";
import {
  createCatalogResource,
  deleteCatalogResource,
  listCatalogResource,
  updateCatalogResource,
} from "../../api/manage";
import { ErrorAlert, LoadingState } from "../../components/Feedback";
import { LocationPickerMap } from "../../components/LocationPickerMap";
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsViewUrl,
  formatCoordForBackend,
} from "../../utils/locationSearch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const RESOURCE_KEYS = ["items", "categories", "locations", "areas", "units"];

function buildCatalogLocationViewUrl(row) {
  return buildGoogleMapsViewUrl({
    name: row.name,
    areaName: row.area_name,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
  });
}

export function ManageCatalogPage({ tileEnv } = {}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState("items");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageMeta, setPageMeta] = useState({ count: 0, next: null, previous: null });
  const [rows, setRows] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [mapAreaCheck, setMapAreaCheck] = useState({ outsideArea: false, confirmed: false });
  const [mapError, setMapError] = useState("");
  const coordsModifiedRef = useRef(false);

  const tabLabel = t(`manage.catalog.tabs.${tab}`);
  const singularLabel = t(`manage.catalog.singular.${tab}`);
  const selectedLocationAreaName =
    areas.find((a) => String(a.id) === String(form.area))?.name ||
    editing?.area_name ||
    "";

  const loadLookups = async () => {
    try {
      const [c, u, a] = await Promise.all([
        listCatalogResource("categories"),
        listCatalogResource("units"),
        listCatalogResource("areas"),
      ]);
      setCategories(c.results || c);
      setUnits(u.results || u);
      setAreas(a.results || a);
    } catch {
      // ignore
    }
  };

  const loadRows = async (targetPage = page) => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (tab === "items" || tab === "locations") {
        params.page = targetPage;
        if (search.trim()) params.q = search.trim();
      }
      const res = await listCatalogResource(tab, params);
      if (Array.isArray(res)) {
        setRows(res);
        setPageMeta({ count: res.length, next: null, previous: null });
      } else {
        setRows(res.results || []);
        setPageMeta({ count: res.count || 0, next: res.next, previous: res.previous });
      }
    } catch (err) {
      setError(extractApiError(err, t("errors.loadResource", { resource: tabLabel })).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLookups();
  }, []);

  useEffect(() => {
    loadRows(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page]);

  const openCreate = () => {
    setEditing(null);
    setFeedback("");
    setError("");
    setMapError("");
    setMapAreaCheck({ outsideArea: false, confirmed: false });
    coordsModifiedRef.current = false;
    if (tab === "items") {
      setForm({
        name_en: "",
        name_km: "",
        category: categories[0]?.id || "",
        unit: units[0]?.id || "",
        is_active: true,
      });
    } else if (tab === "categories" || tab === "units") {
      setForm({ name_en: "", name_km: "" });
    } else if (tab === "areas") {
      setForm({ name: "", type: "market_area" });
    } else {
      setForm({
        name: "",
        address: "",
        area: areas[0]?.id || "",
        latitude: "",
        longitude: "",
        is_approved: true,
      });
    }
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setFeedback("");
    setError("");
    setMapError("");
    setMapAreaCheck({ outsideArea: false, confirmed: false });
    coordsModifiedRef.current = false;
    setForm({
      ...row,
      latitude: row.latitude != null ? String(row.latitude) : "",
      longitude: row.longitude != null ? String(row.longitude) : "",
    });
    setModalOpen(true);
  };

  const handleMapLocationChange = useCallback(({ latitude, longitude, address }) => {
    setForm((prev) => {
      if (prev.latitude !== latitude || prev.longitude !== longitude) {
        coordsModifiedRef.current = true;
      }
      return {
        ...prev,
        latitude,
        longitude,
        address: typeof address === "string" ? address.slice(0, 255) : prev.address || "",
      };
    });
    setMapError("");
  }, []);

  const handleAreaValidationChange = useCallback((check) => {
    setMapAreaCheck(check);
    if (!check.outsideArea || check.confirmed) {
      setMapError("");
    }
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setMapError("");
    setFeedback("");

    if (
      tab === "locations" &&
      String(form.latitude ?? "").trim() !== "" &&
      String(form.longitude ?? "").trim() !== "" &&
      mapAreaCheck.outsideArea &&
      !mapAreaCheck.confirmed
    ) {
      const msg = t("submit.mapOutsideConfirmRequired", {
        area: selectedLocationAreaName || "Battambang",
      });
      setMapError(msg);
      setError(msg);
      return;
    }

    setSaving(true);
    try {
      const payload = { ...form };
      if (tab === "locations") {
        const rawLat = String(payload.latitude ?? "").trim();
        const rawLng = String(payload.longitude ?? "").trim();
        payload.latitude =
          rawLat === ""
            ? null
            : coordsModifiedRef.current
              ? formatCoordForBackend(rawLat)
              : rawLat;
        payload.longitude =
          rawLng === ""
            ? null
            : coordsModifiedRef.current
              ? formatCoordForBackend(rawLng)
              : rawLng;
        payload.address = (payload.address || "").trim().slice(0, 255);
      }
      if (editing) {
        await updateCatalogResource(tab, editing.id, payload);
        setFeedback(t("manage.catalog.updatedMsg"));
      } else {
        await createCatalogResource(tab, payload);
        setFeedback(t("manage.catalog.createdMsg"));
      }
      setModalOpen(false);
      await loadLookups();
      await loadRows();
    } catch (err) {
      setError(extractApiError(err, t("errors.saveRecord")).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(t("manage.catalog.confirmDelete", { name: row.name_en || row.name }))) {
      return;
    }
    setError("");
    setFeedback("");
    try {
      await deleteCatalogResource(tab, row.id);
      setFeedback(t("manage.catalog.deletedMsg"));
      await loadLookups();
      await loadRows();
    } catch (err) {
      setError(extractApiError(err, t("errors.deleteRecord")).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("manage.catalog.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("manage.catalog.subtitle")}</p>
        </div>
        <Button type="button" variant="brand" size="sm" onClick={openCreate}>
          <Plus size={16} strokeWidth={2} /> {t("manage.catalog.addResource", { resource: singularLabel })}
        </Button>
      </div>

      <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1">
        {RESOURCE_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              tab === key
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setTab(key);
              setSearch("");
              setPage(1);
              setFeedback("");
              setError("");
            }}
          >
            {t(`manage.catalog.tabs.${key}`)}
          </button>
        ))}
      </div>

      {(tab === "items" || tab === "locations") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            loadRows(1);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            type="search"
            className="max-w-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("manage.catalog.searchPlaceholder", { resource: tabLabel })}
          />
          <Button type="submit" variant="outline" size="sm">
            <Search size={16} strokeWidth={2} /> {t("common.search")}
          </Button>
        </form>
      )}

      {feedback && <Alert variant="success">{feedback}</Alert>}
      {error && <ErrorAlert message={error} />}

      {loading ? (
        <LoadingState message={t("manage.catalog.loading", { resource: tabLabel })} />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.name")}</TableHead>
                {(tab === "items" || tab === "categories" || tab === "units") && (
                  <TableHead>{t("common.khmer")}</TableHead>
                )}
                {tab === "items" && (
                  <>
                    <TableHead>{t("common.category")}</TableHead>
                    <TableHead>{t("common.unit")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </>
                )}
                {tab === "areas" && <TableHead>{t("manage.catalog.type")}</TableHead>}
                {tab === "locations" && (
                  <>
                    <TableHead>{t("common.area")}</TableHead>
                    <TableHead>{t("common.approved")}</TableHead>
                  </>
                )}
                <TableHead className={tab === "locations" ? "w-[180px]" : "w-[120px]"}>
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-semibold text-foreground">
                    {row.name_en || row.name}
                  </TableCell>
                  {(tab === "items" || tab === "categories" || tab === "units") && (
                    <TableCell className="text-muted-foreground">{row.name_km || "—"}</TableCell>
                  )}
                  {tab === "items" && (
                    <>
                      <TableCell>{row.category_name}</TableCell>
                      <TableCell>{row.unit_name}</TableCell>
                      <TableCell>
                        <Badge variant={row.is_active ? "success" : "secondary"}>
                          {row.is_active ? t("common.active") : t("common.inactive")}
                        </Badge>
                      </TableCell>
                    </>
                  )}
                  {tab === "areas" && (
                    <TableCell>
                      {t(`manage.catalog.areaTypes.${row.type}`, { defaultValue: row.type })}
                    </TableCell>
                  )}
                  {tab === "locations" && (
                    <>
                      <TableCell>{row.area_name}</TableCell>
                      <TableCell>
                        <Badge variant={row.is_approved ? "success" : "warning"}>
                          {row.is_approved ? t("common.approved") : t("common.pending")}
                        </Badge>
                      </TableCell>
                    </>
                  )}
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      {tab === "locations" && row.latitude != null && row.longitude != null && (
                        <>
                          <Button
                            asChild
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            title={t("manage.review.viewOnMap")}
                          >
                            <a
                              href={buildCatalogLocationViewUrl(row)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={t("manage.review.viewOnMap")}
                            >
                              <ExternalLink size={15} strokeWidth={2} />
                            </a>
                          </Button>
                          <Button
                            asChild
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            title={t("itemDetail.directions")}
                          >
                            <a
                              href={buildGoogleMapsDirectionsUrl(row.latitude, row.longitude)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={t("itemDetail.directions")}
                            >
                              <Navigation size={15} strokeWidth={2} />
                            </a>
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEdit(row)}
                        title={t("common.edit")}
                        aria-label={t("common.edit")}
                      >
                        <Pencil size={15} strokeWidth={2} />
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleDelete(row)}
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                      >
                        <Trash2 size={15} strokeWidth={2} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {(pageMeta.previous || pageMeta.next) && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!pageMeta.previous}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={16} strokeWidth={2} /> {t("common.previous")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("common.page")} {page} · {pageMeta.count} {t("common.total")}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!pageMeta.next}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("common.next")} <ChevronRight size={16} strokeWidth={2} />
          </Button>
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className={tab === "locations" ? "max-w-2xl" : ""}>
          <DialogHeader>
            <DialogTitle>
              {editing
                ? t("manage.catalog.editResource", { resource: singularLabel })
                : t("manage.catalog.addResource", { resource: singularLabel })}
            </DialogTitle>
          </DialogHeader>

          {error && <ErrorAlert message={error} />}

          <form onSubmit={handleSave} className="space-y-4">
            {(tab === "items" || tab === "categories" || tab === "units") && (
              <>
                <div className="space-y-1.5">
                  <Label>{t("manage.catalog.nameEn")} *</Label>
                  <Input
                    value={form.name_en || ""}
                    onChange={(e) => setForm((p) => ({ ...p, name_en: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("manage.catalog.nameKm")}</Label>
                  <Input
                    value={form.name_km || ""}
                    onChange={(e) => setForm((p) => ({ ...p, name_km: e.target.value }))}
                  />
                </div>
              </>
            )}

            {tab === "items" && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>{t("common.category")} *</Label>
                    <Select
                      value={form.category || ""}
                      onChange={(e) => setForm((p) => ({ ...p, category: Number(e.target.value) }))}
                      required
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name_en}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("common.unit")} *</Label>
                    <Select
                      value={form.unit || ""}
                      onChange={(e) => setForm((p) => ({ ...p, unit: Number(e.target.value) }))}
                      required
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>{u.name_en}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-input accent-zinc-900"
                    checked={Boolean(form.is_active)}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                  />
                  {t("manage.catalog.isActiveLabel")}
                </label>
              </>
            )}

            {tab === "areas" && (
              <>
                <div className="space-y-1.5">
                  <Label>{t("manage.catalog.areaName")} *</Label>
                  <Input
                    value={form.name || ""}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("manage.catalog.type")}</Label>
                  <Select
                    value={form.type || "market_area"}
                    onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                  >
                    <option value="city">{t("manage.catalog.areaTypes.city")}</option>
                    <option value="district">{t("manage.catalog.areaTypes.district")}</option>
                    <option value="market_area">{t("manage.catalog.areaTypes.market_area")}</option>
                  </Select>
                </div>
              </>
            )}

            {tab === "locations" && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="catalog-loc-name">{t("manage.catalog.placeName")} *</Label>
                    <Input
                      id="catalog-loc-name"
                      value={form.name || ""}
                      onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="catalog-loc-area">{t("common.area")} *</Label>
                    <Select
                      id="catalog-loc-area"
                      value={form.area || ""}
                      onChange={(e) => setForm((p) => ({ ...p, area: Number(e.target.value) }))}
                      required
                    >
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="catalog-loc-address">{t("manage.catalog.address")}</Label>
                  <Input
                    id="catalog-loc-address"
                    value={form.address || ""}
                    maxLength={255}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  />
                </div>
                <LocationPickerMap
                  key={editing ? `loc-${editing.id}` : "loc-new"}
                  latitude={form.latitude ?? ""}
                  longitude={form.longitude ?? ""}
                  address={form.address || ""}
                  selectedAreaName={selectedLocationAreaName}
                  initialName={editing ? form.name || "" : ""}
                  initialSource={editing ? "saved" : "initial"}
                  onChange={handleMapLocationChange}
                  onAreaValidationChange={handleAreaValidationChange}
                  error={mapError}
                  required={false}
                  mapClassName="h-[250px] sm:h-[300px]"
                  tileEnv={tileEnv}
                />
                <label className="flex items-center gap-2 text-sm font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-input accent-zinc-900"
                    checked={Boolean(form.is_approved)}
                    onChange={(e) => setForm((p) => ({ ...p, is_approved: e.target.checked }))}
                  />
                  {t("manage.catalog.isApprovedLabel")}
                </label>
              </>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                <X size={16} strokeWidth={2} /> {t("common.cancel")}
              </Button>
              <Button type="submit" variant="brand" size="sm" disabled={saving}>
                <Save size={16} strokeWidth={2} /> {saving ? t("common.saving") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
