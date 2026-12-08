import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Plus, RotateCcw, Search } from "lucide-react";
import { getAreas, getCategories, getItems, getLocations } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useDebounce } from "@/hooks/useDebounce";
import { useLanguage } from "@/hooks/useLanguage";

export function BrowsePage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get("category") || "";
  const area = searchParams.get("area") || "";
  const location = searchParams.get("location") || "";
  const sort = searchParams.get("sort") || "";
  const page = Number(searchParams.get("page") || "1") || 1;
  const initialSearch = searchParams.get("search") || "";

  const [searchInput, setSearchInput] = useState(initialSearch);
  const debouncedSearch = useDebounce(searchInput, 300);

  const [categories, setCategories] = useState([]);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [result, setResult] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSearchInput(searchParams.get("search") || "");
  }, [searchParams]);

  useEffect(() => {
    Promise.all([getCategories(), getAreas()])
      .then(([cats, areaRows]) => {
        setCategories(cats);
        setAreas(areaRows);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    getLocations(area ? { area } : {})
      .then(setLocations)
      .catch(() => setLocations([]));
  }, [area]);

  const updateParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (val === "" || val === null || val === undefined) next.delete(key);
      else next.set(key, String(val));
    }
    if (!("page" in updates)) next.delete("page");
    setSearchParams(next);
  };

  useEffect(() => {
    const current = searchParams.get("search") || "";
    if (debouncedSearch.trim() !== current) {
      updateParam({ search: debouncedSearch.trim() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const fetchItems = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (category) params.category = category;
      if (area) params.area = area;
      if (location) params.location = location;
      if (sort) params.sort = sort;
      const q = searchParams.get("search") || "";
      if (q) params.search = q;
      setResult(await getItems(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.loadItems")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, area, location, sort, page, searchParams.get("search")]);

  const hasFilters = Boolean(category || area || location || sort || searchInput);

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

      <Card className="p-4 sm:p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="b-search">{t("browse.searchLabel")}</Label>
            <div className="relative">
              <Search size={16} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="b-search"
                type="search"
                className="pl-9"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t("browse.searchPlaceholder")}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="b-cat">{t("browse.categoryLabel")}</Label>
            <Select id="b-cat" value={category} onChange={(e) => updateParam({ category: e.target.value })}>
              <option value="">{t("browse.allCategories")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{pickName(c, "name_en", "name_km")}</option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="b-area">{t("browse.areaLabel")}</Label>
            <Select id="b-area" value={area} onChange={(e) => updateParam({ area: e.target.value, location: "" })}>
              <option value="">{t("browse.allAreas")}</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="b-loc">{t("browse.locationLabel")}</Label>
            <Select id="b-loc" value={location} onChange={(e) => updateParam({ location: e.target.value })}>
              <option value="">{t("browse.allPlaces")}</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>{loc.name}</option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="b-sort">{t("browse.sortLabel")}</Label>
            <Select id="b-sort" value={sort} onChange={(e) => updateParam({ sort: e.target.value })}>
              <option value="">{t("browse.sortName")}</option>
              <option value="popular">{t("browse.sortPopular")}</option>
              <option value="latest">{t("browse.sortLatest")}</option>
              <option value="price_asc">{t("browse.sortPriceAsc")}</option>
              <option value="price_desc">{t("browse.sortPriceDesc")}</option>
            </Select>
          </div>
        </div>

        {hasFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">
              {t("browse.itemsFound", { count: result.count })}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchInput("");
                setSearchParams({});
              }}
            >
              <RotateCcw size={16} strokeWidth={2} /> {t("common.resetFilters")}
            </Button>
          </div>
        )}
      </Card>

      {loading && <LoadingState message={t("browse.loading")} />}
      {error && <ErrorAlert message={error} onRetry={fetchItems} />}

      {!loading && !error && result.results.length === 0 && (
        <EmptyState
          title={t("browse.emptyTitle")}
          description={t("browse.emptyDesc")}
          action={
            <Button size="sm" asChild>
              <Link to="/submit">{t("browse.submitPrice")}</Link>
            </Button>
          }
        />
      )}

      {!loading && !error && result.results.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {result.results.map((item) => (
              <ItemCard key={item.id} item={item} />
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
