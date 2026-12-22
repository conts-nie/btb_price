import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Image as ImageIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { getAreas, getLocations } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import {
  createManageDestination,
  deleteManageDestination,
  getManageDestinations,
  updateManageDestination,
} from "@/api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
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

const EMPTY_FORM = {
  name_en: "",
  name_km: "",
  area: "",
  location: "",
  estimated_duration_minutes: "120",
  suggested_fare_riel: "",
  description_en: "",
  description_km: "",
  is_active: true,
};

export function ManageDestinationsPage() {
  const { t } = useTranslation();

  const [rows, setRows] = useState([]);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [destRows, areaRows, locRows] = await Promise.all([
        getManageDestinations(),
        getAreas(),
        getLocations(),
      ]);
      setRows(Array.isArray(destRows) ? destRows : destRows?.results || []);
      setAreas(areaRows || []);
      setLocations(locRows || []);
    } catch (err) {
      setError(extractApiError(err, t("manage.destinations.loadError")).message);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, area: areas[0] ? String(areas[0].id) : "" });
    setPhoto(null);
    setFormError("");
    setFieldErrors({});
    setDialogOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      name_en: row.name_en || "",
      name_km: row.name_km || "",
      area: row.area ? String(row.area) : "",
      location: row.location ? String(row.location) : "",
      estimated_duration_minutes: String(row.estimated_duration_minutes || 120),
      suggested_fare_riel: row.suggested_fare_riel ? String(row.suggested_fare_riel) : "",
      description_en: row.description_en || "",
      description_km: row.description_km || "",
      is_active: row.is_active !== false,
    });
    setPhoto(null);
    setFormError("");
    setFieldErrors({});
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError("");
    setFieldErrors({});

    const fd = new FormData();
    fd.append("name_en", form.name_en.trim());
    fd.append("name_km", form.name_km.trim());
    fd.append("area", form.area);
    if (form.location) fd.append("location", form.location);
    fd.append("estimated_duration_minutes", form.estimated_duration_minutes || "120");
    if (form.suggested_fare_riel.trim()) {
      fd.append("suggested_fare_riel", form.suggested_fare_riel.trim());
    }
    fd.append("description_en", form.description_en.trim());
    fd.append("description_km", form.description_km.trim());
    fd.append("is_active", form.is_active ? "true" : "false");
    if (photo) fd.append("photo", photo);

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
      await load();
    } catch (err) {
      const parsed = extractApiError(err, t("manage.destinations.saveError"));
      setFormError(parsed.message);
      setFieldErrors(parsed.fields || {});
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    setError("");
    setMsg("");
    try {
      await deleteManageDestination(row.id);
      setMsg(t("manage.destinations.deletedMsg", { name: row.name_en }));
      await load();
    } catch (err) {
      setError(extractApiError(err, t("manage.destinations.deleteError")).message);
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
        <Button type="button" variant="brand" size="sm" onClick={openCreate}>
          <Plus size={16} strokeWidth={2} />
          {t("manage.destinations.addBtn")}
        </Button>
      </div>

      {msg && (
        <Alert variant="success">
          <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{msg}</span>
        </Alert>
      )}
      {error && <ErrorAlert message={error} onRetry={load} />}

      {loading ? (
        <LoadingState message={t("common.loading")} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={t("manage.destinations.emptyTitle")}
          description={t("manage.destinations.emptyDesc")}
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
                <TableHead>{t("common.status")}</TableHead>
                <TableHead className="text-right">{t("manage.freshness.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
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
                      <div>
                        <div className="font-semibold text-foreground">{row.name_en}</div>
                        {row.name_km && (
                          <div className="text-xs text-muted-foreground">{row.name_km}</div>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{areaNameById[String(row.area)] || "—"}</TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {row.estimated_duration_minutes} min
                  </TableCell>
                  <TableCell className="text-sm font-medium tabular-nums">
                    {row.suggested_fare_riel ? formatRiel(row.suggested_fare_riel) : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.is_active ? "success" : "secondary"}>
                      {row.is_active ? t("common.active") : t("common.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(row)}>
                        <Pencil size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-red-50 hover:text-destructive"
                        onClick={() => handleDelete(row)}
                        aria-label={t("manage.destinations.deleteBtn")}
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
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
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="dest-area">{t("manage.destinations.colArea")}</Label>
                <Select
                  id="dest-area"
                  value={form.area}
                  onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
                  required
                >
                  <option value="">—</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                {fieldErrors.area && <p className="text-xs text-destructive">{fieldErrors.area}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor="dest-location">{t("manage.destinations.linkedLocation")}</Label>
                <Select
                  id="dest-location"
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                >
                  <option value="">{t("manage.destinations.noneOption")}</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </Select>
              </div>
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

            <div className="space-y-1">
              <Label htmlFor="dest-photo">{t("manage.destinations.photoLabel")}</Label>
              <Input
                id="dest-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPhoto(e.target.files?.[0] || null)}
              />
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
    </div>
  );
}
