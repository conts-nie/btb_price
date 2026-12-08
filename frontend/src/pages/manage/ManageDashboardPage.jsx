import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ArrowRight, BarChart3, CheckCircle2, Clock, Users } from "lucide-react";
import { extractApiError } from "../../api/client";
import { getManageDashboard } from "../../api/manage";
import { ErrorAlert, LoadingState } from "../../components/Feedback";
import { StatusBadge } from "../../components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatRiel } from "../../utils/format";

export function ManageDashboardPage() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  if (loading) return <LoadingState message={t("manage.dashboard.loading")} />;
  if (error) return <ErrorAlert message={error} onRetry={load} />;
  if (!data) return null;

  const maxChart = Math.max(...(data.chart || []).map((d) => d.count), 1);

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
    </div>
  );
}
