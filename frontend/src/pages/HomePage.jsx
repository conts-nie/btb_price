import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Banknote,
  Car,
  Info,
  MapPin,
  Package,
  PlusCircle,
  Scissors,
  Search,
  ShoppingBasket,
  Tag,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { getHomeSummary } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/hooks/useLanguage";
import { daysSinceDate, formatDate, formatFreshnessAge, formatRiel } from "@/utils/format";

const CATEGORY_ICONS = {
  Food: Utensils,
  Transport: Car,
  Groceries: ShoppingBasket,
  Services: Scissors,
};

const QUICK_SEARCH_KEYS = [
  { key: "friedRice", query: "Fried rice" },
  { key: "icedCoffee", query: "Iced coffee" },
  { key: "tukTuk", query: "Tuk-tuk" },
];

export function HomePage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bannerIndex, setBannerIndex] = useState(0);
  const [searchText, setSearchText] = useState("");

  const loadHome = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getHomeSummary());
    } catch (err) {
      setError(extractApiError(err, t("errors.loadHome")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const trimmed = searchText.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/browse");
  };

  const handleItemRated = (itemId, res) => {
    setData((prev) => {
      if (!prev) return prev;
      const patchList = (list = []) =>
        list.map((item) => (item.id === itemId ? { ...item, ...res } : item));
      return {
        ...prev,
        popular_items: patchList(prev.popular_items),
        top_rated_items: patchList(prev.top_rated_items),
      };
    });
  };

  const banners = data?.banners || [];
  const activeBanner = banners[bannerIndex] || null;

  const statItems = [
    { key: "prices", label: t("home.stats.verifiedPrices"), value: data?.stats?.prices ?? "—", icon: Banknote },
    { key: "items", label: t("home.stats.trackedItems"), value: data?.stats?.items ?? "—", icon: Package },
    { key: "places", label: t("home.stats.localPlaces"), value: data?.stats?.places ?? "—", icon: MapPin },
    { key: "contributors", label: t("home.stats.contributors"), value: data?.stats?.contributors ?? "—", icon: Users },
  ];

  const verdictGuideItems = [
    { key: "cheap", titleKey: "home.verdictGuide.cheapDesc" },
    { key: "normal", titleKey: "home.verdictGuide.normalDesc" },
    { key: "overpriced", titleKey: "home.verdictGuide.overpricedDesc" },
  ];

  return (
    <div className="space-y-8 sm:space-y-10">
      <Card className="overflow-hidden border-border bg-zinc-950 text-zinc-50">
        <div className="grid gap-6 p-5 sm:gap-8 sm:p-8 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div className="min-w-0 space-y-4">
            <Badge className="bg-brand/20 text-brand border-brand/30">
              {t("common.battambangCambodia")}
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
              {t("home.heroTitle")}
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              {t("home.heroSubtitle")}
            </p>

            <form
              onSubmit={handleHeroSearch}
              role="search"
              aria-label={t("nav.searchAriaLabel")}
              className="space-y-2.5 pt-1"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <label htmlFor="hero-price-search" className="sr-only">
                    {t("home.heroSearchLabel")}
                  </label>
                  <Search
                    size={18}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
                  />
                  <Input
                    id="hero-price-search"
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={t("home.heroSearchPlaceholder")}
                    className="h-11 border-zinc-700 bg-zinc-900 pl-10 pr-9 text-base text-zinc-50 placeholder:text-zinc-400 focus-visible:ring-brand sm:text-sm [&::-webkit-search-cancel-button]:hidden"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText("")}
                      aria-label={t("browse.clearSearch")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-zinc-400 transition-colors hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      <X size={15} strokeWidth={2} />
                    </button>
                  )}
                </div>
                <Button type="submit" variant="brand" size="lg" className="h-11 w-full shrink-0 px-6 sm:w-auto">
                  <Search size={18} strokeWidth={2} /> {t("common.search")}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                <span>{t("home.quickSearchesLabel")}</span>
                {QUICK_SEARCH_KEYS.map(({ key, query }) => (
                  <Link
                    key={key}
                    to={`/search?q=${encodeURIComponent(query)}`}
                    className="inline-flex min-h-7 items-center rounded-full border border-zinc-800 bg-zinc-900/90 px-2.5 py-0.5 text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {t(`home.quickSearches.${key}`)}
                  </Link>
                ))}
              </div>
            </form>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button variant="secondary" size="sm" className="min-h-9" asChild>
                <Link to="/browse">
                  {t("home.browseAllPrices")} <ArrowRight size={16} strokeWidth={2} />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-9 border-zinc-700 bg-transparent text-zinc-100 hover:bg-zinc-900 hover:text-white"
                asChild
              >
                <Link to="/submit">
                  <PlusCircle size={16} strokeWidth={2} /> {t("home.reportPrice")}
                </Link>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {statItems.map(({ key, label, value, icon: Icon }) => (
              <div
                key={key}
                className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-3.5 sm:p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xl font-bold tabular-nums text-brand sm:text-2xl">{value}</strong>
                  <Icon size={22} strokeWidth={2} className="shrink-0 text-zinc-400" aria-hidden="true" />
                </div>
                <span className="mt-1 block text-xs leading-snug text-zinc-300">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <section aria-labelledby="price-guide-heading">
        <Card className="border-border/80 bg-muted/25 p-4 sm:p-5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 id="price-guide-heading" className="text-base font-semibold tracking-tight text-foreground">
              {t("home.verdictGuide.title")}
            </h2>
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info size={13} strokeWidth={2} className="shrink-0" aria-hidden="true" />
              <span>{t("home.verdictGuide.basisNote")}</span>
            </p>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {verdictGuideItems.map(({ key, titleKey }) => (
              <div
                key={key}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-border/70 bg-background p-3"
              >
                <StatusBadge value={key} />
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {t(titleKey)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {loading && <LoadingState message={t("home.loadingLive")} />}
      {error && <ErrorAlert message={error} onRetry={loadHome} />}

      {!loading && data && (
        <>
          {activeBanner && (
            <Card className="overflow-hidden">
              <div className={activeBanner.image_url ? "grid sm:grid-cols-2 items-center" : ""}>
                {activeBanner.image_url && (
                  <img
                    src={activeBanner.image_url}
                    alt={activeBanner.title}
                    className="h-56 w-full object-cover sm:h-64"
                  />
                )}
                <CardContent className="p-6 space-y-3">
                  <h2 className="text-xl font-bold tracking-tight">{activeBanner.title}</h2>
                  {activeBanner.subtitle && (
                    <p className="text-sm text-muted-foreground">{activeBanner.subtitle}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {activeBanner.link_url && (
                      activeBanner.link_url.startsWith("/") ? (
                        <Button size="sm" asChild>
                          <Link to={activeBanner.link_url}>
                            {activeBanner.button_text || t("home.bannerExplore")}
                          </Link>
                        </Button>
                      ) : (
                        <Button size="sm" asChild>
                          <a href={activeBanner.link_url} target="_blank" rel="noreferrer">
                            {activeBanner.button_text || t("home.bannerLearnMore")}
                          </a>
                        </Button>
                      )
                    )}
                    {banners.length > 1 && (
                      <div className="flex gap-1.5">
                        {banners.map((b, idx) => (
                          <Button
                            key={b.id}
                            variant={idx === bannerIndex ? "default" : "outline"}
                            size="sm"
                            onClick={() => setBannerIndex(idx)}
                            aria-label={t("home.bannerAria", { number: idx + 1 })}
                          >
                            {idx + 1}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </div>
            </Card>
          )}

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight">{t("home.categoriesTitle")}</h2>
                <p className="text-sm text-muted-foreground">{t("home.categoriesSubtitle")}</p>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/browse">
                  {t("home.viewAll")} <ArrowRight size={16} strokeWidth={2} />
                </Link>
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {(data.categories || []).map((cat) => {
                const CatIcon = CATEGORY_ICONS[cat.name_en] || Tag;
                return (
                  <Link
                    key={cat.id}
                    to={`/browse?category=${cat.id}`}
                    className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Card className="h-full p-4 transition-all hover:border-zinc-400 hover:shadow-md sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="rounded-lg bg-muted p-2 text-foreground">
                          <CatIcon size={22} strokeWidth={2} aria-hidden="true" />
                        </div>
                        <Badge variant="secondary">
                          {t("home.itemsCount", { count: cat.item_count })}
                        </Badge>
                      </div>
                      <h3 className="mt-3 text-sm font-semibold leading-snug group-hover:underline sm:mt-4 sm:text-base">
                        {pickName(cat, "name_en", "name_km")}
                      </h3>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight">{t("home.popularTitle")}</h2>
                <p className="text-sm text-muted-foreground">{t("home.popularSubtitle")}</p>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/browse?sort=popular">
                  {t("home.browseAll")} <ArrowRight size={16} strokeWidth={2} />
                </Link>
              </Button>
            </div>
            {(data.popular_items || []).length === 0 ? (
              <EmptyState
                title={t("home.noPopularTitle")}
                description={t("home.noPopularDesc")}
                action={
                  <Button size="sm" variant="brand" asChild>
                    <Link to="/submit">{t("home.reportPrice")}</Link>
                  </Button>
                }
              />
            ) : (
              <div className="grid items-start gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {(data.popular_items || []).map((item) => (
                  <ItemCard key={item.id} item={item} onRated={handleItemRated} />
                ))}
              </div>
            )}
          </section>

          {(data.top_rated_items || []).length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold tracking-tight">{t("home.topRatedTitle")}</h2>
                  <p className="text-sm text-muted-foreground">{t("home.topRatedSubtitle")}</p>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/browse?sort=top_rated&min_rating=4">
                    {t("home.viewAll")} <ArrowRight size={16} strokeWidth={2} />
                  </Link>
                </Button>
              </div>
              <div className="grid items-start gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {data.top_rated_items.map((item) => (
                  <ItemCard key={item.id} item={item} onRated={handleItemRated} />
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight">{t("home.latestTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("home.latestSubtitle")}</p>
            </div>
            {(data.latest_prices || []).length === 0 ? (
              <EmptyState
                title={t("home.noLatestTitle")}
                description={t("home.noLatestDesc")}
                action={
                  <Button size="sm" variant="brand" asChild>
                    <Link to="/submit">{t("home.reportPrice")}</Link>
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {(data.latest_prices || []).map((row) => {
                  const ageDays = daysSinceDate(row.price_date);
                  const ageText = ageDays !== null ? formatFreshnessAge(ageDays, t) : "";
                  return (
                    <Link
                      key={row.id}
                      to={`/items/${row.item}`}
                      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Card className="h-full p-4 transition-all hover:border-zinc-400 hover:shadow-md">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="secondary">{pickName(row, "category_name", "category_name_km")}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {ageText ? `${ageText} · ${formatDate(row.price_date)}` : formatDate(row.price_date)}
                          </span>
                        </div>
                        <h3 className="mt-3 text-base font-semibold leading-snug group-hover:underline">
                          {pickName(row, "item_name", "item_name_km")}
                        </h3>
                        <div className="mt-1 text-lg font-bold tabular-nums">{formatRiel(row.price_riel)}</div>
                        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPin size={15} strokeWidth={2} className="shrink-0" aria-hidden="true" />
                          <span className="truncate">{row.location_name}</span>
                        </div>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
