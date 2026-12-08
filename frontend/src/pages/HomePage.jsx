import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Banknote,
  Car,
  MapPin,
  Package,
  PlusCircle,
  Scissors,
  Search,
  ShoppingBasket,
  Tag,
  Users,
  Utensils,
} from "lucide-react";
import { getHomeSummary } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { ErrorAlert, LoadingState } from "@/components/Feedback";
import { ItemCard } from "@/components/ItemCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/hooks/useLanguage";
import { formatDate, formatRiel } from "@/utils/format";

const CATEGORY_ICONS = {
  Food: Utensils,
  Transport: Car,
  Groceries: ShoppingBasket,
  Services: Scissors,
};

export function HomePage() {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [bannerIndex, setBannerIndex] = useState(0);
  const navigate = useNavigate();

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

  const banners = data?.banners || [];
  const activeBanner = banners[bannerIndex] || null;

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : "/browse");
  };

  const statItems = [
    { key: "prices", label: t("home.stats.verifiedPrices"), value: data?.stats?.prices ?? "—", icon: Banknote },
    { key: "items", label: t("home.stats.trackedItems"), value: data?.stats?.items ?? "—", icon: Package },
    { key: "places", label: t("home.stats.localPlaces"), value: data?.stats?.places ?? "—", icon: MapPin },
    { key: "contributors", label: t("home.stats.contributors"), value: data?.stats?.contributors ?? "—", icon: Users },
  ];

  return (
    <div className="space-y-10">
      <Card className="overflow-hidden border-border bg-zinc-950 text-zinc-50">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.3fr_1fr] lg:items-center">
          <div className="space-y-4">
            <Badge className="bg-brand/20 text-brand border-brand/30">
              {t("common.battambangCambodia")}
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
              {t("home.heroTitle")}
            </h1>
            <p className="max-w-xl text-sm text-zinc-400 sm:text-base">
              {t("home.heroSubtitle")}
            </p>

            {/* <form onSubmit={handleHeroSearch} className="flex flex-wrap gap-2 pt-1">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={18}
                  strokeWidth={2}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                />
                <Input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={t("home.heroSearchPlaceholder")}
                  aria-label={t("nav.searchAriaLabel")}
                  className="h-10 border-zinc-800 bg-zinc-900 pl-9 text-zinc-50 placeholder:text-zinc-400 focus-visible:ring-brand"
                />
              </div>
              <Button type="submit" variant="brand" size="lg">
                <Search size={18} strokeWidth={2} /> {t("common.search")}
              </Button>
            </form> */}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button variant="secondary" size="sm" asChild>
                <Link to="/browse">
                  {t("home.browseAllPrices")} <ArrowRight size={16} strokeWidth={2} />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-zinc-700 bg-transparent text-zinc-100 hover:bg-zinc-900 hover:text-white"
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
                className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-4"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-2xl font-bold text-brand">{value}</strong>
                  <Icon size={24} strokeWidth={2} className="text-zinc-400" />
                </div>
                <span className="mt-1 block text-xs text-zinc-400">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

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
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {(data.categories || []).map((cat) => {
                const CatIcon = CATEGORY_ICONS[cat.name_en] || Tag;
                return (
                  <Link key={cat.id} to={`/browse?category=${cat.id}`} className="group block">
                    <Card className="p-5 transition-all hover:border-zinc-400 hover:shadow-md">
                      <div className="flex items-center justify-between">
                        <div className="rounded-lg bg-muted p-2 text-foreground">
                          <CatIcon size={24} strokeWidth={2} />
                        </div>
                        <Badge variant="secondary">
                          {t("home.itemsCount", { count: cat.item_count })}
                        </Badge>
                      </div>
                      <h3 className="mt-4 text-base font-semibold group-hover:underline">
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
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {(data.popular_items || []).map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight">{t("home.latestTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("home.latestSubtitle")}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {(data.latest_prices || []).map((row) => (
                <Link key={row.id} to={`/items/${row.item}`} className="group block">
                  <Card className="h-full p-4 transition-all hover:border-zinc-400 hover:shadow-md">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">{pickName(row, "category_name", "category_name_km")}</Badge>
                      <span className="text-xs text-muted-foreground">{formatDate(row.price_date)}</span>
                    </div>
                    <h3 className="mt-3 text-base font-semibold group-hover:underline">
                      {pickName(row, "item_name", "item_name_km")}
                    </h3>
                    <div className="mt-1 text-lg font-bold">{formatRiel(row.price_riel)}</div>
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin size={15} strokeWidth={2} /> {row.location_name}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
