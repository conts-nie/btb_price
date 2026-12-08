import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BadgeDollarSign,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Heart,
  History,
  MapPin,
  MessageCircle,
  PlusCircle,
  Send,
  Trash2,
} from "lucide-react";
import { getAreas, getItemDetail, getLocations } from "../api/catalog";
import { extractApiError } from "../api/client";
import {
  checkFairPrice,
  createPriceComment,
  deletePriceComment,
  getPriceComments,
  togglePriceLike,
} from "../api/prices";
import { EmptyState, ErrorAlert, LoadingState } from "../components/Feedback";
import { StatusBadge } from "../components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select, Separator } from "@/components/ui/input";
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
import { formatDate, formatDateTime, formatRiel, formatUsdApprox } from "../utils/format";

export function ItemDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, isModerator } = useAuth();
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

  // Photo lightbox
  const [lightboxUrl, setLightboxUrl] = useState("");

  useEffect(() => {
    getAreas().then(setAreas).catch(() => {});
  }, []);

  useEffect(() => {
    getLocations(area ? { area } : {})
      .then(setLocations)
      .catch(() => setLocations([]));
  }, [area]);

  const loadItem = async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (area) params.area = area;
      if (location) params.location = location;
      const data = await getItemDetail(id, params);
      setItem(data);
    } catch (err) {
      setError(extractApiError(err, t("errors.loadItem")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItem();
    setVerdict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, area, location]);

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
  const history = item.price_history || [];
  const maxHistoryPrice = Math.max(...history.map((h) => h.max_price || h.average_price || 0), 1);

  const rangeSpan = summary.count && summary.max > summary.min ? summary.max - summary.min : 0;
  const pct = (val) =>
    rangeSpan ? Math.max(0, Math.min(100, ((val - summary.min) / rangeSpan) * 100)) : 50;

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
            {summary.reliable && (
              <Badge variant="success">
                <CheckCircle2 size={13} strokeWidth={2} />
                {t("status.reliable")}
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
        </div>

        <Button asChild variant="brand">
          <Link to={`/submit?item=${item.id}`}>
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{formatRiel(summary.min)}</span>
                    <span>
                      {t("itemDetail.basedOnReports", {
                        count: summary.count,
                        days: item.window_days || 90,
                      })}
                    </span>
                    <span>{formatRiel(summary.max)}</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              title={t("itemDetail.noPricesTitle")}
              description={t("itemDetail.noPricesDesc")}
              action={
                <Button asChild variant="brand" size="sm">
                  <Link to={`/submit?item=${item.id}`}>
                    {t("itemDetail.submitFirstPrice")}
                  </Link>
                </Button>
              }
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <BadgeDollarSign size={20} strokeWidth={2} className="text-amber-600" />
            {t("itemDetail.fairPriceTitle")}
          </CardTitle>
          <CardDescription>{t("itemDetail.fairPriceDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCheckFairPrice} className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="q-price">{t("itemDetail.quotedPrice")}</Label>
              <Input
                id="q-price"
                type="number"
                step="any"
                min="0.01"
                value={quotePrice}
                onChange={(e) => setQuotePrice(e.target.value)}
                placeholder={
                  quoteCurrency === "USD"
                    ? t("itemDetail.quotedPlaceholderUsd")
                    : t("itemDetail.quotedPlaceholderKhr")
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-cur">{t("itemDetail.currency")}</Label>
              <Select
                id="q-cur"
                value={quoteCurrency}
                onChange={(e) => setQuoteCurrency(e.target.value)}
              >
                <option value="KHR">{t("itemDetail.khrOption")}</option>
                <option value="USD">{t("itemDetail.usdOption")}</option>
              </Select>
            </div>
            <Button type="submit" variant="brand" className="w-full" disabled={checkingQuote}>
              {checkingQuote ? t("itemDetail.checking") : t("itemDetail.checkFairPrice")}
            </Button>
          </form>

          {quoteError && <ErrorAlert message={quoteError} />}

          {verdict && (
            <Alert variant="info" className="flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={verdict.label} />
                <strong className="font-semibold">{formatRiel(verdict.quoted_price)}</strong>
                {verdict.difference_from_median_percent !== undefined && (
                  <span className="text-xs">
                    ({verdict.difference_from_median_percent > 0 ? "+" : ""}
                    {verdict.difference_from_median_percent}% {t("itemDetail.vsMedian")})
                  </span>
                )}
              </div>
              {verdict.normal_range ? (
                <div className="text-xs">
                  {t("itemDetail.normalRange")}:{" "}
                  <strong>
                    {formatRiel(verdict.normal_range.low)} – {formatRiel(verdict.normal_range.high)}
                  </strong>{" "}
                  {t("itemDetail.reportsInParens", { count: verdict.count })}
                </div>
              ) : (
                <div className="text-xs">{verdict.reason}</div>
              )}
            </Alert>
          )}
        </CardContent>
      </Card>

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <History size={20} strokeWidth={2} className="text-amber-600" />
              {t("itemDetail.priceHistoryTitle")}
            </CardTitle>
            <CardDescription>{t("itemDetail.priceHistoryDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="overflow-x-auto pb-1">
              <div
                className="grid items-end gap-2 h-36 min-w-[320px]"
                style={{ gridTemplateColumns: `repeat(${Math.min(history.length, 14)}, minmax(36px, 1fr))` }}
              >
                {history.slice(-14).map((point) => {
                  const heightPct = Math.max(10, Math.round((point.average_price / maxHistoryPrice) * 100));
                  return (
                    <div
                      key={point.date}
                      className="flex h-full flex-col items-center justify-end gap-1"
                      title={`${formatDate(point.date)}: ${formatRiel(point.average_price)} (${point.count})`}
                    >
                      <span className="text-[10px] font-medium text-muted-foreground truncate max-w-full">
                        {formatRiel(point.average_price)}
                      </span>
                      <div
                        className="w-full max-w-[36px] rounded-t-md bg-brand border border-brand-dark/30 transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-muted-foreground">{point.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("common.date")}</TableHead>
                    <TableHead>{t("itemDetail.minCol")}</TableHead>
                    <TableHead>{t("itemDetail.avgCol")}</TableHead>
                    <TableHead>{t("itemDetail.maxCol")}</TableHead>
                    <TableHead>{t("itemDetail.reportsCol")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.slice().reverse().map((point) => (
                    <TableRow key={point.date}>
                      <TableCell>{formatDate(point.date)}</TableCell>
                      <TableCell>{formatRiel(point.min_price)}</TableCell>
                      <TableCell className="font-semibold">{formatRiel(point.average_price)}</TableCell>
                      <TableCell>{formatRiel(point.max_price)}</TableCell>
                      <TableCell>{point.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {item.recent_prices.map((row) => {
              const isCommentsOpen = openCommentsId === row.id;
              const comments = commentsByPrice[row.id] || [];
              return (
                <Card key={row.id}>
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-xl font-bold text-foreground">
                          {formatRiel(row.price_riel)}{" "}
                          <span className="text-sm font-normal text-muted-foreground">
                            ({formatUsdApprox(row.price_riel)})
                          </span>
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

                      {row.directions_url && (
                        <Button asChild variant="outline" size="sm">
                          <a href={row.directions_url} target="_blank" rel="noreferrer">
                            <ExternalLink size={15} strokeWidth={2} />
                            {t("itemDetail.directions")}
                          </a>
                        </Button>
                      )}
                    </div>

                    {row.photos?.length > 0 && (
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
                    )}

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
                          <ul className="space-y-2">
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
