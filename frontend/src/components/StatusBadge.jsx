import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

const STATUS_VARIANTS = {
  approved: "success",
  current: "success",
  outdated: "secondary",
  pending: "warning",
  rejected: "destructive",
  suspended: "destructive",
  accepted: "info",
  confirmed: "success",
  cancelled: "secondary",
  completed: "default",
  expired: "secondary",
  cheap: "success",
  normal: "info",
  overpriced: "destructive",
  unknown: "secondary",
};

export function StatusBadge({ value, label }) {
  const { t } = useTranslation();
  const variant = STATUS_VARIANTS[value] || "secondary";
  const resolvedLabel =
    label ||
    (STATUS_VARIANTS[value] ? t(`status.${value}`) : value || t("common.unknown"));
  return <Badge variant={variant}>{resolvedLabel}</Badge>;
}
