import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { clearAdminSession } from "../AdminAuthGuard";
import {
  Building2,
  Send,
  ShieldCheck,
  LayoutDashboard,
  Globe,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
} from "lucide-react";
import ChangePasswordModal from "./ChangePasswordModal";
import "./AdminLayout.css";

const GTC_SIDEBAR_STORAGE_KEY = "gtc_sidebar_collapsed";

/**
 * Dedicated collapsible sidebar shell for Global Trade Connect modules.
 * Isolated from the main Admin Console sidebar (mirroring Collective Buy)
 * so new Global Trade modules can be added step by step cleanly.
 */
export default function GlobalTradeSidebarLayout({
  title = "Global Trade Connect",
  subtitle = "International Vendor Profiles, Enquiries & Cross-Border Trade",
  activeKey,
  onLogout,
  headerActions = null,
  children,
}) {
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(GTC_SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [changePwdOpen, setChangePwdOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(GTC_SIDEBAR_STORAGE_KEY, collapsed ? "true" : "false");
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  const currentPath =
    typeof window !== "undefined" ? window.location.pathname : "";

  const resolvedActiveKey =
    activeKey ||
    (currentPath.includes("fta-tariffs")
      ? "fta-tariffs"
      : currentPath.includes("send-enquiry") ||
          currentPath.includes("send-product-details")
        ? "send-enquiry"
        : "vendors");

  const defaultLogout = () => {
    setMobileOpen(false);
    clearAdminSession(navigate);
  };

  const handleToggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileOpen((prev) => !prev);
    } else {
      setCollapsed((prev) => !prev);
    }
  };

  const navGroups = [
    {
      label: "Global Trade Connect",
      items: [
        {
          key: "vendors",
          label: "Vendor List",
          icon: Building2,
          path: "/admin/global-trade-connect",
        },
        {
          key: "send-enquiry",
          label: "Send Enquiry",
          icon: Send,
          path: "/admin/global-trade-connect/send-enquiry",
        },
        {
          key: "fta-tariffs",
          label: "FTA & HSN Master",
          icon: ShieldCheck,
          path: "/admin/global-trade-connect/fta-tariffs",
        },
      ],
    },
    {
      label: "Control Center",
      items: [
        {
          key: "admin-panel",
          label: "Admin Panel",
          icon: LayoutDashboard,
          path: "/admin",
        },
      ],
    },
  ];

  return (
    <div className="adm-shell">
      {mobileOpen && (
        <div
          className="adm-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`adm-sidebar ${collapsed ? "is-collapsed" : ""} ${
          mobileOpen ? "is-mobile-open" : ""
        }`}
        aria-label="Global Trade Connect navigation sidebar"
      >
        <div className="adm-sb-head">
          <div
            className="adm-brand"
            onClick={() => navigate("/admin/global-trade-connect")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate("/admin/global-trade-connect");
              }
            }}
            title="Global Trade Connect Workspace"
          >
            <div className="adm-brand-mark">GT</div>
            {!collapsed && (
              <div className="adm-brand-text">
                <div className="adm-brand-title">Synergy 5M</div>
                <div className="adm-brand-sub">Global Trade</div>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              className="adm-sb-toggle-btn"
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={16} />
            </button>
          )}

          {mobileOpen && (
            <button
              type="button"
              className="adm-sb-toggle-btn"
              onClick={() => setMobileOpen(false)}
              title="Close sidebar"
              aria-label="Close sidebar"
              style={{ display: "none" }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="adm-sb-nav">
          {navGroups.map((group) => (
            <div key={group.label} className="adm-nav-group">
              <div className="adm-group-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = resolvedActiveKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      navigate(item.path);
                    }}
                    className={`adm-nav-item ${isActive ? "is-active" : ""}`}
                    title={item.label}
                  >
                    <Icon size={17} style={{ flexShrink: 0 }} />
                    <span className="adm-nav-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="adm-sb-footer">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setChangePwdOpen(true);
            }}
            className="adm-nav-item"
            title="Change Password"
            aria-label="Change Password"
          >
            <KeyRound size={17} style={{ flexShrink: 0 }} />
            <span className="adm-nav-label">Change Password</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate("/");
            }}
            className="adm-nav-item"
            title="Website"
          >
            <Globe size={17} style={{ flexShrink: 0 }} />
            <span className="adm-nav-label">Website</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              (onLogout || defaultLogout)();
            }}
            className="adm-nav-item is-danger"
            title="Log out"
            aria-label="Log out"
          >
            <LogOut size={17} style={{ flexShrink: 0 }} />
            <span className="adm-nav-label">Log out</span>
          </button>
        </div>
      </aside>

      <ChangePasswordModal
        isOpen={changePwdOpen}
        onClose={() => setChangePwdOpen(false)}
      />

      <div className="adm-main">
        <header className="adm-topbar">
          <div className="adm-topbar-left">
            <button
              type="button"
              className="adm-topbar-toggle"
              onClick={handleToggleSidebar}
              aria-label="Toggle sidebar"
              title={collapsed ? "Expand sidebar" : "Toggle sidebar"}
            >
              <span className="lg:hidden inline-flex">
                <Menu size={18} />
              </span>
              <span className="hidden lg:inline-flex">
                {collapsed ? (
                  <PanelLeftOpen size={18} />
                ) : (
                  <PanelLeftClose size={18} />
                )}
              </span>
            </button>
            <div>
              <h1 className="adm-topbar-title">{title}</h1>
              {subtitle && <p className="adm-topbar-sub">{subtitle}</p>}
            </div>
          </div>

          {headerActions && (
            <div className="adm-topbar-actions">{headerActions}</div>
          )}
        </header>

        <main className="adm-content">{children}</main>
      </div>
    </div>
  );
}
