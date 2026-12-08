import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PanelLeft, X } from "lucide-react";
import "./sidebar.css";

const SIDEBAR_STORAGE_KEY = "btb_sidebar_open";
const MOBILE_BREAKPOINT = 960;

const SidebarContext = createContext(null);

export function useSidebar() {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return ctx;
}

export function SidebarProvider({ defaultOpen = true, children }) {
  const [open, setOpenState] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
    return defaultOpen;
  });
  const [openMobile, setOpenMobile] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= MOBILE_BREAKPOINT
  );

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`);
    const update = () => {
      setIsMobile(mq.matches);
      if (!mq.matches) setOpenMobile(false);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const setOpen = useCallback((value) => {
    setOpenState((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setOpenMobile((prev) => !prev);
    } else {
      setOpen((prev) => !prev);
    }
  }, [isMobile, setOpen]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === "Escape" && openMobile) {
        setOpenMobile(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar, openMobile]);

  const state = open ? "expanded" : "collapsed";

  const value = useMemo(
    () => ({
      state,
      open,
      setOpen,
      isMobile,
      openMobile,
      setOpenMobile,
      toggleSidebar,
    }),
    [state, open, setOpen, isMobile, openMobile, toggleSidebar]
  );

  return (
    <SidebarContext.Provider value={value}>
      <div className="sb-layout" data-sidebar-state={state}>
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function Sidebar({ children, className = "" }) {
  const { state, openMobile, setOpenMobile } = useSidebar();
  const { t } = useTranslation();

  return (
    <>
      <aside
        className={`sb-sidebar ${className}`.trim()}
        data-state={state}
        aria-label={t("sidebar.sidebarNav")}
      >
        {children}
      </aside>

      <div
        className="sb-mobile-backdrop"
        data-open={openMobile}
        onClick={() => setOpenMobile(false)}
        aria-hidden="true"
      />
      <aside
        className={`sb-mobile-drawer ${className}`.trim()}
        data-open={openMobile}
        data-state="expanded"
        aria-label={t("sidebar.mobileSidebarNav")}
        aria-hidden={!openMobile}
      >
        {children}
      </aside>
    </>
  );
}

export function SidebarHeader({ children, className = "" }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const { t } = useTranslation();

  return (
    <div className={`sb-header ${className}`.trim()}>
      {children}
      {isMobile && (
        <button
          type="button"
          className="sb-mobile-close"
          onClick={() => setOpenMobile(false)}
          aria-label={t("sidebar.closeSidebar")}
        >
          <X size={18} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

export function SidebarContent({ children, className = "" }) {
  return <div className={`sb-content ${className}`.trim()}>{children}</div>;
}

export function SidebarGroup({ children, className = "" }) {
  return <div className={`sb-group ${className}`.trim()}>{children}</div>;
}

export function SidebarGroupLabel({ children, className = "" }) {
  return <div className={`sb-group-label ${className}`.trim()}>{children}</div>;
}

export function SidebarSeparator({ className = "" }) {
  return <div className={`sb-separator ${className}`.trim()} role="separator" />;
}

export function SidebarMenu({ children, className = "" }) {
  return <ul className={`sb-menu ${className}`.trim()}>{children}</ul>;
}

export function SidebarMenuItem({ children, className = "" }) {
  return <li className={`sb-menu-item ${className}`.trim()}>{children}</li>;
}

export function SidebarMenuButton({
  to,
  end = false,
  tooltip,
  isActive,
  onClick,
  className = "",
  children,
  ...props
}) {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const [tipPos, setTipPos] = useState(null);
  const showTooltip = !isMobile && state === "collapsed" && Boolean(tooltip);

  const handleEnter = (e) => {
    if (!showTooltip) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTipPos({ top: rect.top + rect.height / 2, left: rect.right + 10 });
  };

  const handleLeave = () => {
    if (tipPos) setTipPos(null);
  };

  const handleClick = (e) => {
    setTipPos(null);
    if (isMobile) setOpenMobile(false);
    if (onClick) onClick(e);
  };

  const tooltipNode =
    showTooltip && tipPos ? (
      <span className="sb-tooltip" style={{ top: tipPos.top, left: tipPos.left }} role="tooltip">
        {tooltip}
      </span>
    ) : null;

  if (to) {
    return (
      <>
        <NavLink
          to={to}
          end={end}
          onClick={handleClick}
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
          onFocus={handleEnter}
          onBlur={handleLeave}
          className={({ isActive: routeActive }) =>
            `sb-menu-btn ${className}`.trim() +
            ((isActive ?? routeActive) ? " active" : "")
          }
          data-active={isActive ? "true" : undefined}
          {...props}
        >
          {({ isActive: routeActive }) => {
            const active = isActive ?? routeActive;
            return (
              <span
                style={{ display: "contents" }}
                data-active-inner={active ? "true" : "false"}
              >
                {children}
              </span>
            );
          }}
        </NavLink>
        {tooltipNode}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onFocus={handleEnter}
        onBlur={handleLeave}
        className={`sb-menu-btn ${className}`.trim()}
        data-active={isActive ? "true" : "false"}
        {...props}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}

export function SidebarFooter({ children, className = "" }) {
  return <div className={`sb-footer ${className}`.trim()}>{children}</div>;
}

export function SidebarTrigger({ className = "", ...props }) {
  const { open, openMobile, isMobile, toggleSidebar } = useSidebar();
  const { t } = useTranslation();
  const expanded = isMobile ? openMobile : open;

  return (
    <button
      type="button"
      className={`sb-trigger ${className}`.trim()}
      onClick={toggleSidebar}
      aria-expanded={expanded}
      aria-label={expanded ? t("sidebar.collapseSidebar") : t("sidebar.expandSidebar")}
      title={t("sidebar.toggleSidebarTitle")}
      {...props}
    >
      <PanelLeft size={20} strokeWidth={2} />
    </button>
  );
}

export function SidebarInset({ children, className = "" }) {
  return <div className={`sb-inset ${className}`.trim()}>{children}</div>;
}
