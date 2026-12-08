import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, PlusCircle } from "lucide-react";
import { extractApiError } from "../api/client";
import { getMySubmissions } from "../api/prices";
import { EmptyState, ErrorAlert, LoadingState } from "../components/Feedback";
import { StatusBadge } from "../components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatRiel, formatUsdApprox } from "../utils/format";

const TABS = [
  { key: "", labelKey: "common.all" },
  { key: "pending", labelKey: "common.pending" },
  { key: "approved", labelKey: "common.approved" },
  { key: "rejected", labelKey: "common.rejected" },
];

export function MySubmissionsPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState("");

  const loadMine = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (status) params.status = status;
      setData(await getMySubmissions(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.loadSubmissions")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, page]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("myPrices.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("myPrices.subtitle")}</p>
        </div>
        <Button asChild variant="brand" size="sm">
          <Link to="/submit">
            <PlusCircle size={16} strokeWidth={2} />
            {t("myPrices.submitNew")}
          </Link>
        </Button>
      </div>

      {location.state?.submitted && (
        <Alert variant="success">{t("myPrices.submittedAlert")}</Alert>
      )}

      <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.key || "all"}
            type="button"
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              status === tab.key
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setStatus(tab.key);
              setPage(1);
            }}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      {loading && <LoadingState message={t("myPrices.loading")} />}
      {error && <ErrorAlert message={error} onRetry={loadMine} />}

      {!loading && !error && data.results.length === 0 && (
        <EmptyState
          title={t("myPrices.emptyTitle")}
          description={t("myPrices.emptyDesc")}
          action={
            <Button asChild variant="brand" size="sm">
              <Link to="/submit">{t("myPrices.submitFirst")}</Link>
            </Button>
          }
        />
      )}

      {!loading && !error && data.results.length > 0 && (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("submit.itemLabel")}</TableHead>
                <TableHead>{t("common.place")}</TableHead>
                <TableHead>{t("common.price")}</TableHead>
                <TableHead>{t("common.date")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("common.photos")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.results.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {row.item ? (
                      <Link
                        to={`/items/${row.item}`}
                        className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
                      >
                        {row.item_name}
                      </Link>
                    ) : (
                      <strong className="font-semibold text-foreground">{row.item_name}</strong>
                    )}
                    {row.category_name && (
                      <div className="text-xs text-muted-foreground">{row.category_name}</div>
                    )}
                    {row.review_reason && (
                      <div className="mt-1 text-xs text-destructive">
                        {t("myPrices.moderatorNote")}: {row.review_reason}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-foreground">{row.location_name}</TableCell>
                  <TableCell>
                    <div className="font-semibold text-foreground">{formatRiel(row.price_riel)}</div>
                    <div className="text-xs text-muted-foreground">{formatUsdApprox(row.price_riel)}</div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(row.price_date)}</TableCell>
                  <TableCell>
                    <StatusBadge value={row.status} />
                  </TableCell>
                  <TableCell>
                    {row.photos?.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {row.photos.map((url) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setLightboxUrl(url)}
                            className="overflow-hidden rounded border border-border transition hover:opacity-90 cursor-pointer"
                          >
                            <img src={url} alt={t("myPrices.proofTitle")} className="h-11 w-11 object-cover" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {(data.previous || data.next) && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.previous}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={16} strokeWidth={2} />
            {t("common.previous")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("common.page")} {page} · {data.count}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.next}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("common.next")}
            <ChevronRight size={16} strokeWidth={2} />
          </Button>
        </div>
      )}

      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(open) => !open && setLightboxUrl("")}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("myPrices.proofTitle")}</DialogTitle>
          </DialogHeader>
          {lightboxUrl && (
            <div className="flex justify-center">
              <img
                src={lightboxUrl}
                alt={t("myPrices.proofTitle")}
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
