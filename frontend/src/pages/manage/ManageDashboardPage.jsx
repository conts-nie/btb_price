import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { extractApiError } from "../../api/client";
import {
  getManageDashboard,
  getManagePriceHistory,
  listCatalogResource,
  reverifyPrice,
} from "../../api/manage";
import { ErrorAlert, LoadingState } from "../../components/Feedback";
import { FreshnessBadge } from "@/components/FreshnessBadge";
import { StatusBadge } from "../../components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/input";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDateTime, formatRiel } from "../../utils/format";

export function ManageDashboardPage() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Price freshness & history panel state
  const [freshnessTab, setFreshnessTab] = useState("recheck");
  const [reverifyingId, setReverifyingId] = useState(null);
  const [freshnessMsg, setFreshnessMsg] = useState("");
  const [freshnessError, setFreshnessError] = useState("");

  const [catalogItems, setCatalogItems] = useState([]);
  const [historyItemId, setHistoryItemId] = useState("");
  const [historyStatus, setHistoryStatus] = useState("");
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getManageDashboard());
    } catch (err) {
      setError(extractApiError(err, t("errors.loadDashboard")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (freshnessTab !== "history" || catalogItems.length > 0) return;
    let active = true;
    const loadItems = async () => {
      const collected = [];
      let page = 1;
      while (page <= 15) {
        const res = await listCatalogResource("items", { page });
        if (Array.isArray(res)) {
          collected.push(...res);
          break;
        }
        collected.push(...(res.results || []));
        if (!res.next) break;
        page += 1;
      }
      if (active) setCatalogItems(collected);
    };
    loadItems().catch(() => {});
    return () => {
      active = false;
    };
  }, [freshnessTab, catalogItems.length]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const params = {};
      if (historyItemId) params.item = historyItemId;
      if (historyStatus) params.price_status = historyStatus;
      const res = await getManagePriceHistory(params);
      setHistoryRows(Array.isArray(res) ? res : res?.results || []);
    } catch (err) {
      setHistoryError(extractApiError(err, t("errors.loadQueue")).message);
    } finally {
      setHistoryLoading(false);
    }
  }, [historyItemId, historyStatus, t]);

  useEffect(() => {
    if (freshnessTab === "history") {
      loadHistory();
    }
  }, [freshnessTab, loadHistory]);

  const handleReverify = async (row) => {
    setReverifyingId(row.id);
    setFreshnessMsg("");
    setFreshnessError("");
    try {
      await reverifyPrice(row.id);
      setFreshnessMsg(t("manage.freshness.reverifiedMsg", { item: row.item_name, place: row.location_name }));
      setData(await getManageDashboard());
    } catch (err) {
      setFreshnessError(extractApiError(err, t("errors.approveSubmission")).message);
    } finally {
      setReverifyingId(null);
    }
  };

  const openItemHistory = (itemId) => {
    setHistoryItemId(itemId ? String(itemId) : "");
    setHistoryStatus("");
    setFreshnessTab("history");
  };

  if (loading) return <LoadingState message={t("manage.dashboard.loading")} />;
  if (error) return <ErrorAlert message={error} onRetry={load} />;
  if (!data) return null;

  const maxChart = Math.max(...(data.chart || []).map((d) => d.count), 1);
  const freshnessCounts = data.freshness_counts || {};
  const needsRechecking = data.needs_rechecking || [];
  const possiblyOutdated = data.possibly_outdated || [];
  const recentConfirmations = data.recent_confirmations || [];

  const renderStaleTable = (rows, emptyKey) => {
    if (rows.length === 0) {
      return <p className="px-6 py-6 text-sm text-muted-foreground">{t(emptyKey)}</p>;
    }
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("submit.itemLabel")}</TableHead>
            <TableHead>{t("common.place")}</TableHead>
            <TableHead>{t("common.price")}</TableHead>
            <TableHead>{t("priceHistory.colVerifiedDate")}</TableHead>
            <TableHead>{t("manage.freshness.colConfirmations")}</TableHead>
            <TableHead>{t("manage.freshness.colFreshness")}</TableHead>
            <TableHead className="text-right">{t("manage.freshness.colActions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-semibold text-foreground">{row.item_name}</TableCell>
              <TableCell>{row.location_name}</TableCell>
              <TableCell className="font-medium tabular-nums">{formatRiel(row.price_riel)}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                <div>{formatDate(row.verified_at || row.price_date)}</div>
                {row.verified_by && <div>{row.verified_by}</div>}
              </TableCell>
              <TableCell className="tabular-nums text-xs">
                {row.confirmation_count || 0}
              </TableCell>
              <TableCell>
                <FreshnessBadge freshness={row.freshness} showDays />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={reverifyingId === row.id}
                    onClick={() => handleReverify(row)}
                  >
                    <ShieldCheck size={14} strokeWidth={2} />
                    {t("manage.freshness.markVerified")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openItemHistory(row.item)}
                  >
                    <History size={14} strokeWidth={2} />
                    {t("manage.freshness.historyBtn")}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("manage.dashboard.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("manage.dashboard.subtitle")}</p>
        </div>
        <Button asChild variant="brand" size="sm">
          <Link to="/manage/review">
            {t("manage.dashboard.openQueue", {
              count: data.pending_count > 9 ? "9+" : data.pending_count,
            })}
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="pt-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">
                {t("manage.dashboard.pendingReview")}
              </span>
              <Clock size={24} strokeWidth={2} className="text-amber-600" />
            </div>
            <div className="text-3xl font-bold tracking-tight text-foreground">{data.pending_count}</div>
            <div className="text-xs text-muted-foreground">
              {t("manage.dashboard.receivedToday", { count: data.submissions_today })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-amber-800">
                {t("manage.dashboard.flaggedPending")}
              </span>
              <AlertTriangle size={24} strokeWidth={2} className="text-amber-600" />
            </div>
            <div className="text-3xl font-bold tracking-tight text-foreground">{data.flagged_pending}</div>
            <div className="text-xs text-muted-foreground">
              {t("manage.dashboard.outliersOrDuplicates")}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-emerald-700">
                {t("manage.dashboard.approvedPrices")}
              </span>
              <CheckCircle2 size={24} strokeWidth={2} className="text-emerald-600" />
            </div>
            <div className="text-3xl font-bold tracking-tight text-foreground">{data.approved_total}</div>
            <div className="text-xs text-muted-foreground">
              {t("manage.dashboard.activeSubmittersToday", { count: data.submitters_today })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">
                {t("manage.dashboard.communityUsers")}
              </span>
              <Users size={24} strokeWidth={2} className="text-zinc-700" />
            </div>
            <div className="text-3xl font-bold tracking-tight text-foreground">{data.total_users}</div>
            <div className="text-xs text-muted-foreground">
              {t("manage.dashboard.usersMeta", {
                verified: data.verified_users,
                today: data.new_users_today,
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("manage.dashboard.queueBreakdown")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/manage/review">
                {t("manage.dashboard.allPending")}
                <Badge variant="secondary" className="ml-1">
                  {data.queue_counts?.all ?? 0}
                </Badge>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/manage/review?filter=flagged">
                {t("manage.dashboard.flagged")}
                <Badge variant="warning" className="ml-1">
                  {data.queue_counts?.flagged ?? 0}
                </Badge>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/manage/review?filter=item">
                {t("manage.dashboard.needsItem")}
                <Badge variant="secondary" className="ml-1">
                  {data.queue_counts?.item ?? 0}
                </Badge>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/manage/review?filter=place">
                {t("manage.dashboard.newPlaces")}
                <Badge variant="info" className="ml-1">
                  {data.queue_counts?.place ?? 0}
                </Badge>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/manage/destinations?tab=requests">
                {t("manage.dashboard.destinationRequests")}
                <Badge
                  variant={(data.pending_destination_requests ?? 0) > 0 ? "warning" : "secondary"}
                  className="ml-1"
                >
                  {data.pending_destination_requests ?? 0}
                </Badge>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 size={20} strokeWidth={2} className="text-amber-600" />
            {t("manage.dashboard.submissions14Days")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto pb-1">
            <div className="grid grid-cols-14 items-end gap-1.5 h-36 min-w-[460px]">
              {(data.chart || []).map((day) => {
                const pct = day.count ? Math.max(12, Math.round((day.count / maxChart) * 100)) : 5;
                return (
                  <div
                    key={day.date}
                    className="flex h-full flex-col items-center justify-end gap-1"
                    title={`${day.label}: ${day.count}`}
                  >
                    <span className="text-[11px] font-semibold text-foreground">{day.count || ""}</span>
                    <div
                      className={`w-full max-w-[32px] rounded-t-md border transition-all ${
                        day.count
                          ? "bg-brand border-brand-dark/30"
                          : "bg-muted border-border"
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span className="text-[10px] text-muted-foreground">{day.label.split(" ")[0]}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">{t("manage.dashboard.latestPending")}</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link to="/manage/review">
              {t("manage.dashboard.reviewAll")} <ArrowRight size={16} strokeWidth={2} />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {(data.latest_pending || []).length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              {t("manage.dashboard.queueClear")}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("submit.itemLabel")}</TableHead>
                  <TableHead>{t("common.place")}</TableHead>
                  <TableHead>{t("common.price")}</TableHead>
                  <TableHead>{t("manage.dashboard.submittedBy")}</TableHead>
                  <TableHead>{t("common.date")}</TableHead>
                  <TableHead>{t("manage.dashboard.flags")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.latest_pending.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-semibold text-foreground">{row.item_name}</TableCell>
                    <TableCell>{row.location_name}</TableCell>
                    <TableCell className="font-medium">{formatRiel(row.price_riel)}</TableCell>
                    <TableCell>{row.submitted_by}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(row.price_date)}</TableCell>
                    <TableCell>
                      {row.is_outlier || row.is_duplicate ? (
                        <Badge variant="warning">{t("manage.dashboard.flagged")}</Badge>
                      ) : (
                        <StatusBadge value={row.status} />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card data-testid="manage-freshness-section">
        <CardHeader className="space-y-3 pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History size={18} strokeWidth={2} className="text-amber-600" aria-hidden="true" />
                {t("manage.freshness.title")}
              </CardTitle>
              <CardDescription>{t("manage.freshness.subtitle")}</CardDescription>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
              <div className="text-[11px] font-medium text-emerald-800">
                {t("freshness.recently_verified")}
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {freshnessCounts.recently_verified ?? 0}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
              <div className="text-[11px] font-medium text-amber-800">
                {t("freshness.getting_old")}
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {freshnessCounts.getting_old ?? 0}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFreshnessTab("recheck")}
              className="rounded-lg border border-orange-200 bg-orange-50/60 px-3 py-2 text-left transition hover:bg-orange-100/70 cursor-pointer"
            >
              <div className="text-[11px] font-medium text-orange-800">
                {t("freshness.needs_rechecking")}
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {freshnessCounts.needs_rechecking ?? 0}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFreshnessTab("outdated")}
              className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-left transition hover:bg-red-100/70 cursor-pointer"
            >
              <div className="text-[11px] font-medium text-red-800">
                {t("freshness.possibly_outdated")}
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {freshnessCounts.possibly_outdated ?? 0}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFreshnessTab("confirmations")}
              className="col-span-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-left transition hover:bg-muted/70 sm:col-span-1 cursor-pointer"
            >
              <div className="text-[11px] font-medium text-muted-foreground">
                {t("manage.freshness.confirmations7d")}
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {data.confirmations_7d ?? 0}
              </div>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1" role="tablist" aria-label={t("manage.freshness.title")}>
            {[
              { key: "recheck", label: t("manage.freshness.tabRecheck"), count: freshnessCounts.needs_rechecking ?? 0, Icon: AlertTriangle },
              { key: "outdated", label: t("manage.freshness.tabOutdated"), count: freshnessCounts.possibly_outdated ?? 0, Icon: AlertCircle },
              { key: "confirmations", label: t("manage.freshness.tabConfirmations"), count: data.confirmations_total ?? 0, Icon: CheckCircle2 },
              { key: "history", label: t("manage.freshness.tabHistory"), count: null, Icon: History },
            ].map(({ key, label, count, Icon }) => (
              <Button
                key={key}
                type="button"
                role="tab"
                aria-selected={freshnessTab === key}
                variant={freshnessTab === key ? "default" : "outline"}
                size="sm"
                onClick={() => setFreshnessTab(key)}
              >
                <Icon size={14} strokeWidth={2} aria-hidden="true" />
                <span>{label}</span>
                {count !== null && (
                  <Badge variant={freshnessTab === key ? "secondary" : "outline"} className="ml-1">
                    {count}
                  </Badge>
                )}
              </Button>
            ))}
          </div>

          {freshnessMsg && (
            <Alert variant="success">
              <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
              <span>{freshnessMsg}</span>
            </Alert>
          )}
          {freshnessError && <ErrorAlert message={freshnessError} />}
        </CardHeader>

        <CardContent className="p-0">
          {freshnessTab === "recheck" &&
            renderStaleTable(needsRechecking, "manage.freshness.emptyRecheck")}

          {freshnessTab === "outdated" &&
            renderStaleTable(possiblyOutdated, "manage.freshness.emptyOutdated")}

          {freshnessTab === "confirmations" &&
            (recentConfirmations.length === 0 ? (
              <p className="px-6 py-6 text-sm text-muted-foreground">
                {t("manage.freshness.emptyConfirmations")}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("submit.itemLabel")}</TableHead>
                    <TableHead>{t("common.place")}</TableHead>
                    <TableHead>{t("common.price")}</TableHead>
                    <TableHead>{t("manage.freshness.colConfirmedBy")}</TableHead>
                    <TableHead>{t("common.date")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentConfirmations.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-semibold text-foreground">{row.item_name}</TableCell>
                      <TableCell>{row.location_name}</TableCell>
                      <TableCell className="font-medium tabular-nums">
                        {formatRiel(row.price_riel)}
                      </TableCell>
                      <TableCell>{row.confirmed_by}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(row.confirmed_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ))}

          {freshnessTab === "history" && (
            <div className="space-y-3">
              <div className="flex flex-col gap-3 border-t border-border px-6 pt-4 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="history-item-filter">{t("submit.itemLabel")}</Label>
                  <Select
                    id="history-item-filter"
                    value={historyItemId}
                    onChange={(e) => setHistoryItemId(e.target.value)}
                  >
                    <option value="">{t("manage.freshness.allItems")}</option>
                    {catalogItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name_en}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:w-48 space-y-1">
                  <Label htmlFor="history-status-filter">{t("common.status")}</Label>
                  <Select
                    id="history-status-filter"
                    value={historyStatus}
                    onChange={(e) => setHistoryStatus(e.target.value)}
                  >
                    <option value="">{t("manage.freshness.allStatuses")}</option>
                    <option value="current">{t("status.current")}</option>
                    <option value="outdated">{t("status.outdated")}</option>
                    <option value="pending">{t("status.pending")}</option>
                    <option value="rejected">{t("status.rejected")}</option>
                  </Select>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={loadHistory}>
                  <RefreshCw size={14} strokeWidth={2} />
                  {t("manage.freshness.refresh")}
                </Button>
              </div>

              {historyError && (
                <div className="px-6">
                  <ErrorAlert message={historyError} />
                </div>
              )}

              {historyLoading ? (
                <p className="px-6 py-6 text-sm text-muted-foreground">{t("common.loading")}</p>
              ) : historyRows.length === 0 ? (
                <p className="px-6 py-6 text-sm text-muted-foreground">
                  {t("manage.freshness.emptyHistory")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("submit.itemLabel")}</TableHead>
                      <TableHead>{t("common.place")}</TableHead>
                      <TableHead>{t("common.price")}</TableHead>
                      <TableHead>{t("manage.dashboard.submittedBy")}</TableHead>
                      <TableHead>{t("manage.freshness.colVerifiedBy")}</TableHead>
                      <TableHead>{t("common.status")}</TableHead>
                      <TableHead>{t("manage.freshness.colFreshness")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {historyRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-semibold text-foreground">{row.item_name}</TableCell>
                        <TableCell>{row.location_name}</TableCell>
                        <TableCell className="font-medium tabular-nums">
                          {formatRiel(row.price_riel)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium text-foreground">{row.submitted_by}</div>
                          <div className="text-muted-foreground">{formatDate(row.created_at)}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.verified_at ? (
                            <>
                              <div className="font-medium text-foreground">{row.verified_by || "—"}</div>
                              <div className="text-muted-foreground">{formatDate(row.verified_at)}</div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge value={row.price_status} />
                        </TableCell>
                        <TableCell>
                          {row.price_status === "current" && row.freshness?.status ? (
                            <FreshnessBadge freshness={row.freshness} showDays />
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
