import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Calendar,
  LogOut,
  MapPinned,
  Menu,
  PlusCircle,
  Receipt,
  Search,
  Shield,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { VisitorNotificationBell } from "@/components/VisitorNotificationBell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

export function Navbar() {
  const { user, isAuthenticated, isModerator, logout } = useAuth();
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    setMenuOpen(false);
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/browse");
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate("/");
  };

  const navLinkClass = ({ isActive }) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
      isActive
        ? "bg-secondary text-foreground font-semibold"
        : "text-muted-foreground hover:bg-accent hover:text-foreground"
    );

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="public-container flex h-16 items-center justify-between gap-4">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" onClick={() => setMenuOpen(false)}>
          <span
            className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-lg font-extrabold text-zinc-950 shadow-[0_2px_0_#d9a400]"
            aria-hidden="true"
          >
            ៛
          </span>
          <span className="flex flex-col leading-tight">
            <strong className="text-sm font-bold tracking-tight text-foreground">
              {t("common.brandName")}
            </strong>
            <small className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              {t("common.brandSub")}
            </small>
          </span>
        </Link>

        <form className="relative hidden flex-1 max-w-sm xl:max-w-md lg:block" onSubmit={handleSearch} role="search">
          <Search
            size={18}
            strokeWidth={2}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("nav.searchPlaceholder")}
            aria-label={t("nav.searchAriaLabel")}
            className="pl-9 bg-muted/40"
          />
        </form>

        <nav className="hidden items-center gap-1 lg:flex" aria-label={t("nav.mainNavigation")}>
          <NavLink to="/browse" className={navLinkClass}>
            <ShoppingBag size={18} strokeWidth={2} /> {t("nav.browse")}
          </NavLink>
          <NavLink to="/destinations" className={navLinkClass}>
            <MapPinned size={18} strokeWidth={2} /> {t("nav.destinations")}
          </NavLink>
          <NavLink to="/submit" className={navLinkClass}>
            <PlusCircle size={18} strokeWidth={2} /> {t("nav.submit")}
          </NavLink>
          {isAuthenticated && (
            <>
              <NavLink to="/my-prices" className={navLinkClass}>
                <Receipt size={18} strokeWidth={2} /> {t("nav.myPrices")}
              </NavLink>
              <NavLink to="/my-bookings" className={navLinkClass}>
                <Calendar size={18} strokeWidth={2} /> {t("nav.myBookings")}
              </NavLink>
            </>
          )}
          {isModerator && (
            <NavLink to="/manage" className={navLinkClass}>
              <Shield size={18} strokeWidth={2} /> {t("nav.manage")}
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 lg:flex">
            <LanguageSwitcher variant="navbar" />
          </div>

          {isAuthenticated && <VisitorNotificationBell />}

          <div className="hidden items-center gap-2 lg:flex">
            {isAuthenticated ? (
              <>
                <Button variant="outline" size="sm" asChild>
                  <Link to={isModerator ? "/manage/profile" : "/profile"}>
                    <User size={16} strokeWidth={2} /> {user.username}
                  </Link>
                </Button>
                <Button variant="ghost" size="icon" onClick={handleLogout} title={t("nav.logout")} aria-label={t("nav.logout")}>
                  <LogOut size={16} strokeWidth={2} />
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/login">{t("nav.login")}</Link>
                </Button>
                <Button variant="default" size="sm" asChild>
                  <Link to="/register">{t("nav.register")}</Link>
                </Button>
              </>
            )}
          </div>

          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 lg:hidden"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={t("nav.toggleMenu")}
          >
            {menuOpen ? <X size={20} strokeWidth={2} /> : <Menu size={20} strokeWidth={2} />}
          </Button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-nav-menu" className="border-t border-border bg-background py-4 lg:hidden">
          <div className="public-container flex flex-col gap-3">
            <form onSubmit={handleSearch} className="flex gap-2" role="search">
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("nav.searchShortPlaceholder")}
                aria-label={t("nav.searchAriaLabel")}
                className="h-10"
              />
              <Button type="submit" size="icon" className="h-10 w-10 shrink-0" aria-label={t("common.search")}>
                <Search size={16} strokeWidth={2} />
              </Button>
            </form>

            <div className="flex flex-col gap-1">
              <NavLink to="/browse" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                <ShoppingBag size={20} strokeWidth={2} /> {t("nav.browsePrices")}
              </NavLink>
              <NavLink to="/destinations" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                <MapPinned size={20} strokeWidth={2} /> {t("nav.destinations")}
              </NavLink>
              <NavLink to="/submit" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                <PlusCircle size={20} strokeWidth={2} /> {t("nav.submitPrice")}
              </NavLink>
              {isAuthenticated && (
                <>
                  <NavLink to="/my-prices" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                    <Receipt size={20} strokeWidth={2} /> {t("nav.mySubmissions")}
                  </NavLink>
                  <NavLink to="/my-bookings" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                    <Calendar size={20} strokeWidth={2} /> {t("nav.myBookings")}
                  </NavLink>
                  <NavLink to={isModerator ? "/manage/profile" : "/profile"} className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                    <User size={20} strokeWidth={2} /> {t("nav.profile")} ({user.username})
                  </NavLink>
                </>
              )}
              {isModerator && (
                <NavLink to="/manage" className={(s) => cn(navLinkClass(s), "min-h-10 py-2")} onClick={() => setMenuOpen(false)}>
                  <Shield size={20} strokeWidth={2} /> {t("nav.moderatorPortal")}
                </NavLink>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <LanguageSwitcher variant="navbar" />

              {isAuthenticated ? (
                <Button variant="outline" size="sm" onClick={handleLogout}>
                  <LogOut size={16} strokeWidth={2} /> {t("nav.logout")}
                </Button>
              ) : (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/login" onClick={() => setMenuOpen(false)}>{t("nav.login")}</Link>
                  </Button>
                  <Button size="sm" asChild>
                    <Link to="/register" onClick={() => setMenuOpen(false)}>{t("nav.register")}</Link>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
