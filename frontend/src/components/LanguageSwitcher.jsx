import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { SidebarMenuButton } from "./ui/sidebar";

export function LanguageSwitcher({ variant = "navbar", className = "" }) {
  const { t } = useTranslation();
  const { lang, setLang } = useLanguage();

  if (variant === "sidebar") {
    const nextLang = lang === "km" ? "en" : "km";
    const toggleTooltip =
      lang === "km" ? t("common.switchToEnglish") : t("common.switchToKhmer");

    return (
      <div className={cn("sb-lang-wrap", className)}>
        {/* Collapsed rail button with tooltip */}
        <div className="sb-lang-collapsed">
          <SidebarMenuButton
            onClick={() => setLang(nextLang)}
            tooltip={toggleTooltip}
            aria-label={toggleTooltip}
          >
            <Languages size={20} strokeWidth={2} aria-hidden="true" />
            <span className="sb-menu-label">
              {lang === "km" ? t("common.khmerLang") : t("common.english")}
            </span>
          </SidebarMenuButton>
        </div>

        {/* Expanded segmented switcher */}
        <div
          className="sb-lang-expanded"
          role="group"
          aria-label={t("common.language")}
        >
          <Languages size={16} strokeWidth={2} className="sb-lang-icon" aria-hidden="true" />
          <div className="sb-lang-pills">
            <button
              type="button"
              onClick={() => setLang("km")}
              className={cn("sb-lang-btn", lang === "km" && "active")}
              aria-pressed={lang === "km"}
            >
              {t("common.khmerLang")}
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={cn("sb-lang-btn", lang === "en" && "active")}
              aria-pressed={lang === "en"}
            >
              {t("common.english")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5",
        className
      )}
      role="group"
      aria-label={t("common.language")}
    >
      <Languages
        size={15}
        strokeWidth={2}
        className="ml-1.5 mr-0.5 text-muted-foreground shrink-0"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => setLang("km")}
        aria-pressed={lang === "km"}
        className={cn(
          "rounded px-2 py-1 text-xs font-semibold transition-colors cursor-pointer",
          lang === "km"
            ? "bg-background text-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        {t("common.khmerLang")}
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={cn(
          "rounded px-2 py-1 text-xs font-semibold transition-colors cursor-pointer",
          lang === "en"
            ? "bg-background text-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        {t("common.english")}
      </button>
    </div>
  );
}
