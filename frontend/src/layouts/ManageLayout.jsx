import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { AppSidebar } from "@/components/AppSidebar";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/NotificationBell";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

const PAGE_TITLES = [
  { prefix: "/manage/review", titleKey: "sidebar.reviewQueue" },
  { prefix: "/manage/catalog", titleKey: "sidebar.catalog" },
  { prefix: "/manage/drivers", titleKey: "sidebar.drivers" },
  { prefix: "/manage/destinations", titleKey: "sidebar.destinations" },
  { prefix: "/manage/banners", titleKey: "sidebar.banners" },
  { prefix: "/manage/users", titleKey: "sidebar.users" },
  { prefix: "/manage/comments", titleKey: "sidebar.comments" },
  { prefix: "/manage/profile", titleKey: "nav.profile" },
  { prefix: "/manage", titleKey: "sidebar.dashboard" },
];

export function ManageLayout() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const titleKey = PAGE_TITLES.find((p) => pathname.startsWith(p.prefix))?.titleKey || "sidebar.moderatorPortal";

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sb-topbar">
          <div className="sb-topbar-left">
            <SidebarTrigger />
            <span className="sb-topbar-divider" aria-hidden="true" />
            <span className="sb-breadcrumb">{t(titleKey)}</span>
          </div>

          <div className="sb-topbar-right">
            <NotificationBell />
            <LanguageSwitcher variant="navbar" className="hidden sm:inline-flex" />
            <Button variant="outline" size="sm" asChild>
              <Link to="/">
                <ExternalLink size={16} strokeWidth={2} /> {t("nav.viewSite")}
              </Link>
            </Button>
          </div>
        </header>

        <main className="sb-main">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
