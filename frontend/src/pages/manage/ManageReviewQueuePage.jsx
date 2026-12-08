import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ExternalLink, MapPin, Pencil, Save, X, XCircle } from "lucide-react";
import { getCategories, getUnits } from "../../api/catalog";
import { extractApiError } from "../../api/client";
import {
  approveSubmission,
  editSubmission,
  getReviewQueue,
  listCatalogResource,
  rejectSubmission,
} from "../../api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "../../components/Feedback";
import { LocationPreviewMap } from "../../components/LocationPickerMap";
import { StatusBadge } from "../../components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select, Separator } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { formatDate, formatRiel, formatUsdApprox } from "../../utils/format";

export function ManageReviewQueuePage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const buildPinMapUrl = (lat, lng) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  const status = searchParams.get("status") || "pending";
  const filter = searchParams.get("filter") || "all";
  const page = Number(searchParams.get("page") || "1") || 1;

  const [queue, setQueue] = useState({ count: 0, results: [], next: null, previous: null });
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const [confirmFlaggedMap, setConfirmFlaggedMap] = useState({});
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [editingRow, setEditingRow] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [lightboxUrl, setLightboxUrl] = useState("");

  const loadAllActiveItems = async () => {
    const all = [];
    let p = 1;
    while (p <= 15) {
      const res = await listCatalogResource("items", { active: "true", page: p });
      if (Array.isArray(res)) return res;
      all.push(...(res.results || []));
      if (!res.next) break;
      p += 1;
    }
    return all;
  };

  useEffect(() => {
    Promise.all([loadAllActiveItems(), getCategories(), getUnits()])
      .then(([itemRows, cats, unitRows]) => {
        setItems(itemRows);
        setCategories(cats);
        setUnits(unitRows);
      })
      .catch(() => {});
  }, []);

  const loadQueue = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { status, page };
      if (status === "pending" && filter !== "all") params.filter = filter;
      setQueue(await getReviewQueue(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.loadQueue")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, filter, page]);

  const setParams = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v || (k === "filter" && v === "all")) next.delete(k);
      else next.set(k, String(v));
    }
    if (!("page" in updates)) next.delete("page");
    setSearchParams(next);
  };

  const handleApprove = async (row) => {
    setActionMsg("");
    setActionError("");
    setBusyId(row.id);
    try {
      await approveSubmission(row.id, Boolean(confirmFlaggedMap[row.id]));
      setActionMsg(t("manage.review.approvedMsg", { id: row.id, name: row.item_name }));
      await loadQueue();
    } catch (err) {
      setActionError(extractApiError(err, t("errors.approveSubmission")).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e, row) => {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    setActionMsg("");
    setActionError("");
    setBusyId(row.id);
    try {
      await rejectSubmission(row.id, rejectReason.trim());
      setActionMsg(t("manage.review.rejectedMsg", { id: row.id }));
      setRejectingId(null);
      setRejectReason("");
      await loadQueue();
    } catch (err) {
      setActionError(extractApiError(err, t("errors.rejectSubmission")).message);
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (row) => {
    setEditingRow(row);
    setEditForm({
      category: row.category || "",
      item: row.item || "",
      price_riel: row.price_riel,
      price_date: row.price_date,
      new_item_name_en: row.item ? "" : row.suggested_name || "",
      new_item_name_km: "",
      new_item_unit: units[0]?.id || "",
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    setActionMsg("");
    setActionError("");
    setBusyId(editingRow.id);
    try {
      const payload = {
        price_riel: Number(editForm.price_riel),
        price_date: editForm.price_date,
      };
      if (editForm.category) payload.category = Number(editForm.category);
      if (editForm.item) {
        payload.item = Number(editForm.item);
      } else if (editForm.new_item_name_en?.trim()) {
        payload.new_item_name_en = editForm.new_item_name_en.trim();
        payload.new_item_name_km = (editForm.new_item_name_km || "").trim();
        if (editForm.new_item_unit) payload.new_item_unit = Number(editForm.new_item_unit);
      }

      await editSubmission(editingRow.id, payload);
      setActionMsg(t("manage.review.updatedMsg", { id: editingRow.id }));
      setEditingRow(null);
      setItems(await loadAllActiveItems());
      await loadQueue();
    } catch (err) {
      setActionError(extractApiError(err, t("errors.saveEdits")).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("manage.review.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("manage.review.subtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border bg-muted p-1 gap-1">
          {["pending", "approved", "rejected"].map((st) => (
            <button
              key={st}
              type="button"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                status === st
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setParams({ status: st, filter: "all" })}
            >
              {t(`common.${st}`)}
            </button>
          ))}
        </div>

        {status === "pending" && (
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/50 p-1 gap-1">
            {["all", "flagged", "item", "place"].map((key) => (
              <button
                key={key}
                type="button"
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  filter === key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setParams({ filter: key })}
              >
                {t(`manage.review.filters.${key}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      {actionMsg && <Alert variant="success">{actionMsg}</Alert>}
      {actionError && <ErrorAlert message={actionError} />}

      {loading && <LoadingState message={t("manage.review.loading")} />}
      {error && <ErrorAlert message={error} onRetry={loadQueue} />}

      {!loading && !error && queue.results.length === 0 && (
        <EmptyState
          title={t("manage.review.emptyTitle")}
          description={t("manage.review.emptyDesc")}
        />
      )}

      {!loading && !error && queue.results.length > 0 && (
        <div className="space-y-4">
          {queue.results.map((row) => {
            const isFlagged = row.is_outlier || row.is_duplicate;
            return (
              <Card key={row.id}>
                <CardContent className="pt-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">#{row.id}</Badge>
                        <StatusBadge value={row.status} />
                        {!row.item && (
                          <Badge variant="warning">{t("manage.review.newItemSuggestion")}</Badge>
                        )}
                        {!row.location_approved && (
                          <Badge variant="info">{t("manage.review.newPlace")}</Badge>
                        )}
                        {isFlagged && (
                          <Badge variant="destructive">
                            <AlertTriangle size={13} strokeWidth={2} /> {t("manage.review.flagged")}
                          </Badge>
                        )}
                      </div>

                      <h2 className="text-lg font-semibold text-foreground">
                        {row.item_name}{" "}
                        <span className="font-bold text-amber-700">
                          · {formatRiel(row.price_riel)}
                        </span>{" "}
                        <span className="text-sm font-normal text-muted-foreground">
                          ({formatUsdApprox(row.price_riel)})
                        </span>
                      </h2>

                      <p className="text-xs text-muted-foreground">
                        {row.location_name} · {formatDate(row.price_date)} · {t("common.by")}{" "}
                        <strong className="font-semibold text-foreground">{row.submitted_by}</strong>
                        {row.category_name && ` · ${row.category_name}`}
                      </p>

                      {row.location_latitude != null && row.location_longitude != null && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={13} strokeWidth={2} className="shrink-0 text-amber-600" aria-hidden="true" />
                            <span className="font-mono tabular-nums">
                              {row.location_latitude}, {row.location_longitude}
                            </span>
                          </span>
                          {row.location_address && (
                            <span className="truncate max-w-md" title={row.location_address}>
                              · {row.location_address}
                            </span>
                          )}
                          {row.status !== "pending" && (
                            <a
                              href={buildPinMapUrl(row.location_latitude, row.location_longitude)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-amber-700"
                            >
                              <ExternalLink size={12} strokeWidth={2} />
                              {t("manage.review.viewOnMap")}
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {row.photos?.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {row.photos.map((url) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setLightboxUrl(url)}
                            className="overflow-hidden rounded-md border border-border transition hover:opacity-90 cursor-pointer"
                          >
                            <img src={url} alt={t("manage.review.proofTitle")} className="h-14 w-14 object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {row.flag_note && (
                    <Alert variant="destructive">
                      <AlertTriangle size={18} strokeWidth={2} className="shrink-0 mt-0.5" />
                      <div>{row.flag_note}</div>
                    </Alert>
                  )}

                  {row.review_reason && (
                    <p className="text-xs text-muted-foreground">
                      <strong className="font-semibold text-foreground">
                        {t("manage.review.reviewNote")}
                      </strong>{" "}
                      {row.review_reason}
                    </p>
                  )}

                  {row.status === "pending" && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        {isFlagged && (
                          <label className="flex items-center gap-2 text-sm font-medium text-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-input accent-zinc-900"
                              checked={Boolean(confirmFlaggedMap[row.id])}
                              onChange={(e) =>
                                setConfirmFlaggedMap((prev) => ({
                                  ...prev,
                                  [row.id]: e.target.checked,
                                }))
                              }
                            />
                            {t("manage.review.confirmFlaggedLabel")}
                          </label>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="brand"
                            size="sm"
                            disabled={busyId === row.id || !row.item}
                            title={
                              !row.item
                                ? t("manage.review.approveDisabledHint")
                                : t("manage.review.approveHint")
                            }
                            onClick={() => handleApprove(row)}
                          >
                            <Check size={16} strokeWidth={2} /> {t("manage.review.approve")}
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId === row.id}
                            onClick={() => startEdit(row)}
                          >
                            <Pencil size={16} strokeWidth={2} /> {t("manage.review.editLinkItem")}
                          </Button>

                          {row.location_latitude != null && row.location_longitude != null && (
                            <Button asChild variant="outline" size="sm">
                              <a
                                href={buildPinMapUrl(row.location_latitude, row.location_longitude)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <MapPin size={15} strokeWidth={2} />
                                {t("manage.review.viewOnMap")}
                              </a>
                            </Button>
                          )}

                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={busyId === row.id}
                            onClick={() => {
                              setRejectingId(rejectingId === row.id ? null : row.id);
                              setRejectReason("");
                            }}
                          >
                            <XCircle size={16} strokeWidth={2} /> {t("manage.review.reject")}
                          </Button>
                        </div>

                        {rejectingId === row.id && (
                          <form
                            onSubmit={(e) => handleReject(e, row)}
                            className="flex flex-wrap gap-2 pt-1"
                          >
                            <Input
                              type="text"
                              className="flex-1 min-w-[220px]"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder={t("manage.review.rejectPlaceholder")}
                              required
                            />
                            <Button
                              type="submit"
                              variant="destructive"
                              size="sm"
                              disabled={busyId === row.id}
                            >
                              {t("manage.review.confirmReject")}
                            </Button>
                          </form>
                        )}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {(queue.previous || queue.next) && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!queue.previous}
            onClick={() => setParams({ page: page - 1 })}
          >
            <ChevronLeft size={16} strokeWidth={2} /> {t("common.previous")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("common.page")} {page} · {queue.count} {t("common.total")}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!queue.next}
            onClick={() => setParams({ page: page + 1 })}
          >
            {t("common.next")} <ChevronRight size={16} strokeWidth={2} />
          </Button>
        </div>
      )}

      <Dialog open={Boolean(editingRow)} onOpenChange={(open) => !open && setEditingRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("manage.review.editModalTitle", { id: editingRow?.id })}
            </DialogTitle>
          </DialogHeader>

          {editingRow && (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{t("common.category")}</Label>
                  <Select
                    value={editForm.category}
                    onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  >
                    <option value="">{t("manage.review.chooseCategory")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name_en}</option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>{t("manage.review.linkExistingItem")}</Label>
                  <Select
                    value={editForm.item}
                    onChange={(e) => setEditForm((p) => ({ ...p, item: e.target.value }))}
                  >
                    <option value="">{t("manage.review.createNewItemBelow")}</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name_en} ({it.unit_name})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {!editForm.item && (
                <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-3">
                  <div className="text-sm font-semibold text-foreground">
                    {t("manage.review.orCreateNewItem")}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>{t("manage.review.newItemNameEn")}</Label>
                      <Input
                        value={editForm.new_item_name_en}
                        onChange={(e) =>
                          setEditForm((p) => ({ ...p, new_item_name_en: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("manage.review.newItemNameKm")}</Label>
                      <Input
                        value={editForm.new_item_name_km}
                        onChange={(e) =>
                          setEditForm((p) => ({ ...p, new_item_name_km: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("common.unit")}</Label>
                    <Select
                      value={editForm.new_item_unit}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, new_item_unit: e.target.value }))
                      }
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>{u.name_en}</option>
                      ))}
                    </Select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{t("manage.review.priceRiel")}</Label>
                  <Input
                    type="number"
                    min="1"
                    value={editForm.price_riel}
                    onChange={(e) => setEditForm((p) => ({ ...p, price_riel: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("manage.review.priceDate")}</Label>
                  <Input
                    type="date"
                    value={editForm.price_date}
                    onChange={(e) => setEditForm((p) => ({ ...p, price_date: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                      <MapPin size={15} strokeWidth={2} className="shrink-0 text-amber-600" aria-hidden="true" />
                      <span>{t("manage.review.locationSectionTitle")}:</span>
                      <span className="truncate">{editingRow.location_name}</span>
                      {editingRow.location_area_name && (
                        <span className="text-xs font-normal text-muted-foreground">
                          ({editingRow.location_area_name})
                        </span>
                      )}
                      {!editingRow.location_approved && (
                        <Badge variant="info">{t("manage.review.newPlace")}</Badge>
                      )}
                    </div>
                    {editingRow.location_address && (
                      <p className="text-xs text-muted-foreground break-words">
                        {editingRow.location_address}
                      </p>
                    )}
                    {editingRow.location_latitude != null && editingRow.location_longitude != null ? (
                      <p className="font-mono text-xs tabular-nums text-muted-foreground">
                        {editingRow.location_latitude}, {editingRow.location_longitude}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {t("manage.review.noCoordinatesRecorded")}
                      </p>
                    )}
                  </div>

                  {editingRow.location_latitude != null && editingRow.location_longitude != null && (
                    <div className="flex flex-wrap gap-2">
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={buildPinMapUrl(
                            editingRow.location_latitude,
                            editingRow.location_longitude
                          )}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MapPin size={14} strokeWidth={2} />
                          {t("manage.review.viewOnMap")}
                        </a>
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${editingRow.location_latitude}&mlon=${editingRow.location_longitude}#map=17/${editingRow.location_latitude}/${editingRow.location_longitude}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink size={14} strokeWidth={2} />
                          {t("manage.review.viewOnOsm")}
                        </a>
                      </Button>
                    </div>
                  )}
                </div>

                {editingRow.location_latitude != null && editingRow.location_longitude != null && (
                  <LocationPreviewMap
                    latitude={editingRow.location_latitude}
                    longitude={editingRow.location_longitude}
                  />
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingRow(null)}>
                  <X size={16} strokeWidth={2} /> {t("common.cancel")}
                </Button>
                <Button type="submit" variant="brand" size="sm" disabled={busyId === editingRow.id}>
                  <Save size={16} strokeWidth={2} /> {t("common.saveChanges")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(open) => !open && setLightboxUrl("")}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("manage.review.proofTitle")}</DialogTitle>
          </DialogHeader>
          {lightboxUrl && (
            <div className="flex justify-center">
              <img
                src={lightboxUrl}
                alt={t("manage.review.proofTitle")}
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
