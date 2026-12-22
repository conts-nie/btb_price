import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { getAreas, getCategories, getItems } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";

const AREA_TYPE_ORDER = {
  city: 0,
  district: 1,
  market_area: 2,
};

export function SearchPage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get("q") || "";
  const category = searchParams.get("category") || "";
  const area = searchParams.get("area") || "";
  const minRating = searchParams.get("min_rating") || "";
  const sort = searchParams.get("sort") || "";
  const page = Number(searchParams.get("page") || "1") || 1;

  const [input, setInput] = useState(q);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(() => Boolean(minRating));
  const [categories, setCategories] = useState([]);
  const [areas, setAreas] = useState([]);
  const [result, setResult] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const searchRequestIdRef = useRef(0);
  const searchAbortRef = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    setInput(q);
  }, [q]);

  useEffect(() => {
    if (minRating) {
      setMoreFiltersOpen(true);
    }
  }, [minRating]);

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getAreas()])
      .then(([cats, areaRows]) => {
        if (!active) return;
        setCategories(cats);
        setAreas(areaRows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const updateParam = useCallback(
    (updates) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, val] of Object.entries(updates)) {
          if (!val) next.delete(key);
          else next.set(key, String(val));
        }
        if (!("page" in updates)) next.delete("page");
        return next;
      });
    },
    [setSearchParams]
  );

  const runSearch = useCallback(async () => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const requestId = ++searchRequestIdRef.current;

    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (q) params.search = q;
      if (category) params.category = category;
      if (area) params.area = area;
      if (minRating) params.min_rating = minRating;
      if (sort) params.sort = sort;
      const data = await getItems(params, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
      setResult(data);
    } catch (err) {
      if (
        controller.signal.aborted ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        requestId !== searchRequestIdRef.current
      ) {
        return;
      }
      setError(extractApiError(err, tRef.current("errors.searchFailed")).message);
    } finally {
      if (!controller.signal.aborted && requestId === searchRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [area, category, minRating, page, q, sort]);

  useEffect(() => {
    runSearch();
    return () => {
      searchAbortRef.current?.abort();
    };
  }, [runSearch]);

  const handleItemRated = useCallback((itemId, res) => {
    setResult((prev) => ({
      ...prev,
      results: prev.results.map((item) => (item.id === itemId ? { ...item, ...res } : item)),
    }));
  }, []);

  const selectableAreas = useMemo(() => {
    const regions = areas.filter((a) => a.type === "city" || a.type === "district");
    const base = (regions.length > 0 ? regions : areas).slice().sort((a, b) => {
      const orderDiff = (AREA_TYPE_ORDER[a.type] ?? 1) - (AREA_TYPE_ORDER[b.type] ?? 1);
      if (orderDiff !== 0) return orderDiff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    if (area && !base.some((a) => String(a.id) === String(area))) {
      const current = areas.find((a) => String(a.id) === String(area));
      if (current) return [...base, current];
    }
    return base;
  }, [areas, area]);

  const hasFilters = Boolean(q || category || area || minRating || sort);
  const advancedFilterCount = Number(Boolean(minRating));
  const selectedCategoryObj = category
    ? categories.find((c) => String(c.id) === String(category))
    : null;
  const selectedAreaObj = area ? areas.find((a) => String(a.id) === String(area)) : null;

  const activeFilterChips = [
    q && {
      key: "q",
      label: `${t("browse.searchLabel")}: "${q}"`,
      onRemove: () => {
        setInput("");
        updateParam({ q: "" });
      },
    },
    category && {
      key: "category",
      label: `${t("browse.categoryLabel")}: ${selectedCategoryObj ? pickName(selectedCategoryObj, "name_en", "name_km") : category}`,
      onRemove: () => updateParam({ category: "" }),
    },
    area && {
      key: "area",
      label: `${t("browse.areaLabel")}: ${selectedAreaObj?.name || area}`,
      onRemove: () => updateParam({ area: "" }),
    },
    minRating && {
      key: "minRating",
      label: `${t("browse.ratingLabel")}: ${minRating === "4" ? t("browse.minRating4") : minRating === "3" ? t("browse.minRating3") : `${minRating}★`}`,
      onRemove: () => updateParam({ min_rating: "" }),
    },
  ].filter(Boolean);

  const allResultsLackReliablePrices =
    !loading &&
    !error &&
    result.results.length > 0 &&
    result.results.every((item) => !item.reliable);

  const handleSubmit = (e) => {
    e.preventDefault();
    updateParam({ q: input.trim() });
  };

  const handleReset = () => {
    setInput("");
    setSearchParams({});
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {q ? t("search.resultsFor", { query: q }) : t("search.title")}
        </h1>
      </div>

      <Card className="rounded-xl border-border/80 p-4 sm:p-5 shadow-xs">
        <form onSubmit={handleSubmit} role="search" className="space-y-3.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search
                size={18}
                strokeWidth={2}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="s-query"
                type="search"
                className="h-10 bg-muted/30 pl-9 pr-9 focus-visible:bg-background [&::-webkit-search-cancel-button]:hidden"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("search.placeholder")}
                aria-label={t("browse.searchLabel")}
              />
              {input && (
                <button
                  type="button"
                  onClick={() => {
                    setInput("");
                    updateParam({ q: "" });
                  }}
                  aria-label={t("browse.clearSearch")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>
            <Button type="submit" variant="brand" className="h-10 w-full shrink-0 sm:w-auto">
              <Search size={16} strokeWidth={2} /> {t("common.search")}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="s-cat" className="text-xs font-medium text-muted-foreground">
                {t("browse.categoryLabel")}
              </Label>
              <Select
                id="s-cat"
                className="h-10 min-w-0"
                value={category}
                onChange={(e) => updateParam({ category: e.target.value })}
              >
                <option value="">{t("browse.allCategories")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {pickName(c, "name_en", "name_km")}
                  </option>
                ))}
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="s-area" className="text-xs font-medium text-muted-foreground">
                {t("browse.areaLabel")}
              </Label>
              <Select
                id="s-area"
                className="h-10 min-w-0"
                value={area}
                onChange={(e) => updateParam({ area: e.target.value })}
              >
                <option value="">{t("browse.allAreas")}</option>
                {selectableAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="col-span-2 lg:col-span-1">
              <Button
                type="button"
                variant={moreFiltersOpen || advancedFilterCount > 0 ? "secondary" : "outline"}
                className="h-10 w-full justify-between gap-2 lg:w-auto lg:justify-center"
                aria-expanded={moreFiltersOpen}
                aria-controls="search-more-filters"
                onClick={() => setMoreFiltersOpen((open) => !open)}
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal size={15} strokeWidth={2} />
                  <span>{t("browse.moreFilters")}</span>
                  {advancedFilterCount > 0 && (
                    <Badge
                      variant="default"
                      className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[11px]"
                    >
                      {advancedFilterCount}
                    </Badge>
                  )}
                </span>
                <ChevronDown
                  size={15}
                  strokeWidth={2}
                  className={cn(
                    "text-muted-foreground transition-transform duration-200",
                    moreFiltersOpen && "rotate-180"
                  )}
                />
              </Button>
            </div>
          </div>

          {moreFiltersOpen && (
            <div id="search-more-filters" className="border-t border-border/70 pt-3.5">
              <div className="max-w-xs space-y-1.5">
                <Label htmlFor="s-rating" className="text-xs font-medium text-muted-foreground">
                  {t("browse.ratingLabel")}
                </Label>
                <Select
                  id="s-rating"
                  className="h-10 min-w-0"
                  value={minRating}
                  onChange={(e) => updateParam({ min_rating: e.target.value })}
                >
                  <option value="">{t("browse.anyRating")}</option>
                  <option value="4">{t("browse.minRating4")}</option>
                  <option value="3">{t("browse.minRating3")}</option>
                </Select>
              </div>
            </div>
          )}
        </form>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {!loading && !error && (
            <p className="text-sm text-muted-foreground">
              {t("search.resultsCount", { count: result.count })}
            </p>
          )}
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={handleReset}
            >
              <RotateCcw size={14} strokeWidth={2} /> {t("common.resetFilters")}
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:justify-end">
          <Label htmlFor="s-sort" className="shrink-0 text-xs font-medium text-muted-foreground">
            {t("browse.sortLabel")}
          </Label>
          <Select
            id="s-sort"
            className="h-9 min-w-0 flex-1 sm:w-48 sm:flex-none"
            value={sort}
            onChange={(e) => updateParam({ sort: e.target.value })}
          >
            <option value="">{t("browse.sortName")}</option>
            <option value="popular">{t("browse.sortPopular")}</option>
            <option value="top_rated">{t("browse.sortTopRated")}</option>
            <option value="price_asc">{t("browse.sortPriceAsc")}</option>
            <option value="price_desc">{t("browse.sortPriceDesc")}</option>
          </Select>
        </div>
      </div>

      {activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label={t("browse.activeFiltersLabel")}>
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={t("browse.removeFilterAria", { filter: chip.label })}
              className="inline-flex max-w-full min-h-8 items-center gap-1.5 rounded-full border border-border bg-secondary/70 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <span className="truncate">{chip.label}</span>
              <X size={13} strokeWidth={2} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {loading && <LoadingState message={t("search.searching")} />}
      {error && <ErrorAlert message={error} onRetry={runSearch} />}

      {!loading && !error && result.results.length === 0 && (
        <EmptyState
          title={t("search.emptyTitle")}
          description={t("search.emptyDesc")}
          action={
            <>
              {hasFilters && (
                <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                  <RotateCcw size={15} strokeWidth={2} /> {t("browse.clearAllFilters")}
                </Button>
              )}
              <Button size="sm" variant="brand" asChild>
                <Link to="/submit">{t("search.submitNewPrice")}</Link>
              </Button>
            </>
          }
        />
      )}

      {allResultsLackReliablePrices && (
        <Alert variant="info">
          <Info size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span>{t("browse.noReliablePricesBanner")}</span>
            <Button size="sm" variant="outline" className="bg-background" asChild>
              <Link to="/submit">{t("search.submitNewPrice")}</Link>
            </Button>
          </div>
        </Alert>
      )}

      {!loading && !error && result.results.length > 0 && (
        <>
          <div className="grid items-start gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {result.results.map((item) => (
              <ItemCard key={item.id} item={item} onRated={handleItemRated} />
            ))}
          </div>

          {(result.previous || result.next) && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button variant="outline" size="sm" disabled={!result.previous} onClick={() => updateParam({ page: page - 1 })}>
                <ChevronLeft size={16} strokeWidth={2} /> {t("common.previous")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("common.page")} {page}</span>
              <Button variant="outline" size="sm" disabled={!result.next} onClick={() => updateParam({ page: page + 1 })}>
                {t("common.next")} <ChevronRight size={16} strokeWidth={2} />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
