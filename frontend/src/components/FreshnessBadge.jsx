import { useTranslation } from "react-i18next";
import { AlertCircle, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const FRESHNESS_STYLES = {
  recently_verified: {
    variant: "success",
    extraClass: "",
    Icon: CheckCircle2,
  },
  getting_old: {
    variant: "warning",
    extraClass: "",
    Icon: Clock,
  },
  needs_rechecking: {
    variant: "warning",
    extraClass: "border-orange-200 bg-orange-50 text-orange-800",
    Icon: AlertTriangle,
  },
  possibly_outdated: {
    variant: "destructive",
    extraClass: "",
    Icon: AlertCircle,
  },
};

export function FreshnessBadge({ freshness, status: statusProp, showDays = false, className }) {
  const { t } = useTranslation();
  const status = freshness?.status || statusProp;
  if (!status) return null;

  const config = FRESHNESS_STYLES[status];
  if (!config) return null;

  const { variant, extraClass, Icon } = config;
  const label = t(`freshness.${status}`, { defaultValue: freshness?.label || status });
  const days = freshness?.days_since_verified;

  return (
    <Badge
      variant={variant}
      className={cn(extraClass, className)}
      data-testid={`freshness-badge-${status}`}
    >
      <Icon size={12} strokeWidth={2} aria-hidden="true" />
      <span>
        {label}
        {showDays && days !== null && days !== undefined ? ` · ${t("freshness.daysAgoShort", { count: days })}` : ""}
      </span>
    </Badge>
  );
}
