import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/hooks/useLanguage";
import { formatRiel, formatUsdApprox } from "@/utils/format";

export function ItemCard({ item }) {
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const itemName = pickName(item, "name_en", "name_km");
  const categoryName = pickName(item, "category_name", "category_name_km");
  const unitName = pickName(item, "unit_name", "unit_name_km");

  const hasRange = item.report_count > 0 && item.min_price != null && item.max_price != null;
  const priceText = hasRange
    ? item.min_price === item.max_price
      ? formatRiel(item.min_price)
      : `${formatRiel(item.min_price)} – ${formatRiel(item.max_price)}`
    : t("itemCard.noPricesYet");

  return (
    <Link to={`/items/${item.id}`} className="group block">
      <Card className="flex h-full flex-col overflow-hidden transition-all hover:border-zinc-400 hover:shadow-md">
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

        <div className="flex flex-1 flex-col gap-2.5 p-4">
          <div className="flex flex-wrap gap-1.5">
            {categoryName && <Badge variant="secondary">{categoryName}</Badge>}
            {unitName && <Badge variant="outline">/ {unitName}</Badge>}
          </div>

          <h3 className="text-base font-semibold leading-snug text-foreground group-hover:underline">
            {itemName}
          </h3>

          <div className="mt-auto border-t border-border pt-3">
            <div className="text-base font-bold text-foreground">{priceText}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {item.average_price != null && (
                <span>
                  {t("itemCard.avg")} {formatRiel(item.average_price)} ({formatUsdApprox(item.average_price)})
                </span>
              )}
              <span>· {t("itemCard.reportCount", { count: item.report_count })}</span>
              {item.reliable && (
                <Badge variant="success" className="ml-auto">
                  <CheckCircle2 size={12} strokeWidth={2} /> {t("itemCard.reliable")}
                </Badge>
              )}
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
