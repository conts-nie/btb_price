import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getAreas, getCategories, getItems } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useLanguage } from "@/hooks/useLanguage";

export function SearchPage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get("q") || "";
  const category = searchParams.get("category") || "";
  const area = searchParams.get("area") || "";
  const sort = searchParams.get("sort") || "";
  const page = Number(searchParams.get("page") || "1") || 1;

  const [input, setInput] = useState(q);
  const [categories, setCategories] = useState([]);
  const [areas, setAreas] = useState([]);
  const [result, setResult] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setInput(q);
  }, [q]);

  useEffect(() => {
    Promise.all([getCategories(), getAreas()])
      .then(([cats, areaRows]) => {
        setCategories(cats);
        setAreas(areaRows);
      })
      .catch(() => {});
  }, []);

  const updateParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (!val) next.delete(key);
      else next.set(key, String(val));
    }
    if (!("page" in updates)) next.delete("page");
    setSearchParams(next);
  };

  const runSearch = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (q) params.search = q;
      if (category) params.category = category;
      if (area) params.area = area;
      if (sort) params.sort = sort;
      setResult(await getItems(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.searchFailed")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category, area, sort, page]);

  const handleSubmit = (e) => {
    e.preventDefault();
    updateParam({ q: input.trim() });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {q ? t("search.resultsFor", { query: q }) : t("search.title")}
        </h1>
        {!loading && (
          <p className="mt-1 text-sm text-muted-foreground">
            {t("search.resultsCount", { count: result.count })}
          </p>
        )}
      </div>

      <Card className="p-4 sm:p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={18} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                className="pl-9"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("search.placeholder")}
              />
            </div>
            <Button type="submit">
              <Search size={18} strokeWidth={2} /> {t("common.search")}
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="s-cat">{t("browse.categoryLabel")}</Label>
              <Select id="s-cat" value={category} onChange={(e) => updateParam({ category: e.target.value })}>
                <option value="">{t("browse.allCategories")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{pickName(c, "name_en", "name_km")}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-area">{t("browse.areaLabel")}</Label>
              <Select id="s-area" value={area} onChange={(e) => updateParam({ area: e.target.value })}>
                <option value="">{t("browse.allAreas")}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-sort">{t("browse.sortLabel")}</Label>
              <Select id="s-sort" value={sort} onChange={(e) => updateParam({ sort: e.target.value })}>
                <option value="">{t("browse.sortName")}</option>
                <option value="popular">{t("browse.sortPopular")}</option>
                <option value="price_asc">{t("browse.sortPriceAsc")}</option>
                <option value="price_desc">{t("browse.sortPriceDesc")}</option>
              </Select>
            </div>
          </div>
        </form>
      </Card>

      {loading && <LoadingState message={t("search.searching")} />}
      {error && <ErrorAlert message={error} onRetry={runSearch} />}

      {!loading && !error && result.results.length === 0 && (
        <EmptyState
          title={t("search.emptyTitle")}
          description={t("search.emptyDesc")}
          action={
            <Button size="sm" asChild>
              <Link to="/submit">{t("search.submitNewPrice")}</Link>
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
