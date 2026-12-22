import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Clock, Package, Star } from "lucide-react";
import { rateItem, removeItemRating } from "@/api/catalog";
import { FreshnessBadge } from "@/components/FreshnessBadge";
import { PriceDescription } from "@/components/PriceDescription";
import { StarRating } from "@/components/StarRating";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import {
  daysSinceDate,
  formatDate,
  formatFreshnessAge,
  formatRiel,
  formatUsdApprox,
} from "@/utils/format";

function buildOptimisticRating(prev, nextStars) {
  const prevCount = prev.rating_count || 0;
  const prevSum = (prev.rating_avg || 0) * prevCount;
  if (nextStars === null) {
    if (prev.my_rating === null || prev.my_rating === undefined) return prev;
    const nextCount = Math.max(0, prevCount - 1);
    const nextAvg =
      nextCount > 0
        ? Math.max(1, Math.min(5, Math.round(((prevSum - prev.my_rating) / nextCount) * 10) / 10))
        : null;
    return {
      rating_avg: nextAvg,
      rating_count: nextCount,
      my_rating: null,
      is_top_rated: nextCount >= 3 && nextAvg !== null && nextAvg >= 4,
    };
  }
  const hasMine = prev.my_rating !== null && prev.my_rating !== undefined;
  const nextCount = hasMine ? Math.max(1, prevCount) : prevCount + 1;
  const nextSum = hasMine ? prevSum - prev.my_rating + nextStars : prevSum + nextStars;
  const nextAvg = Math.max(1, Math.min(5, Math.round((nextSum / nextCount) * 10) / 10));
  return {
    rating_avg: nextAvg,
    rating_count: nextCount,
    my_rating: nextStars,
    is_top_rated: nextCount >= 3 && nextAvg >= 4,
  };
}

export function ItemCard({ item, onRated }) {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [ratingState, setRatingState] = useState({
    rating_avg: item.rating_avg ?? null,
    rating_count: item.rating_count ?? 0,
    my_rating: item.my_rating ?? null,
    is_top_rated: Boolean(item.is_top_rated),
  });
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState("");

  useEffect(() => {
    setRatingState({
      rating_avg: item.rating_avg ?? null,
      rating_count: item.rating_count ?? 0,
      my_rating: item.my_rating ?? null,
      is_top_rated: Boolean(item.is_top_rated),
    });
  }, [item.id, item.rating_avg, item.rating_count, item.my_rating, item.is_top_rated]);

  const handleRate = async (stars) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: location.pathname + location.search } });
      return;
    }
    if (ratingBusy) return;
    const previous = ratingState;
    setRatingError("");
    setRatingState(buildOptimisticRating(previous, stars));
    setRatingBusy(true);
    try {
      const res = await rateItem(item.id, stars);
      setRatingState({
        rating_avg: res.rating_avg,
        rating_count: res.rating_count,
        my_rating: res.my_rating,
        is_top_rated: Boolean(res.is_top_rated),
      });
      onRated?.(item.id, res);
    } catch {
      setRatingState(previous);
      setRatingError(t("rating.saveError"));
    } finally {
      setRatingBusy(false);
    }
  };

  const handleClearRating = async () => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: location.pathname + location.search } });
      return;
    }
    if (ratingBusy || ratingState.my_rating === null || ratingState.my_rating === undefined) return;
    const previous = ratingState;
    setRatingError("");
    setRatingState(buildOptimisticRating(previous, null));
    setRatingBusy(true);
    try {
      const res = await removeItemRating(item.id);
      setRatingState({
        rating_avg: res.rating_avg,
        rating_count: res.rating_count,
        my_rating: res.my_rating,
        is_top_rated: Boolean(res.is_top_rated),
      });
      onRated?.(item.id, res);
    } catch {
      setRatingState(previous);
      setRatingError(t("rating.saveError"));
    } finally {
      setRatingBusy(false);
    }
  };
  const itemName = pickName(item, "name_en", "name_km");
  const categoryName = pickName(item, "category_name", "category_name_km");
  const unitName = pickName(item, "unit_name", "unit_name_km");

  const hasRange = item.report_count > 0 && item.min_price != null && item.max_price != null;
  const priceText = hasRange
    ? item.min_price === item.max_price
      ? formatRiel(item.min_price)
      : `${formatRiel(item.min_price)} – ${formatRiel(item.max_price)}`
    : t("itemCard.noPricesYet");

  const ageDays =
    item.days_since_latest !== undefined && item.days_since_latest !== null
      ? item.days_since_latest
      : daysSinceDate(item.latest_price_date);
  const freshnessText = ageDays !== null ? formatFreshnessAge(ageDays, t) : "";
  const description = (item.description || "").trim();
  const hasDescription = Boolean(description);

  return (
    <Link to={`/items/${item.id}`} className="group block self-start">
      <Card className="flex flex-col overflow-hidden transition-all hover:border-zinc-400 hover:shadow-md">
        {hasDescription && item.latest_photo ? (
          <div
            className="flex flex-col gap-3 border-b border-border bg-muted/20 p-3 sm:flex-row sm:items-start"
            data-testid="item-card-media-desc"
          >
            <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-md bg-muted sm:h-24 sm:w-28 sm:aspect-auto">
              <img
                src={item.latest_photo}
                alt={itemName}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
            </div>
            <PriceDescription
              text={description}
              clamp
              stopLinkNavigation
              className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground"
            />
          </div>
        ) : !hasDescription ? (
          <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden bg-muted">
            {item.latest_photo ? (
              <img
                src={item.latest_photo}
                alt={itemName}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
            ) : (
              <Package size={24} strokeWidth={2} className="text-muted-foreground/50" aria-hidden="true" />
            )}
          </div>
        ) : null}

        <div className="flex flex-1 flex-col gap-2.5 p-4">
          <div className="flex flex-wrap gap-1.5">
            {categoryName && <Badge variant="secondary">{categoryName}</Badge>}
            {unitName && <Badge variant="outline">/ {unitName}</Badge>}
            {ratingState.is_top_rated && (
              <Badge variant="warning">
                <Star size={12} strokeWidth={2} className="fill-amber-500 text-amber-500" aria-hidden="true" />
                {t("rating.topRated")}
              </Badge>
            )}
          </div>

          <h3 className="text-base font-semibold leading-snug text-foreground group-hover:underline">
            {itemName}
          </h3>

          <StarRating
            value={ratingState.rating_avg}
            count={ratingState.rating_count}
            myRating={ratingState.my_rating}
            onRate={handleRate}
            onClear={handleClearRating}
            size="sm"
            disabled={ratingBusy}
          />
          {ratingError && <p className="text-xs text-destructive">{ratingError}</p>}

          {hasDescription && !item.latest_photo && (
            <PriceDescription
              text={description}
              clamp
              stopLinkNavigation
              className="text-xs leading-relaxed text-muted-foreground"
            />
          )}

          <div className="mt-auto space-y-1.5 border-t border-border pt-3">
            <div className="text-base font-bold text-foreground">{priceText}</div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {item.average_price != null && (
                <span>
                  {t("itemCard.avg")} {formatRiel(item.average_price)} ({formatUsdApprox(item.average_price)})
                </span>
              )}
              <span>· {t("itemCard.reportCount", { count: item.report_count })}</span>
              {item.report_count > 0 && item.reliable && (
                <Badge variant="success" className="ml-auto">
                  <CheckCircle2 size={12} strokeWidth={2} /> {t("itemCard.reliable")}
                </Badge>
              )}
              {item.report_count > 0 && !item.reliable && item.is_stale && (
                <Badge variant="warning" className="ml-auto">
                  <Clock size={12} strokeWidth={2} /> {t("itemCard.olderData")}
                </Badge>
              )}
              {item.report_count > 0 && !item.reliable && !item.is_stale && (
                <Badge variant="secondary" className="ml-auto">
                  <AlertCircle size={12} strokeWidth={2} /> {t("itemCard.fewReports")}
                </Badge>
              )}
            </div>

            {item.latest_price_date && (
              <div
                className={`flex items-center gap-1 text-[11px] ${
                  item.is_stale ? "text-amber-700 font-medium" : "text-muted-foreground"
                }`}
              >
                <Clock size={12} strokeWidth={2} aria-hidden="true" />
                <span>
                  {t("itemCard.updatedMeta", {
                    date: formatDate(item.latest_price_date),
                    age: freshnessText,
                  })}
                </span>
              </div>
            )}
            {item.freshness?.status && (
              <div className="pt-0.5">
                <FreshnessBadge freshness={item.freshness} />
              </div>
            )}
          </div>
        </div>
      </Card>
    </Link>
  );
}
