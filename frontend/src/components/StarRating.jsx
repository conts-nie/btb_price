import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const STARS = [1, 2, 3, 4, 5];

export function StarRating({
  value = null,
  count = 0,
  myRating = null,
  onRate,
  onClear,
  readOnly = false,
  size = "sm",
  disabled = false,
  showYourRating = true,
  className = "",
}) {
  const { t } = useTranslation();
  const [hoverValue, setHoverValue] = useState(null);
  const starRefs = useRef([]);

  const interactive = !readOnly && !disabled;
  const isMd = size === "md";
  const iconSize = isMd ? 20 : 14;
  const starBoxClass = isMd ? "h-5 w-5" : "h-3.5 w-3.5";
  const textClass = isMd ? "text-sm" : "text-xs";

  const stopEvent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const triggerStar = (stars) => {
    if (!interactive) return;
    if (stars === myRating) {
      onClear?.();
    } else {
      onRate?.(stars);
    }
  };

  const handleStarClick = (e, stars) => {
    if (readOnly) return;
    stopEvent(e);
    triggerStar(stars);
  };

  const handleClearClick = (e) => {
    stopEvent(e);
    if (!interactive) return;
    onClear?.();
  };

  const handleKeyDown = (e, stars) => {
    if (!interactive) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      stopEvent(e);
      const next = Math.min(5, stars + 1);
      setHoverValue(next);
      starRefs.current[next - 1]?.focus();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      stopEvent(e);
      const prev = Math.max(1, stars - 1);
      setHoverValue(prev);
      starRefs.current[prev - 1]?.focus();
    } else if (e.key === "Home") {
      stopEvent(e);
      setHoverValue(1);
      starRefs.current[0]?.focus();
    } else if (e.key === "End") {
      stopEvent(e);
      setHoverValue(5);
      starRefs.current[4]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      stopEvent(e);
      triggerStar(hoverValue ?? stars);
    }
  };

  const getFillPercent = (starNumber) => {
    if (interactive && hoverValue !== null) {
      return starNumber <= hoverValue ? 100 : 0;
    }
    if (count > 0 && value !== null && value !== undefined) {
      const ratio = Number(value) - (starNumber - 1);
      return Math.max(0, Math.min(100, Math.round(ratio * 100)));
    }
    if (myRating !== null && myRating !== undefined) {
      return starNumber <= myRating ? 100 : 0;
    }
    return 0;
  };

  const renderStarVisual = (starNumber) => {
    const fillPct = getFillPercent(starNumber);
    return (
      <span className={cn("relative inline-block shrink-0", starBoxClass)} aria-hidden="true">
        <Star
          size={iconSize}
          strokeWidth={2}
          className="text-muted-foreground/40"
        />
        <span
          data-testid="star-fill"
          className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: `${fillPct}%` }}
        >
          <Star
            size={iconSize}
            strokeWidth={2}
            className="text-amber-500 fill-amber-500"
          />
        </span>
      </span>
    );
  };

  const formattedAvg =
    count > 0 && value !== null && value !== undefined ? Number(value).toFixed(1) : null;

  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      data-testid="star-rating"
    >
      {readOnly ? (
        <div
          role="img"
          aria-label={
            formattedAvg
              ? `${formattedAvg} (${t("rating.ratingsCount", { count })})`
              : t("rating.noRatings")
          }
          className="inline-flex items-center gap-0.5"
        >
          {STARS.map((n) => (
            <span
              key={n}
              data-testid={`star-${n}`}
              className="inline-flex items-center justify-center p-0.5"
            >
              {renderStarVisual(n)}
            </span>
          ))}
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-label={t("rating.ratingGroupLabel")}
          onMouseLeave={() => setHoverValue(null)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setHoverValue(null);
            }
          }}
          className="inline-flex items-center gap-0.5"
        >
          {STARS.map((n, index) => {
            const isChecked = myRating === n;
            const isMineHighlighted =
              hoverValue === null && myRating !== null && n <= myRating;
            const isRovingFocus = (myRating || 1) === n;
            return (
              <button
                key={n}
                ref={(el) => {
                  starRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={isChecked}
                aria-label={t("rating.rateNStars", { count: n })}
                tabIndex={isRovingFocus ? 0 : -1}
                disabled={disabled}
                onMouseEnter={() => {
                  if (interactive) setHoverValue(n);
                }}
                onClick={(e) => handleStarClick(e, n)}
                onKeyDown={(e) => handleKeyDown(e, n)}
                className={cn(
                  "inline-flex items-center justify-center rounded-xs p-0.5 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1",
                  interactive ? "cursor-pointer hover:scale-110" : "cursor-default opacity-60",
                  isMineHighlighted && "bg-amber-500/10"
                )}
              >
                {renderStarVisual(n)}
              </button>
            );
          })}
        </div>
      )}

      {formattedAvg ? (
        <span className={cn("inline-flex items-center gap-1 tabular-nums", textClass)}>
          <span className="font-semibold text-foreground">{formattedAvg}</span>
          <span className="text-muted-foreground">({count})</span>
          {isMd && (
            <span className="text-muted-foreground">
              · {t("rating.ratingsCount", { count })}
            </span>
          )}
        </span>
      ) : (
        <span className={cn("text-muted-foreground", textClass)}>
          {t("rating.noRatings")}
        </span>
      )}

      {!readOnly && showYourRating && myRating !== null && myRating !== undefined && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          <Star
            size={11}
            strokeWidth={2}
            className="text-amber-500 fill-amber-500"
            aria-hidden="true"
          />
          <span>{t("rating.yourRating", { stars: myRating })}</span>
          {onClear && !disabled && (
            <button
              type="button"
              onClick={handleClearClick}
              className="ml-0.5 rounded-xs font-semibold underline underline-offset-2 hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
            >
              {t("rating.remove")}
            </button>
          )}
        </span>
      )}
    </div>
  );
}
