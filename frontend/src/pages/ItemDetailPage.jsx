import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Heart,
  HelpCircle,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  PlusCircle,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { getAreas, getItemDetail, getLocations, rateItem, removeItemRating } from "@/api/catalog";
import { extractApiError } from "../api/client";
import {
  checkFairPrice,
  confirmPrice,
  createPriceComment,
  deletePriceComment,
  getPriceComments,
  submitPrice,
  togglePriceLike,
} from "../api/prices";
import { EmptyState, ErrorAlert, LoadingState } from "../components/Feedback";
import { FreshnessBadge } from "@/components/FreshnessBadge";
import { PriceDescription } from "../components/PriceDescription";
import { StarRating } from "@/components/StarRating";
import { StatusBadge } from "../components/StatusBadge";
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
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import {
  DEFAULT_USD_RATE,
  daysSinceDate,
  formatDate,
  formatDateTime,
  formatFreshnessAge,
  formatRiel,
  formatUsdApprox,
} from "../utils/format";
import {
  buildReportDirectionsUrl,
  buildReportViewMapUrl,
} from "../utils/locationSearch";

const VERDICT_STYLES = {
  cheap: {
    container: "border-emerald-200/90 bg-emerald-50/75 text-emerald-950",
    iconWrap: "bg-emerald-100 text-emerald-700",
    diffBadge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    Icon: TrendingDown,
  },
  normal: {
    container: "border-sky-200/90 bg-sky-50/75 text-sky-950",
    iconWrap: "bg-sky-100 text-sky-700",
    diffBadge: "bg-sky-100 text-sky-800 border-sky-200",
    Icon: CheckCircle2,
  },
  overpriced: {
    container: "border-red-200/90 bg-red-50/80 text-red-950",
    iconWrap: "bg-red-100 text-red-700",
    diffBadge: "bg-red-100 text-red-800 border-red-200",
    Icon: TrendingUp,
  },
  unknown: {
    container: "border-amber-200/90 bg-amber-50/75 text-amber-950",
    iconWrap: "bg-amber-100 text-amber-700",
    diffBadge: "bg-amber-100 text-amber-800 border-amber-200",
    Icon: HelpCircle,
  },
};

function todayIso() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

const HISTORY_PREVIEW_COUNT = 5;

export function ItemDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, isModerator, canSubmitPrices } = useAuth();
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const area = searchParams.get("area") || "";
  const location = searchParams.get("location") || "";

  const [item, setItem] = useState(null);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Fair price checker
  const [quotePrice, setQuotePrice] = useState("");
  const [quoteCurrency, setQuoteCurrency] = useState("KHR");
  const [verdict, setVerdict] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [checkingQuote, setCheckingQuote] = useState(false);

  // Likes & comments per submission
  const [openCommentsId, setOpenCommentsId] = useState(null);
  const [commentsByPrice, setCommentsByPrice] = useState({});
  const [loadingCommentsId, setLoadingCommentsId] = useState(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentError, setCommentError] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  // Item star rating
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState("");

  // Current verified price confirmation & change report modal
  const [selectedCurrentId, setSelectedCurrentId] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [confirmError, setConfirmError] = useState("");
  const [confirmSuccess, setConfirmSuccess] = useState("");
  const [changeDialogOpen, setChangeDialogOpen] = useState(false);
  const [changeTarget, setChangeTarget] = useState(null);
  const [changePrice, setChangePrice] = useState("");
  const [changeCurrency, setChangeCurrency] = useState("KHR");
  const [changeNote, setChangeNote] = useState("");
  const [changeSubmitting, setChangeSubmitting] = useState(false);
  const [changeError, setChangeError] = useState("");
  const [changeFieldErrors, setChangeFieldErrors] = useState({});
  const [changeSuccessBanner, setChangeSuccessBanner] = useState("");
  const [showAllHistory, setShowAllHistory] = useState(false);

  // Photo lightbox
  const [lightboxUrl, setLightboxUrl] = useState("");
  const detailRequestIdRef = useRef(0);
  const detailAbortRef = useRef(null);
  const locationsRequestIdRef = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    let active = true;
    getAreas()
      .then((rows) => {
        if (active) setAreas(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const reqId = ++locationsRequestIdRef.current;
    getLocations(area ? { area } : {}, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted || reqId !== locationsRequestIdRef.current) return;
        setLocations(rows);
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err?.code === "ERR_CANCELED" ||
          err?.name === "CanceledError" ||
          reqId !== locationsRequestIdRef.current
        ) {
          return;
        }
        setLocations([]);
      });
    return () => controller.abort();
  }, [area]);

  const loadItem = useCallback(async () => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const reqId = ++detailRequestIdRef.current;

    setLoading(true);
    setError("");
    try {
      const params = {};
      if (area) params.area = area;
      if (location) params.location = location;
      const data = await getItemDetail(id, params, { signal: controller.signal });
      if (controller.signal.aborted || reqId !== detailRequestIdRef.current) return;
      setItem(data);
      const nextCurrents = data.current_prices || (data.current_price ? [data.current_price] : []);
      setSelectedCurrentId(nextCurrents[0]?.id ?? null);
      setConfirmError("");
      setConfirmSuccess("");
    } catch (err) {
      if (
        controller.signal.aborted ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        reqId !== detailRequestIdRef.current
      ) {
        return;
      }
      setError(extractApiError(err, tRef.current("errors.loadItem")).message);
    } finally {
      if (!controller.signal.aborted && reqId === detailRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [area, id, location]);

  useEffect(() => {
    loadItem();
    setVerdict(null);
    return () => {
      detailAbortRef.current?.abort();
    };
  }, [loadItem]);

  const updateFilter = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next);
  };

  const handleCheckFairPrice = async (e) => {
    e.preventDefault();
    setQuoteError("");
    setVerdict(null);
    if (!quotePrice.trim()) {
      setQuoteError(t("itemDetail.enterPriceError"));
      return;
    }
    setCheckingQuote(true);
    try {
      const params = { item: id, price: quotePrice.trim(), currency: quoteCurrency };
      if (area) params.area = area;
      if (location) params.location = location;
      const res = await checkFairPrice(params);
      setVerdict(res);
    } catch (err) {
      setQuoteError(extractApiError(err, t("itemDetail.invalidNumberError")).message);
    } finally {
      setCheckingQuote(false);
    }
  };

  const applyRatingUpdate = (prev, res) => {
    const prevBreakdown = prev.rating_breakdown
      ? { ...prev.rating_breakdown }
      : { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0 };
    if (prev.my_rating !== null && prev.my_rating !== undefined) {
      const k = String(prev.my_rating);
      prevBreakdown[k] = Math.max(0, (prevBreakdown[k] || 0) - 1);
    }
    if (res.my_rating !== null && res.my_rating !== undefined) {
      const k = String(res.my_rating);
      prevBreakdown[k] = (prevBreakdown[k] || 0) + 1;
    }
    return {
      ...prev,
      rating_avg: res.rating_avg,
      rating_count: res.rating_count,
      my_rating: res.my_rating,
      is_top_rated: Boolean(res.is_top_rated),
      rating_breakdown: prevBreakdown,
    };
  };

  const handleRateItem = async (stars) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    if (ratingBusy || !item) return;
    setRatingBusy(true);
    setRatingError("");
    try {
      const res = await rateItem(item.id, stars);
      setItem((prev) => (prev ? applyRatingUpdate(prev, res) : prev));
    } catch {
      setRatingError(t("rating.saveError"));
    } finally {
      setRatingBusy(false);
    }
  };

  const handleClearItemRating = async () => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    if (ratingBusy || !item || item.my_rating === null || item.my_rating === undefined) return;
    setRatingBusy(true);
    setRatingError("");
    try {
      const res = await removeItemRating(item.id);
      setItem((prev) => (prev ? applyRatingUpdate(prev, res) : prev));
    } catch {
      setRatingError(t("rating.saveError"));
    } finally {
      setRatingBusy(false);
    }
  };

  const applyConfirmationUpdate = (prev, priceId, count, lastConfirmedAt) => {
    const patch = (row) =>
      row && row.id === priceId
        ? {
            ...row,
            confirmed_by_me: true,
            confirmation_count:
              count !== undefined && count !== null ? count : (row.confirmation_count || 0) + 1,
            last_confirmed_at: lastConfirmedAt ?? row.last_confirmed_at ?? new Date().toISOString(),
          }
        : row;
    return {
      ...prev,
      current_price: patch(prev.current_price),
      current_prices: (prev.current_prices || []).map(patch),
      recent_prices: (prev.recent_prices || []).map(patch),
      price_history_records: (prev.price_history_records || []).map(patch),
    };
  };

  const handleConfirmPrice = async (priceRow) => {
    if (!priceRow) return;
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    if (confirmingId === priceRow.id || priceRow.confirmed_by_me) return;
    setConfirmingId(priceRow.id);
    setConfirmError("");
    setConfirmSuccess("");
    try {
      const res = await confirmPrice(priceRow.id);
      setItem((prev) =>
        prev
          ? applyConfirmationUpdate(prev, priceRow.id, res.confirmation_count, res.last_confirmed_at)
          : prev
      );
      setConfirmSuccess(t("priceHistory.confirmThanks"));
    } catch (err) {
      const status = err?.response?.status;
      const data = err?.response?.data;
      if (status === 409) {
        setItem((prev) =>
          prev
            ? applyConfirmationUpdate(
                prev,
                priceRow.id,
                data?.confirmation_count,
                data?.last_confirmed_at
              )
            : prev
        );
      }
      setConfirmError(extractApiError(err, t("priceHistory.confirmError")).message);
    } finally {
      setConfirmingId(null);
    }
  };

  const handleOpenChangeDialog = (priceRow) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    setChangeTarget(priceRow || null);
    setChangePrice("");
    setChangeCurrency("KHR");
    setChangeNote("");
    setChangeError("");
    setChangeFieldErrors({});
    setChangeDialogOpen(true);
  };

  const handleSubmitPriceChange = async (e) => {
    e.preventDefault();
    if (!item || !changeTarget || changeSubmitting) return;
    setChangeError("");
    setChangeFieldErrors({});

    const numeric = Number(changePrice);
    if (!changePrice.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setChangeFieldErrors({ price: t("itemDetail.invalidNumberError") });
      return;
    }

    const formData = new FormData();
    formData.append("item", String(item.id));
    formData.append("location", String(changeTarget.location));
    formData.append("price", changePrice.trim());
    formData.append("currency", changeCurrency);
    formData.append("price_date", todayIso());
    if (changeNote.trim()) {
      formData.append("description", changeNote.trim());
    }

    setChangeSubmitting(true);
    try {
      await submitPrice(formData);
      setChangeDialogOpen(false);
      setChangeSuccessBanner(t("priceHistory.changeSubmittedBanner"));
    } catch (err) {
      const parsed = extractApiError(err, t("errors.submitPrice"));
      setChangeError(parsed.message);
      setChangeFieldErrors(parsed.fields || {});
    } finally {
      setChangeSubmitting(false);
    }
  };

  const handleToggleLike = async (priceRow) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    try {
      const res = await togglePriceLike(priceRow.id);
      setItem((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          recent_prices: prev.recent_prices.map((row) =>
            row.id === priceRow.id
              ? { ...row, liked_by_me: res.liked, like_count: res.like_count }
              : row
          ),
        };
      });
    } catch {
      // Ignore transient toggle failures
    }
  };

  const handleToggleComments = async (priceId) => {
    setCommentError("");
    if (openCommentsId === priceId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(priceId);
    setLoadingCommentsId(priceId);
    try {
      const rows = await getPriceComments(priceId);
      setCommentsByPrice((prev) => ({ ...prev, [priceId]: rows }));
    } catch (err) {
      setCommentError(extractApiError(err, t("errors.loadComments")).message);
    } finally {
      setLoadingCommentsId(null);
    }
  };

  const handleAddComment = async (e, priceId) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/items/${id}` } });
      return;
    }
    const text = commentDraft.trim();
    if (!text) return;
    setPostingComment(true);
    setCommentError("");
    try {
      const created = await createPriceComment(priceId, text);
      setCommentsByPrice((prev) => ({
        ...prev,
        [priceId]: [...(prev[priceId] || []), created],
      }));
      setItem((prev) =>
        prev
          ? {
              ...prev,
              recent_prices: prev.recent_prices.map((row) =>
                row.id === priceId ? { ...row, comment_count: (row.comment_count || 0) + 1 } : row
              ),
            }
          : prev
      );
      setCommentDraft("");
    } catch (err) {
      setCommentError(extractApiError(err, t("errors.postComment")).message);
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (priceId, commentId) => {
    try {
      await deletePriceComment(priceId, commentId);
      setCommentsByPrice((prev) => ({
        ...prev,
        [priceId]: (prev[priceId] || []).filter((c) => c.id !== commentId),
      }));
      setItem((prev) =>
        prev
          ? {
              ...prev,
              recent_prices: prev.recent_prices.map((row) =>
                row.id === priceId
                  ? { ...row, comment_count: Math.max(0, (row.comment_count || 1) - 1) }
                  : row
              ),
            }
          : prev
      );
    } catch (err) {
      setCommentError(extractApiError(err, t("errors.deleteComment")).message);
    }
  };

  if (loading) return <LoadingState message={t("itemDetail.loading")} />;
  if (error) return <ErrorAlert message={error} onRetry={loadItem} />;
  if (!item) return null;

  const summary = item.summary || {};
  const minReportsNeeded = summary.min_reports || 3;
  const summaryAgeDays =
    summary.days_since_latest !== undefined && summary.days_since_latest !== null
      ? summary.days_since_latest
      : daysSinceDate(summary.latest_price_date);
  const summaryAgeText = summaryAgeDays !== null ? formatFreshnessAge(summaryAgeDays, t) : "";

  const submitQuery = new URLSearchParams({ item: String(item.id) });
  if (location) submitQuery.set("location", location);
  else if (area) submitQuery.set("area", area);
  const submitUpdatedUrl = `/submit?${submitQuery.toString()}`;

  const parsedQuote = Number(quotePrice);
  const hasValidQuote = quotePrice.trim() !== "" && Number.isFinite(parsedQuote) && parsedQuote > 0;
  const quoteConversionPreview = hasValidQuote
    ? quoteCurrency === "USD"
      ? formatRiel(parsedQuote * DEFAULT_USD_RATE)
      : formatUsdApprox(parsedQuote)
    : "";

  const verdictStyle = VERDICT_STYLES[verdict?.label] || VERDICT_STYLES.unknown;
  const VerdictIcon = verdictStyle.Icon;
  const verdictAgeDays =
    verdict?.days_since_latest !== undefined && verdict?.days_since_latest !== null
      ? verdict.days_since_latest
      : daysSinceDate(verdict?.latest_price_date);
  const verdictAgeText = verdictAgeDays !== null ? formatFreshnessAge(verdictAgeDays, t) : "";
  const verdictUnknownReason = verdict
    ? verdict.is_stale
      ? t("itemDetail.verdictStaleReason", { days: verdictAgeDays ?? 0 })
      : verdict.count === 0
        ? t("itemDetail.verdictNoDataReason", { days: item.window_days || 90 })
        : t("itemDetail.verdictTooFewReason", {
            count: verdict.count || 0,
            min: verdict.min_reports || minReportsNeeded,
          })
    : "";

  const rangeSpan = summary.count && summary.max > summary.min ? summary.max - summary.min : 0;
  const pct = (val) =>
    rangeSpan ? Math.max(0, Math.min(100, ((val - summary.min) / rangeSpan) * 100)) : 50;

  const currentPrices = item.current_prices || (item.current_price ? [item.current_price] : []);
  const activeCurrent =
    currentPrices.find((row) => row.id === selectedCurrentId) || currentPrices[0] || null;
  const historyRecords = item.price_history_records || [];
  const totalHistoryCount = item.price_history_count ?? historyRecords.length;
  const visibleHistory = showAllHistory
    ? historyRecords
    : historyRecords.slice(0, HISTORY_PREVIEW_COUNT);

  const getPreviousLocationPrice = (index) => {
    const row = historyRecords[index];
    if (!row) return null;
    for (let i = index + 1; i < historyRecords.length; i += 1) {
      if (historyRecords[i].location === row.location) {
        return historyRecords[i].price_riel;
      }
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link to="/browse" className="hover:text-foreground hover:underline">
          {t("nav.browse")}
        </Link>
        <ChevronRight size={14} strokeWidth={2} />
        <Link to={`/browse?category=${item.category}`} className="hover:text-foreground hover:underline">
          {pickName(item, "category_name", "category_name_km")}
        </Link>
      </nav>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{pickName(item, "category_name", "category_name_km")}</Badge>
            <Badge variant="outline">
              {t("common.per")} {pickName(item, "unit_name", "unit_name_km")}
            </Badge>
            {item.is_top_rated && (
              <Badge variant="warning">
                <Star size={13} strokeWidth={2} className="fill-amber-500 text-amber-500" aria-hidden="true" />
                {t("rating.topRated")}
              </Badge>
            )}
            {summary.count > 0 && summary.reliable && (
              <Badge variant="success">
                <CheckCircle2 size={13} strokeWidth={2} />
                {t("status.reliable")}
              </Badge>
            )}
            {summary.count > 0 && !summary.reliable && summary.is_stale && (
              <Badge variant="warning">
                <Clock size={13} strokeWidth={2} />
                {t("itemCard.olderData")}
              </Badge>
            )}
            {summary.count > 0 && !summary.reliable && !summary.is_stale && (
              <Badge variant="secondary">
                <AlertCircle size={13} strokeWidth={2} />
                {t("itemCard.fewReports")}
              </Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {pickName(item, "name_en", "name_km")}
          </h1>
          {item.name_km && item.name_en && (
            <p className="text-sm text-muted-foreground">
              {item.name_en} · {item.name_km}
            </p>
          )}
          <div className="pt-1 space-y-2">
            <StarRating
              value={item.rating_avg ?? null}
              count={item.rating_count ?? 0}
              myRating={item.my_rating ?? null}
              onRate={handleRateItem}
              onClear={handleClearItemRating}
              size="md"
              disabled={ratingBusy}
            />
            {ratingError && <p className="text-xs text-destructive">{ratingError}</p>}
            {!isAuthenticated && (
              <p className="text-xs text-muted-foreground">{t("rating.loginToRate")}</p>
            )}
            {(item.rating_count || 0) > 0 && item.rating_breakdown && (
              <div className="max-w-xs space-y-1 pt-1" data-testid="rating-breakdown">
                {[5, 4, 3, 2, 1].map((star) => {
                  const starCount = item.rating_breakdown[String(star)] || 0;
                  const pctWidth =
                    item.rating_count > 0
                      ? Math.round((starCount / item.rating_count) * 100)
                      : 0;
                  return (
                    <div
                      key={star}
                      className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums"
                    >
                      <span className="w-6 shrink-0 text-right font-medium">{star}★</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-amber-500 transition-all"
                          style={{ width: `${pctWidth}%` }}
                        />
                      </div>
                      <span className="w-6 shrink-0 text-right">{starCount}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <Button asChild variant="brand">
          <Link to={submitUpdatedUrl}>
            <PlusCircle size={18} strokeWidth={2} />
            {t("itemDetail.reportPrice")}
          </Link>
        </Button>
      </header>

      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="d-area">{t("itemDetail.filterArea")}</Label>
              <Select
                id="d-area"
                value={area}
                onChange={(e) => updateFilter({ area: e.target.value, location: "" })}
              >
                <option value="">{t("itemDetail.allBattambang")}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="d-loc">{t("itemDetail.filterPlace")}</Label>
              <Select
                id="d-loc"
                value={location}
                onChange={(e) => updateFilter({ location: e.target.value })}
              >
                <option value="">{t("itemDetail.allApprovedPlaces")}</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6 space-y-5">
          {summary.count > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="text-xs font-medium text-emerald-700">{t("itemDetail.lowest")}</div>
                  <div className="mt-1 text-xl font-bold text-foreground">{formatRiel(summary.min)}</div>
                  <div className="text-xs text-muted-foreground">{formatUsdApprox(summary.min)}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-4">
                  <div className="text-xs font-medium text-muted-foreground">{t("itemDetail.average")}</div>
                  <div className="mt-1 text-xl font-bold text-foreground">{formatRiel(summary.average)}</div>
                  <div className="text-xs text-muted-foreground">{formatUsdApprox(summary.average)}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-4">
                  <div className="text-xs font-medium text-muted-foreground">{t("itemDetail.median")}</div>
                  <div className="mt-1 text-xl font-bold text-foreground">{formatRiel(summary.median)}</div>
                  <div className="text-xs text-muted-foreground">{formatUsdApprox(summary.median)}</div>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
                  <div className="text-xs font-medium text-red-700">{t("itemDetail.highest")}</div>
                  <div className="mt-1 text-xl font-bold text-foreground">{formatRiel(summary.max)}</div>
                  <div className="text-xs text-muted-foreground">{formatUsdApprox(summary.max)}</div>
                </div>
              </div>

              {rangeSpan > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div
                    className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500"
                    aria-label={t("itemDetail.rangeBarAria")}
                  >
                    <span
                      className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow-sm"
                      style={{ left: `${pct(summary.average)}%` }}
                      title={`${t("itemDetail.average")}: ${formatRiel(summary.average)}`}
                    />
                    <span
                      className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-900 shadow-sm"
                      style={{ left: `${pct(summary.median)}%` }}
                      title={`${t("itemDetail.median")}: ${formatRiel(summary.median)}`}
                    />
                    {verdict?.quoted_price && (
                      <span
                        className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-red-600 shadow-md"
                        style={{ left: `${pct(verdict.quoted_price)}%` }}
                        title={`${t("itemDetail.quotedPrice")}: ${formatRiel(verdict.quoted_price)}`}
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>{formatRiel(summary.min)}</span>
                    <span>{formatRiel(summary.max)}</span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  {t("itemDetail.basedOnReports", {
                    count: summary.count,
                    days: item.window_days || 90,
                  })}
                </span>
                {summary.latest_price_date && (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      summary.is_stale ? "font-medium text-amber-700" : ""
                    }`}
                  >
                    <Clock size={13} strokeWidth={2} aria-hidden="true" />
                    {t("itemDetail.latestReportMeta", {
                      date: formatDate(summary.latest_price_date),
                      age: summaryAgeText,
                    })}
                  </span>
                )}
              </div>

              {!summary.reliable && (
                <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/75 p-3.5 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2">
                    <AlertCircle size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-amber-700" />
                    <span>
                      {summary.is_stale
                        ? t("itemDetail.staleWarning", { days: summaryAgeDays ?? 0 })
                        : t("itemDetail.limitedDataWarning", {
                            count: summary.count,
                            min: minReportsNeeded,
                          })}
                    </span>
                  </div>
                  <Button asChild variant="outline" size="sm" className="shrink-0 bg-background">
                    <Link to={submitUpdatedUrl}>
                      <PlusCircle size={14} strokeWidth={2} />
                      {t("itemDetail.submitUpdatedPrice")}
                    </Link>
                  </Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              title={t("itemDetail.noPricesTitle")}
              description={t("itemDetail.noPricesDesc")}
              action={
                <Button asChild variant="brand" size="sm">
                  <Link to={submitUpdatedUrl}>
                    {t("itemDetail.submitFirstPrice")}
                  </Link>
                </Button>
              }
            />
          )}
        </CardContent>
      </Card>

      {activeCurrent && (
        <Card data-testid="current-price-card">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <ShieldCheck size={19} strokeWidth={2} className="text-emerald-600" aria-hidden="true" />
                  {t("priceHistory.currentPriceTitle")}
                </CardTitle>
                <CardDescription>{t("priceHistory.currentPriceDesc")}</CardDescription>
              </div>
              {currentPrices.length > 1 && (
                <div className="sm:w-64">
                  <Label htmlFor="current-place-select" className="sr-only">
                    {t("itemDetail.filterPlace")}
                  </Label>
                  <Select
                    id="current-place-select"
                    value={String(activeCurrent.id)}
                    onChange={(e) => {
                      setSelectedCurrentId(Number(e.target.value));
                      setConfirmError("");
                      setConfirmSuccess("");
                    }}
                  >
                    {currentPrices.map((cp) => (
                      <option key={cp.id} value={cp.id}>
                        {cp.location_name} — {formatRiel(cp.price_riel)}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
                    {formatRiel(activeCurrent.price_riel)}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    ({formatUsdApprox(activeCurrent.price_riel)})
                  </span>
                  <StatusBadge value="current" />
                  <FreshnessBadge freshness={activeCurrent.freshness} showDays />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-sm text-foreground">
                  <MapPin size={14} strokeWidth={2} className="text-amber-600 shrink-0" />
                  <span className="font-medium">{activeCurrent.location_name}</span>
                  {activeCurrent.area_name && (
                    <span className="text-muted-foreground">· {activeCurrent.area_name}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} strokeWidth={2} aria-hidden="true" />
                    {t("priceHistory.lastVerified", {
                      date: formatDate(activeCurrent.verified_at || activeCurrent.price_date),
                    })}
                  </span>
                  {(activeCurrent.confirmation_count || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
                      {t("priceHistory.confirmationsCount", {
                        count: activeCurrent.confirmation_count,
                      })}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant={activeCurrent.confirmed_by_me ? "secondary" : "outline"}
                  size="sm"
                  disabled={confirmingId === activeCurrent.id || Boolean(activeCurrent.confirmed_by_me)}
                  onClick={() => handleConfirmPrice(activeCurrent)}
                  className={
                    activeCurrent.confirmed_by_me
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : ""
                  }
                >
                  <CheckCircle2 size={15} strokeWidth={2} />
                  {activeCurrent.confirmed_by_me
                    ? t("priceHistory.confirmedBtn")
                    : t("priceHistory.confirmStillCorrect")}
                </Button>
                <Button
                  type="button"
                  variant="brand"
                  size="sm"
                  onClick={() => handleOpenChangeDialog(activeCurrent)}
                >
                  <RefreshCw size={15} strokeWidth={2} />
                  {t("priceHistory.priceHasChanged")}
                </Button>
              </div>
            </div>

            {confirmSuccess && (
              <Alert variant="success">
                <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
                <span>{confirmSuccess}</span>
              </Alert>
            )}
            {changeSuccessBanner && (
              <Alert variant="info">
                <CheckCircle2 size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
                <span>{changeSuccessBanner}</span>
              </Alert>
            )}
            {confirmError && <ErrorAlert message={confirmError} />}
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden border-border/80 bg-gradient-to-br from-background via-background to-amber-50/35 shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-200/80 bg-amber-100/80 text-amber-700 shadow-2xs">
                <Scale size={20} strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <CardTitle className="text-lg tracking-tight">
                  {t("itemDetail.fairPriceTitle")}
                </CardTitle>
                <CardDescription className="text-sm">
                  {t("itemDetail.fairPriceDesc")}
                </CardDescription>
              </div>
            </div>

            {summary.count > 0 && summary.median != null && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 py-1 text-xs shadow-2xs">
                <span className="text-muted-foreground">{t("itemDetail.median")}:</span>
                <strong className="font-semibold tabular-nums text-foreground">
                  {formatRiel(summary.median)}
                </strong>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <form onSubmit={handleCheckFairPrice} noValidate className="space-y-2.5">
            <Label htmlFor="q-price" className="text-xs font-medium text-muted-foreground">
              {t("itemDetail.quotedPrice")}
            </Label>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex flex-1 items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-base font-semibold text-muted-foreground"
                >
                  {quoteCurrency === "USD" ? "$" : "៛"}
                </span>
                <Input
                  id="q-price"
                  type="number"
                  step="any"
                  min="0.01"
                  value={quotePrice}
                  aria-invalid={Boolean(quoteError)}
                  onChange={(e) => {
                    setQuotePrice(e.target.value);
                    if (quoteError) setQuoteError("");
                  }}
                  placeholder={
                    quoteCurrency === "USD"
                      ? t("itemDetail.quotedPlaceholderUsd")
                      : t("itemDetail.quotedPlaceholderKhr")
                  }
                  className="h-11 rounded-xl bg-background pl-9 pr-28 text-base font-semibold tabular-nums shadow-xs"
                />
                <div
                  role="group"
                  aria-label={t("itemDetail.currency")}
                  className="absolute right-1.5 inline-flex rounded-lg border border-border bg-muted/80 p-0.5"
                >
                  {[
                    { code: "KHR", label: "៛ KHR" },
                    { code: "USD", label: "$ USD" },
                  ].map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setQuoteCurrency(opt.code)}
                      aria-pressed={quoteCurrency === opt.code}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                        quoteCurrency === opt.code
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <Button
                type="submit"
                variant="brand"
                disabled={checkingQuote}
                className="h-11 shrink-0 rounded-xl px-6 text-sm font-semibold shadow-xs sm:w-auto w-full"
              >
                {checkingQuote ? (
                  <>
                    <Loader2 size={16} strokeWidth={2} className="animate-spin" />
                    {t("itemDetail.checking")}
                  </>
                ) : (
                  <>
                    <Scale size={16} strokeWidth={2} />
                    {t("itemDetail.checkFairPrice")}
                  </>
                )}
              </Button>
            </div>

            {quoteConversionPreview && (
              <p className="text-xs text-muted-foreground tabular-nums">
                ≈ <span className="font-medium text-foreground">{quoteConversionPreview}</span>
              </p>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border/60 bg-background/70 px-3 py-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge value="cheap" />
              <span>{t("home.verdictGuide.cheapShort")}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge value="normal" />
              <span>{t("home.verdictGuide.normalShort")}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge value="overpriced" />
              <span>{t("home.verdictGuide.overpricedShort")}</span>
            </span>
          </div>

          {quoteError && <ErrorAlert message={quoteError} />}

          {verdict && (
            <div
              role="status"
              className={`rounded-xl border p-4 space-y-3 transition-all ${verdictStyle.container}`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${verdictStyle.iconWrap}`}
                  >
                    <VerdictIcon size={20} strokeWidth={2.2} aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={verdict.label} />
                      {verdict.reliable && verdict.difference_from_median_percent !== undefined && (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${verdictStyle.diffBadge}`}
                        >
                          {verdict.difference_from_median_percent > 0 ? "+" : ""}
                          {verdict.difference_from_median_percent}% {t("itemDetail.vsMedian")}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xl font-bold tracking-tight tabular-nums">
                        {formatRiel(verdict.quoted_price)}
                      </span>
                      <span className="text-xs opacity-75 tabular-nums">
                        ({formatUsdApprox(verdict.quoted_price)})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs opacity-80">
                      <span>{t("itemCard.reportCount", { count: verdict.count || 0 })}</span>
                      {verdict.latest_price_date && (
                        <span>
                          · {t("itemDetail.latestReportMeta", {
                            date: formatDate(verdict.latest_price_date),
                            age: verdictAgeText,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {verdict.normal_range && (
                  <div className="rounded-lg border border-current/10 bg-background/75 px-3.5 py-2 text-xs text-foreground shadow-2xs">
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {verdict.is_stale
                        ? t("itemDetail.olderReferenceRange")
                        : t("itemDetail.normalRange")}
                    </div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {formatRiel(verdict.normal_range.low)} – {formatRiel(verdict.normal_range.high)}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t("itemDetail.reportsInParens", { count: verdict.count })}
                    </div>
                  </div>
                )}
              </div>

              {verdict.label === "unknown" && (
                <div className="flex flex-col gap-2.5 border-t border-current/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-relaxed opacity-90">{verdictUnknownReason}</p>
                  <Button asChild variant="outline" size="sm" className="shrink-0 bg-background text-foreground">
                    <Link to={submitUpdatedUrl}>
                      <PlusCircle size={14} strokeWidth={2} />
                      {t("itemDetail.submitUpdatedPrice")}
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t("itemDetail.recentPricesTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("itemDetail.recentPricesDesc")}</p>
        </div>

        {(item.recent_prices || []).length === 0 ? (
          <EmptyState
            title={t("itemDetail.noRecentTitle")}
            description={t("itemDetail.noRecentDesc")}
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 [overflow-anchor:none]">
            {item.recent_prices.map((row) => {
              const isCommentsOpen = openCommentsId === row.id;
              const comments = commentsByPrice[row.id] || [];
              const viewMapUrl = buildReportViewMapUrl(row);
              const directionsUrl = buildReportDirectionsUrl(row) || row.directions_url;
              return (
                <Card key={row.id} className="self-start">
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-xl font-bold text-foreground">
                            {formatRiel(row.price_riel)}{" "}
                            <span className="text-sm font-normal text-muted-foreground">
                              ({formatUsdApprox(row.price_riel)})
                            </span>
                          </div>
                          {(row.price_status === "current" || row.price_status === "outdated") && (
                            <StatusBadge value={row.price_status} />
                          )}
                          {row.freshness?.status && <FreshnessBadge freshness={row.freshness} />}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                          <MapPin size={15} strokeWidth={2} className="text-amber-600 shrink-0" />
                          <span>{row.location_name}</span>
                          {row.area_name && (
                            <span className="font-normal text-muted-foreground">· {row.area_name}</span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatDate(row.price_date)} · {t("common.source")}:{" "}
                          {row.source === "team"
                            ? t("itemDetail.sourceVerifiedTeam")
                            : t("itemDetail.sourceCommunity")}
                        </div>
                      </div>

                      {(viewMapUrl || directionsUrl) && (
                        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                          {viewMapUrl && (
                            <Button asChild variant="outline" size="sm">
                              <a href={viewMapUrl} target="_blank" rel="noreferrer">
                                <MapPin size={15} strokeWidth={2} />
                                {t("manage.review.viewOnMap")}
                              </a>
                            </Button>
                          )}
                          {directionsUrl && (
                            <Button asChild variant="outline" size="sm">
                              <a href={directionsUrl} target="_blank" rel="noreferrer">
                                <Navigation size={15} strokeWidth={2} />
                                {t("itemDetail.directions")}
                              </a>
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {(() => {
                      const hasPhotos = (row.photos?.length || 0) > 0;
                      const hasDescription = Boolean((row.description || "").trim());
                      if (!hasPhotos && !hasDescription) return null;

                      if (hasPhotos && hasDescription) {
                        return (
                          <div
                            className="flex flex-col gap-3 sm:flex-row sm:items-start"
                            data-testid="price-media-desc"
                          >
                            <div className="flex flex-wrap gap-2 shrink-0">
                              {row.photos.map((url, idx) => (
                                <button
                                  key={url}
                                  type="button"
                                  onClick={() => setLightboxUrl(url)}
                                  className="overflow-hidden rounded-md border border-border transition hover:opacity-90 cursor-pointer"
                                >
                                  <img
                                    src={url}
                                    alt={`${t("itemDetail.photoProofTitle")} ${idx + 1}`}
                                    className="h-16 w-16 object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                            <PriceDescription
                              text={row.description}
                              className="min-w-0 flex-1 text-sm leading-relaxed text-foreground"
                            />
                          </div>
                        );
                      }

                      if (hasPhotos) {
                        return (
                          <div className="flex flex-wrap gap-2">
                            {row.photos.map((url, idx) => (
                              <button
                                key={url}
                                type="button"
                                onClick={() => setLightboxUrl(url)}
                                className="overflow-hidden rounded-md border border-border transition hover:opacity-90 cursor-pointer"
                              >
                                <img
                                  src={url}
                                  alt={`${t("itemDetail.photoProofTitle")} ${idx + 1}`}
                                  className="h-16 w-16 object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        );
                      }

                      return (
                        <PriceDescription
                          text={row.description}
                          className="text-sm leading-relaxed text-foreground"
                        />
                      );
                    })()}

                    <Separator />

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant={row.liked_by_me ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => handleToggleLike(row)}
                        className={row.liked_by_me ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100" : ""}
                      >
                        <Heart size={15} strokeWidth={2} fill={row.liked_by_me ? "currentColor" : "none"} />
                        <span>{row.like_count || 0}</span>
                      </Button>

                      <Button
                        type="button"
                        variant={isCommentsOpen ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => handleToggleComments(row.id)}
                      >
                        <MessageCircle size={15} strokeWidth={2} />
                        <span>{t("itemDetail.commentsCount", { count: row.comment_count || 0 })}</span>
                      </Button>
                    </div>

                    {isCommentsOpen && (
                      <div className="space-y-3 border-t border-border pt-3">
                        {commentError && <ErrorAlert message={commentError} />}

                        {loadingCommentsId === row.id ? (
                          <p className="text-xs text-muted-foreground">{t("itemDetail.loadingComments")}</p>
                        ) : comments.length === 0 ? (
                          <p className="text-xs text-muted-foreground">{t("itemDetail.noCommentsYet")}</p>
                        ) : (
                          <ul
                            className="max-h-64 space-y-2 overflow-y-auto pr-1"
                            data-testid="comments-list"
                          >
                            {comments.map((c) => (
                              <li
                                key={c.id}
                                className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <strong className="text-xs font-semibold text-foreground">{c.author_name}</strong>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-muted-foreground">
                                      {formatDateTime(c.created_at)}
                                    </span>
                                    {(c.is_mine || isModerator) && (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6 text-destructive hover:bg-red-50 hover:text-destructive"
                                        onClick={() => handleDeleteComment(row.id, c.id)}
                                        title={t("itemDetail.deleteCommentTitle")}
                                        aria-label={t("itemDetail.deleteCommentTitle")}
                                      >
                                        <Trash2 size={14} strokeWidth={2} />
                                      </Button>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-1 text-sm text-foreground">{c.text}</p>
                              </li>
                            ))}
                          </ul>
                        )}

                        {isAuthenticated ? (
                          <form onSubmit={(e) => handleAddComment(e, row.id)} className="flex gap-2">
                            <Input
                              type="text"
                              maxLength={300}
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder={t("itemDetail.commentPlaceholder")}
                            />
                            <Button type="submit" variant="brand" size="sm" disabled={postingComment}>
                              <Send size={15} strokeWidth={2} />
                            </Button>
                          </form>
                        ) : (
                          <Link
                            to="/login"
                            className="inline-block text-xs font-medium text-primary underline underline-offset-4"
                          >
                            {t("itemDetail.loginToComment")}
                          </Link>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {historyRecords.length > 0 && (
        <section className="space-y-3" data-testid="price-history-section">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">
                <History size={20} strokeWidth={2} className="text-muted-foreground" aria-hidden="true" />
                {t("priceHistory.sectionTitle")}
                <Badge variant="secondary">{totalHistoryCount}</Badge>
              </h2>
              <p className="text-sm text-muted-foreground">{t("priceHistory.sectionDesc")}</p>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("priceHistory.colVerifiedDate")}</TableHead>
                    <TableHead>{t("common.place")}</TableHead>
                    <TableHead>{t("common.price")}</TableHead>
                    <TableHead>{t("priceHistory.colChange")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleHistory.map((row, idx) => {
                    const prevPrice = getPreviousLocationPrice(idx);
                    const diff = prevPrice !== null ? row.price_riel - prevPrice : null;
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          <div className="font-medium text-foreground">
                            {formatDate(row.verified_at || row.price_date)}
                          </div>
                          {row.price_date && (
                            <div className="text-[11px]">
                              {t("priceHistory.reportedOn", { date: formatDate(row.price_date) })}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="font-medium text-foreground">{row.location_name}</div>
                          {row.area_name && (
                            <div className="text-xs text-muted-foreground">{row.area_name}</div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-semibold tabular-nums">
                          {formatRiel(row.price_riel)}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">
                            ({formatUsdApprox(row.price_riel)})
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs tabular-nums">
                          {diff === null || diff === 0 ? (
                            <span className="text-muted-foreground">—</span>
                          ) : diff > 0 ? (
                            <span className="font-medium text-red-600">+{formatRiel(diff)}</span>
                          ) : (
                            <span className="font-medium text-emerald-700">-{formatRiel(Math.abs(diff))}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge value={row.price_status} />
                            {row.price_status === "current" && row.freshness?.status && (
                              <FreshnessBadge freshness={row.freshness} />
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {historyRecords.length > HISTORY_PREVIEW_COUNT && (
                <div className="border-t border-border px-4 py-2.5 text-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllHistory((prev) => !prev)}
                  >
                    {showAllHistory
                      ? t("priceHistory.showLess")
                      : t("priceHistory.showAll", { count: historyRecords.length })}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      <Dialog open={changeDialogOpen} onOpenChange={setChangeDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("priceHistory.reportChangeTitle")}</DialogTitle>
            <DialogDescription>
              {t("priceHistory.reportChangeDesc", {
                item: pickName(item, "name_en", "name_km"),
                place: changeTarget?.location_name || "",
              })}
            </DialogDescription>
          </DialogHeader>

          {!canSubmitPrices && !isModerator ? (
            <div className="space-y-3">
              <Alert variant="warning">
                <ShieldAlert size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
                <span>{t("priceHistory.verifyPhoneToSubmit")}</span>
              </Alert>
              <DialogFooter>
                <Button asChild variant="brand" size="sm">
                  <Link to="/profile">{t("nav.profile")}</Link>
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSubmitPriceChange} className="space-y-4" noValidate>
              {changeError && <ErrorAlert message={changeError} />}

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="change-price-input">{t("priceHistory.newPriceLabel")}</Label>
                  <Input
                    id="change-price-input"
                    type="number"
                    step="any"
                    min="0.01"
                    value={changePrice}
                    onChange={(e) => {
                      setChangePrice(e.target.value);
                      if (changeFieldErrors.price) {
                        setChangeFieldErrors((prev) => ({ ...prev, price: "" }));
                      }
                    }}
                    placeholder={changeCurrency === "USD" ? "1.50" : "6000"}
                    required
                  />
                  {changeFieldErrors.price && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {changeFieldErrors.price}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="change-currency-select">{t("itemDetail.currency")}</Label>
                  <Select
                    id="change-currency-select"
                    value={changeCurrency}
                    onChange={(e) => setChangeCurrency(e.target.value)}
                  >
                    <option value="KHR">KHR (៛)</option>
                    <option value="USD">USD ($)</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="change-note-input">{t("priceHistory.noteOptionalLabel")}</Label>
                <Textarea
                  id="change-note-input"
                  rows={2}
                  maxLength={300}
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder={t("priceHistory.notePlaceholder")}
                />
              </div>

              <p className="text-xs text-muted-foreground">
                {t("priceHistory.pendingQueueNotice")}
              </p>

              <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={
                    changeTarget
                      ? `/submit?item=${item.id}&location=${changeTarget.location}`
                      : submitUpdatedUrl
                  }
                  className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  {t("priceHistory.openFullForm")}
                </Link>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChangeDialogOpen(false)}
                    disabled={changeSubmitting}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button type="submit" variant="brand" size="sm" disabled={changeSubmitting}>
                    <Send size={14} strokeWidth={2} />
                    {changeSubmitting ? t("common.saving") : t("priceHistory.submitForReview")}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(open) => !open && setLightboxUrl("")}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("itemDetail.photoProofTitle")}</DialogTitle>
          </DialogHeader>
          {lightboxUrl && (
            <div className="flex justify-center">
              <img
                src={lightboxUrl}
                alt={t("itemDetail.photoProofTitle")}
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
