import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";

export function Footer() {
  const { isAuthenticated, isModerator } = useAuth();
  const { t } = useTranslation();

  return (
    <footer className="mt-auto border-t border-border bg-muted/30">
      <div className="public-container py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2.5 mb-3">
              <span
                className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-base font-extrabold text-zinc-950 shadow-[0_2px_0_#d9a400]"
                aria-hidden="true"
              >
                ៛
              </span>
              <span className="text-base font-bold tracking-tight text-foreground">
                {t("common.brandName")}
              </span>
            </div>
            <p className="max-w-md text-sm text-muted-foreground">
              {t("footer.tagline")}
            </p>
          </div>

          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("footer.explore")}
            </h3>
            <ul className="space-y-2 text-sm">
              <li><Link to="/browse" className="text-muted-foreground hover:text-foreground">{t("footer.browsePrices")}</Link></li>
              <li><Link to="/search" className="text-muted-foreground hover:text-foreground">{t("footer.searchItems")}</Link></li>
              <li><Link to="/submit" className="text-muted-foreground hover:text-foreground">{t("footer.submitPrice")}</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("footer.account")}
            </h3>
            <ul className="space-y-2 text-sm">
              {isAuthenticated ? (
                <>
                  <li><Link to={isModerator ? "/manage/profile" : "/profile"} className="text-muted-foreground hover:text-foreground">{t("footer.myProfile")}</Link></li>
                  <li><Link to="/my-prices" className="text-muted-foreground hover:text-foreground">{t("footer.mySubmissions")}</Link></li>
                  {isModerator && (
                    <li><Link to="/manage" className="text-muted-foreground hover:text-foreground">{t("footer.moderatorPortal")}</Link></li>
                  )}
                </>
              ) : (
                <>
                  <li><Link to="/login" className="text-muted-foreground hover:text-foreground">{t("footer.login")}</Link></li>
                  <li><Link to="/register" className="text-muted-foreground hover:text-foreground">{t("footer.register")}</Link></li>
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <span>{t("footer.copyright", { year: new Date().getFullYear() })}</span>
          <span>{t("footer.disclaimer")}</span>
        </div>
      </div>
    </footer>
  );
}
