import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Car,
  ClipboardCheck,
  ExternalLink,
  Images,
  LayoutDashboard,
  LogOut,
  MapPinned,
  MessageSquareWarning,
  Package,
  Settings,
  Users,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "./ui/sidebar";

const NAV_GROUPS = [
  {
    labelKey: "sidebar.overview",
    items: [
      { to: "/manage", end: true, icon: LayoutDashboard, labelKey: "sidebar.dashboard" },
      { to: "/manage/review", icon: ClipboardCheck, labelKey: "sidebar.reviewQueue" },
    ],
  },
  {
    labelKey: "sidebar.management",
    items: [
      { to: "/manage/catalog", icon: Package, labelKey: "sidebar.catalog" },
      { to: "/manage/drivers", icon: Car, labelKey: "sidebar.drivers" },
      { to: "/manage/destinations", icon: MapPinned, labelKey: "sidebar.destinations" },
      { to: "/manage/banners", icon: Images, labelKey: "sidebar.banners" },
      { to: "/manage/comments", icon: MessageSquareWarning, labelKey: "sidebar.comments" },
    ],
  },
  {
    labelKey: "sidebar.system",
    items: [
      { to: "/manage/users", icon: Users, labelKey: "sidebar.users" },
      { to: "/manage/profile", icon: Settings, labelKey: "sidebar.settings" },
      { to: "/", end: true, icon: ExternalLink, labelKey: "sidebar.publicSite" },
    ],
  },
];

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AppSidebar() {
  const { user, logout } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    if (isMobile) setOpenMobile(false);
    await logout();
    navigate("/");
  };

  const roleLabel = user?.is_superuser
    ? t("sidebar.roles.superuser")
    : user?.is_moderator
      ? t("sidebar.roles.moderator")
      : t("sidebar.roles.contributor");

  return (
    <Sidebar>
      <SidebarHeader>
        <Link
          to="/manage"
          className="sb-brand"
          onClick={() => isMobile && setOpenMobile(false)}
          title={t("common.brandName")}
        >
          <span className="sb-brand-mark" aria-hidden="true">៛</span>
          <span className="sb-brand-meta">
            <span className="sb-brand-title">{t("common.brandName")}</span>
            <span className="sb-brand-sub">{t("sidebar.moderatorPortal")}</span>
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {NAV_GROUPS.map((group, idx) => (
          <div key={group.labelKey}>
            {idx > 0 && <SidebarSeparator />}
            <SidebarGroup>
              <SidebarGroupLabel>{t(group.labelKey)}</SidebarGroupLabel>
              <SidebarMenu>
                {group.items.map(({ to, end, icon: Icon, labelKey }) => {
                  const label = t(labelKey);
                  return (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton to={to} end={end} tooltip={label}>
                        <Icon size={20} strokeWidth={2} aria-hidden="true" />
                        <span className="sb-menu-label">{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          </div>
        ))}
      </SidebarContent>

      <SidebarFooter>

        {user && (
          <Link
            to="/manage/profile"
            className="sb-user-card"
            onClick={() => isMobile && setOpenMobile(false)}
            title={`${user.username} (${roleLabel})`}
          >
            <span className="sb-avatar" aria-hidden="true">
              {getInitials(user.username)}
            </span>
            <span className="sb-user-info">
              <span className="sb-user-name">{user.username}</span>
              <span className="sb-user-role">{roleLabel}</span>
            </span>
          </Link>
        )}

        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={handleLogout}
              tooltip={t("sidebar.logout")}
              className="sb-logout-btn"
            >
              <LogOut size={20} strokeWidth={2} aria-hidden="true" />
              <span className="sb-menu-label">{t("sidebar.logout")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
