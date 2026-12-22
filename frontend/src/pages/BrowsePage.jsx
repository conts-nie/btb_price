import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { getAreas, getCategories, getItems, getLocations } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";

const AREA_TYPE_ORDER = {
  city: 0,
  district: 1,
  market_area: 2,
};

export function BrowsePage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get("category") || "";
  const area = searchParams.get("area") || "";
  const location = searchParams.get("location") || "";
  const minRating = searchParams.get("min_rating") || "";
  const sort = searchParams.get("sort") || "";
  const page = Number(searchParams.get("page") || "1") || 1;
  const searchQuery = searchParams.get("search") || "";

  const [searchInput, setSearchInput] = useState(searchQuery);
  const debouncedSearch = useDebounce(searchInput, 300);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(() => Boolean(location || minRating));

  const [categories, setCategories] = useState([]);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [result, setResult] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const itemsRequestIdRef = useRef(0);
  const itemsAbortRef = useRef(null);
  const locationsRequestIdRef = useRef(0);
  const locationRef = useRef(location);
  locationRef.current = location;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (location || minRating) {
      setMoreFiltersOpen(true);
    }
  }, [location, minRating]);

  const updateParam = useCallback(
    (updates) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, val] of Object.entries(updates)) {
          if (val === "" || val === null || val === undefined) next.delete(key);
          else next.set(key, String(val));
        }
        if (!("page" in updates)) next.delete("page");
        return next;
      });
    },
    [setSearchParams]
  );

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

  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++locationsRequestIdRef.current;
    setLocationsLoading(true);

    getLocations(area ? { area } : {}, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted || requestId !== locationsRequestIdRef.current) return;
        setLocations(rows);
        setLocationsLoading(false);
        if (
          area &&
          locationRef.current &&
          !rows.some((loc) => String(loc.id) === String(locationRef.current))
        ) {
          updateParam({ location: "" });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err?.code === "ERR_CANCELED" ||
          err?.name === "CanceledError" ||
          requestId !== locationsRequestIdRef.current
        ) {
          return;
        }
        setLocations([]);
        setLocationsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [area, updateParam]);

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed !== searchQuery) {
      updateParam({ search: trimmed });
    }
  }, [debouncedSearch, searchQuery, updateParam]);

  const fetchItems = useCallback(async () => {
    itemsAbortRef.current?.abort();
    const controller = new AbortController();
    itemsAbortRef.current = controller;
    const requestId = ++itemsRequestIdRef.current;

    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (category) params.category = category;
      if (area) params.area = area;
      if (location) params.location = location;
      if (minRating) params.min_rating = minRating;
      if (sort) params.sort = sort;
      if (searchQuery) params.search = searchQuery;

      const data = await getItems(params, { signal: controller.signal });
      if (controller.signal.aborted || requestId !== itemsRequestIdRef.current) return;
      setResult(data);
    } catch (err) {
      if (
        controller.signal.aborted ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        requestId !== itemsRequestIdRef.current
      ) {
        return;
      }
      setError(extractApiError(err, tRef.current("errors.loadItems")).message);
    } finally {
      if (!controller.signal.aborted && requestId === itemsRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [area, category, location, minRating, page, searchQuery, sort]);

  useEffect(() => {
    fetchItems();
    return () => {
      itemsAbortRef.current?.abort();
    };
  }, [fetchItems]);

  const handleItemRated = useCallback((itemId, res) => {
    setResult((prev) => ({
      ...prev,
      results: prev.results.map((item) => (item.id === itemId ? { ...item, ...res } : item)),
    }));
  }, []);

  const areaById = useMemo(
    () => new Map(areas.map((row) => [String(row.id), row])),
    [areas]
  );

  // Keep Area focused on city/district regions (never treating individual markets as districts)
  // while falling back gracefully when area rows are untyped or linked via an existing URL param.
  const selectableAreas = useMemo(() => {
    const regions = areas.filter((a) => a.type === "city" || a.type === "district");
    const base = (regions.length > 0 ? regions : areas).slice().sort((a, b) => {
      const orderDiff = (AREA_TYPE_ORDER[a.type] ?? 1) - (AREA_TYPE_ORDER[b.type] ?? 1);
      if (orderDiff !== 0) return orderDiff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    if (area && !base.some((a) => String(a.id) === String(area))) {
      const current = areaById.get(String(area));
      if (current) return [...base, current];
    }
    return base;
  }, [areas, area, areaById]);

  const selectedAreaName = area ? areaById.get(String(area))?.name || "" : "";

  const groupedLocations = useMemo(() => {
    if (area) return null;
    const groups = new Map();
    for (const loc of locations) {
      const parentArea = areaById.get(String(loc.area));
      let key;
      let label;
      let order;
      if (parentArea?.type === "market_area") {
        key = "__other_places__";
        label = t("browse.otherPlacesGroup");
        order = 2;
      } else if (parentArea || loc.area_name) {
        key = parentArea ? `area:${parentArea.id}` : `name:${loc.area_name}`;
        label = parentArea?.name || loc.area_name;
        order = AREA_TYPE_ORDER[parentArea?.type] ?? 1;
      } else {
        key = "__ungrouped__";
        label = "";
        order = 3;
      }
      if (!groups.has(key)) {
        groups.set(key, { key, label, order, items: [] });
      }
      groups.get(key).items.push(loc);
    }
    const list = Array.from(groups.values()).sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label);
    });
    if (list.length <= 1 || list.every((g) => !g.label)) return null;
    return list;
  }, [area, areaById, locations, t]);

  const handleAreaChange = useCallback(
    (nextArea) => {
      if (!nextArea) {
        // Selecting "All areas" browses across all areas without being locked to one location.
        updateParam({ area: "", location: "" });
        return;
      }
      const currentLocation = locations.find((loc) => String(loc.id) === String(location));
      const keepLocation = Boolean(
        location && currentLocation && String(currentLocation.area) === String(nextArea)
      );
      updateParam(keepLocation ? { area: nextArea } : { area: nextArea, location: "" });
    },
    [location, locations, updateParam]
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput("");
    setSearchParams({});
  }, [setSearchParams]);

  const advancedFilterCount = Number(Boolean(location)) + Number(Boolean(minRating));
  const hasFilters = Boolean(category || area || location || minRating || sort || searchInput);
  const selectedCategoryObj = category
    ? categories.find((c) => String(c.id) === String(category))
    : null;
  const selectedLocationObj = location
    ? locations.find((l) => String(l.id) === String(location))
    : null;
  const activeFilterChips = [
    searchQuery && {
      key: "search",
      label: `${t("browse.searchLabel")}: "${searchQuery}"`,
      onRemove: () => {
        setSearchInput("");
        updateParam({ search: "" });
      },
    },
    category && {
      key: "category",
      label: `${t("browse.categoryLabel")}: ${selectedCategoryObj ? pickName(selectedCategoryObj, "name_en", "name_km") : category}`,
      onRemove: () => updateParam({ category: "" }),
    },
    area && {
      key: "area",
      label: `${t("browse.areaLabel")}: ${selectedAreaName || area}`,
      onRemove: () => handleAreaChange(""),
    },
    location && {
      key: "location",
      label: `${t("browse.locationLabel")}: ${selectedLocationObj?.name || location}`,
      onRemove: () => updateParam({ location: "" }),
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
  const locationPlaceholder = area
    ? !locationsLoading && locations.length === 0 && selectedAreaName
      ? t("browse.noLocationsInArea", { area: selectedAreaName })
      : selectedAreaName
        ? t("browse.allLocationsInArea", { area: selectedAreaName })
        : t("browse.allPlaces")
    : t("browse.allPlaces");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("browse.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("browse.subtitle")}</p>
        </div>
        <Button size="sm" asChild>
          <Link to="/submit">
            <Plus size={16} strokeWidth={2} /> {t("browse.submitPrice")}
          </Link>
        </Button>
      </div>

      <Card className="rounded-xl border-border/80 p-4 sm:p-5 shadow-xs">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] lg:items-end">
          <div className="col-span-2 min-w-0 space-y-1.5 lg:col-span-1">
            <Label htmlFor="b-search" className="text-xs font-medium text-muted-foreground">
              {t("browse.searchLabel")}
            </Label>
            <div className="relative">
              <Search
                size={16}
                strokeWidth={2}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="b-search"
                type="search"
                className="h-10 bg-muted/30 pl-9 pr-9 transition-colors focus-visible:bg-background [&::-webkit-search-cancel-button]:hidden"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t("browse.searchPlaceholder")}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    updateParam({ search: "" });
                  }}
                  aria-label={t("browse.clearSearch")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>
          </div>

          <div className="col-span-1 min-w-0 space-y-1.5">
            <Label htmlFor="b-cat" className="text-xs font-medium text-muted-foreground">
              {t("browse.categoryLabel")}
            </Label>
            <Select
              id="b-cat"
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

          <div className="col-span-1 min-w-0 space-y-1.5">
            <Label htmlFor="b-area" className="text-xs font-medium text-muted-foreground">
              {t("browse.areaLabel")}
            </Label>
            <Select
              id="b-area"
              className="h-10 min-w-0"
              value={area}
              onChange={(e) => handleAreaChange(e.target.value)}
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
              aria-controls="browse-more-filters"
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
          <div
            id="browse-more-filters"
            className="mt-4 border-t border-border/70 pt-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="b-loc" className="text-xs font-medium text-muted-foreground">
                  {t("browse.locationLabel")}
                </Label>
                <Select
                  id="b-loc"
                  className="h-10 min-w-0"
                  value={location}
                  disabled={Boolean(area) && !locationsLoading && locations.length === 0}
                  onChange={(e) => updateParam({ location: e.target.value })}
                >
                  <option value="">{locationPlaceholder}</option>
                  {groupedLocations
                    ? groupedLocations.map((group) => (
                        <optgroup key={group.key} label={group.label}>
                          {group.items.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.name}
                            </option>
                          ))}
                        </optgroup>
                      ))
                    : locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="b-rating" className="text-xs font-medium text-muted-foreground">
                  {t("browse.ratingLabel")}
                </Label>
                <Select
                  id="b-rating"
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
          </div>
        )}
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {!loading && !error && (
            <p className="text-sm text-muted-foreground">
              {t("browse.itemsFound", { count: result.count })}
            </p>
          )}
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={handleResetFilters}
            >
              <RotateCcw size={14} strokeWidth={2} /> {t("common.resetFilters")}
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:justify-end">
          <Label htmlFor="b-sort" className="shrink-0 text-xs font-medium text-muted-foreground">
            {t("browse.sortLabel")}
          </Label>
          <Select
            id="b-sort"
            className="h-9 min-w-0 flex-1 sm:w-48 sm:flex-none"
            value={sort}
            onChange={(e) => updateParam({ sort: e.target.value })}
          >
            <option value="">{t("browse.sortName")}</option>
            <option value="popular">{t("browse.sortPopular")}</option>
            <option value="top_rated">{t("browse.sortTopRated")}</option>
            <option value="latest">{t("browse.sortLatest")}</option>
            <option value="price_asc">{t("browse.sortPriceAsc")}</option>
            <option value="price_desc">{t("browse.sortPriceDesc")}</option>
          </Select>
        </div>
      </div>

      {activeFilterChips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          aria-label={t("browse.activeFiltersLabel")}
        >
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

      {loading && <LoadingState message={t("browse.loading")} />}
      {error && <ErrorAlert message={error} onRetry={fetchItems} />}

      {!loading && !error && result.results.length === 0 && (
        <EmptyState
          title={t("browse.emptyTitle")}
          description={hasFilters ? t("browse.emptyFilteredDesc") : t("browse.emptyDesc")}
          action={
            <>
              {hasFilters && (
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  <RotateCcw size={15} strokeWidth={2} /> {t("browse.clearAllFilters")}
                </Button>
              )}
              <Button size="sm" variant="brand" asChild>
                <Link to="/submit">{t("browse.submitPrice")}</Link>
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
              <Link to="/submit">{t("browse.submitPrice")}</Link>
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
              <span className="text-xs text-muted-foreground">
                {t("browse.pageMeta", { page, count: result.count })}
              </span>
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
