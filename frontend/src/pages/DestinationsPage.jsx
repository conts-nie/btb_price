import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Car, Clock, MapPin, MapPinned, RotateCcw, Search, X } from "lucide-react";
import { getDestinations } from "@/api/bookings";
import { getAreas } from "@/api/catalog";
import { extractApiError } from "@/api/client";
import { EmptyState, ErrorAlert, LoadingState } from "@/components/Feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { useLanguage } from "@/hooks/useLanguage";
import { formatRiel, formatUsdApprox } from "@/utils/format";

export function DestinationsPage() {
  const { t } = useTranslation();
  const { pickName } = useLanguage();

  const [destinations, setDestinations] = useState([]);
  const [areas, setAreas] = useState([]);
  const [area, setArea] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getAreas()
      .then((rows) => setAreas(rows || []))
      .catch(() => {});
  }, []);

  const loadDestinations = useCallback(
    (signal) => {
      setLoading(true);
      setError("");
      const params = {};
      if (area) params.area = area;
      if (search.trim()) params.search = search.trim();
      return getDestinations(params, signal ? { signal } : {})
        .then((rows) => {
          if (!signal?.aborted) {
            setDestinations(Array.isArray(rows) ? rows : rows?.results || []);
          }
        })
        .catch((err) => {
          if (signal?.aborted || err?.code === "ERR_CANCELED") return;
          setError(extractApiError(err, t("bookings.loadDestinationsError")).message);
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [area, search, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDestinations(controller.signal);
    return () => controller.abort();
  }, [loadDestinations]);

  const hasFilters = Boolean(area || search.trim());

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <MapPinned size={26} strokeWidth={2} className="text-amber-600" aria-hidden="true" />
          {t("bookings.destinationsTitle")}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t("bookings.destinationsSubtitle")}
        </p>
      </header>

      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("bookings.searchDestinations")}
                aria-label={t("bookings.searchDestinations")}
                className="h-10 pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label={t("browse.clearSearch")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>
            <Select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              aria-label={t("itemDetail.filterArea")}
              className="h-10 min-w-0"
            >
              <option value="">{t("itemDetail.allBattambang")}</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorAlert message={error} onRetry={() => loadDestinations()} />}

      {loading ? (
        <LoadingState message={t("common.loading")} />
      ) : destinations.length === 0 ? (
        <EmptyState
          title={t("bookings.noDestinationsTitle")}
          description={t("bookings.noDestinationsDesc")}
          action={
            hasFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setArea("");
                }}
              >
                <RotateCcw size={15} strokeWidth={2} /> {t("common.resetFilters")}
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {destinations.map((dest) => {
            const name = pickName(dest, "name_en", "name_km");
            const desc = pickName(dest, "description_en", "description_km");
            return (
              <Card key={dest.id} className="flex flex-col overflow-hidden transition hover:shadow-md">
                <div className="relative aspect-[16/10] bg-muted flex items-center justify-center overflow-hidden">
                  {dest.photo_url ? (
                    <img
                      src={dest.photo_url}
                      alt={name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <MapPinned size={32} className="text-muted-foreground/40" aria-hidden="true" />
                  )}
                </div>
                <CardContent className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dest.area_name && (
                      <Badge variant="secondary">
                        <MapPin size={11} /> {dest.area_name}
                      </Badge>
                    )}
                    <Badge variant="outline">
                      <Car size={11} /> {t("bookings.driversCount", { count: dest.driver_count ?? 0 })}
                    </Badge>
                  </div>

                  <h2 className="text-lg font-semibold leading-snug text-foreground">{name}</h2>
                  {desc && (
                    <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">{desc}</p>
                  )}

                  <div className="mt-auto space-y-3 border-t border-border pt-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={13} /> ~{dest.estimated_duration_minutes} min
                      </span>
                      {dest.suggested_fare_riel && (
                        <span className="font-semibold text-foreground tabular-nums">
                          {t("bookings.guideFare")}: {formatRiel(dest.suggested_fare_riel)}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({formatUsdApprox(dest.suggested_fare_riel)})
                          </span>
                        </span>
                      )}
                    </div>
                    <Button asChild variant="brand" size="sm" className="w-full">
                      <Link to={`/destinations/${dest.id}`}>
                        {t("bookings.viewDriversBtn")} <ArrowRight size={15} />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
