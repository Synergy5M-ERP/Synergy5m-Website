import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { clearAdminSession } from "../AdminAuthGuard";
import {
  LayoutDashboard,
  ClipboardList,
  Building2,
  CreditCard,
  PackagePlus,
  Mail,
  MessageSquare,
  History,
  Send,
  CalendarClock,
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

const SIDEBAR_STORAGE_KEY = "admin_sidebar_collapsed";

/**
 * Shared responsive admin layout with a collapsible sidebar toggle across admin pages.
 */
export default function AdminLayout({
  title = "Admin Dashboard",
  subtitle = "Synergy5M Control Center",
  activeKey,
  onSelectTab,
  onLogout,
  headerActions = null,
  children,
}) {
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [customBranding, setCustomBranding] = useState(() => {
    try {
      const savedLogo = localStorage.getItem("erp_company_logo");
      const savedName = localStorage.getItem("erp_company_name");
      return savedLogo ? { companyLogo: savedLogo, companyName: savedName || "" } : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let active = true;
    const syncBranding = async () => {
      try {
        const token = localStorage.getItem("admin_token");
        if (!token || token.split(".").length < 2) return;
        const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        const userId = payload?.email || payload?.username;
        if (!userId || userId === "admin") return;
        const res = await fetch(`/api/erp/company-branding?username=${encodeURIComponent(userId)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.success && data.companyLogo) {
          setCustomBranding({ companyLogo: data.companyLogo, companyName: data.companyName || "" });
          localStorage.setItem("erp_company_logo", data.companyLogo);
          if (data.companyName) localStorage.setItem("erp_company_name", data.companyName);
        }
      } catch {
        // Keep default Synergy5M branding when no custom tenant logo exists
      }
    };
    syncBranding();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "true" : "false");
    } catch {
      // Ignore storage failures
    }
  }, [collapsed]);

  const currentPath =
    typeof window !== "undefined" ? window.location.pathname : "";

  const resolvedActiveKey =
    activeKey ||
    (currentPath === "/vendor-emails"
      ? "email-dispatch"
      : currentPath === "/whatsapp"
        ? "whatsapp"
        : currentPath === "/admin/email-history"
          ? "email-tracker"
          : currentPath === "/enquiryMapper"
            ? "buyer-seller-email"
            : currentPath === "/demo-req"
              ? "erp-tracker"
              : currentPath.startsWith("/admin/products") ||
                  currentPath.startsWith("/admin/add-product")
                ? "aggregate-product"
                : "dashboard");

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

  const handleNavClick = (item) => {
    setMobileOpen(false);
    if (onSelectTab && item.tabId) {
      onSelectTab(item.tabId);
      return;
    }
    if (item.path) {
      navigate(item.path);
    }
  };

  const navGroups = [
    {
      label: "Overview & Leads",
      items: [
        {
          key: "dashboard",
          label: "Dashboard",
          icon: LayoutDashboard,
          tabId: "dashboard",
          path: "/admin",
        },
        {
          key: "erp",
          label: "ERP Requests",
          icon: ClipboardList,
          tabId: "erp",
          path: "/admin?tab=erp",
        },
        {
          key: "buyingselling",
          label: "Buying & Selling",
          icon: Building2,
          tabId: "buyingselling",
          path: "/admin?tab=buyingselling",
        },
        {
          key: "subscription",
          label: "Subscription Inquiries",
          icon: CreditCard,
          tabId: "subscription",
          path: "/admin?tab=subscription",
        },
        {
          key: "globaltrade",
          label: "Global Trade Connect",
          icon: Globe,
          tabId: "globaltrade",
          path: "/admin?tab=globaltrade",
        },
      ],
    },
    {
      label: "Modules & Outreach",
      items: [
        {
          key: "aggregate-product",
          label: "Aggregate Product",
          icon: PackagePlus,
          path: "/admin/products/add",
          highlight: true,
        },
        {
          key: "email-dispatch",
          label: "Email Dispatch",
          icon: Mail,
          path: "/vendor-emails",
        },
        {
          key: "whatsapp",
          label: "Whatsapp Broadcast",
          icon: MessageSquare,
          path: "/whatsapp",
        },
        {
          key: "email-tracker",
          label: "Email Tracker",
          icon: History,
          path: "/admin/email-history",
        },
        {
          key: "buyer-seller-email",
          label: "Buyer Seller Email",
          icon: Send,
          path: "/enquiryMapper",
        },
        {
          key: "erp-tracker",
          label: "ERP Tracker",
          icon: CalendarClock,
          path: "/demo-req",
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
        aria-label="Admin navigation sidebar"
      >
        <div className="adm-sb-head">
          <div
            className="adm-brand"
            onClick={() =>
              onSelectTab ? onSelectTab("dashboard") : navigate("/admin")
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectTab ? onSelectTab("dashboard") : navigate("/admin");
              }
            }}
            title="Synergy5M Admin Dashboard"
          >
            <div className="adm-brand-mark" style={customBranding?.companyLogo ? { background: "#ffffff", padding: "3px" } : undefined}>
              {customBranding?.companyLogo ? (
                <img
                  src={customBranding.companyLogo}
                  alt={customBranding.companyName || "Company Logo"}
                  style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "6px" }}
                />
              ) : (
                "S5"
              )}
            </div>
            {!collapsed && (
              <div className="adm-brand-text">
                <div className="adm-brand-title">{customBranding?.companyName || "Synergy 5M"}</div>
                <div className="adm-brand-sub">Admin Console</div>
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
                    onClick={() => handleNavClick(item)}
                    className={`adm-nav-item ${isActive ? "is-active" : ""} ${
                      item.highlight && !isActive ? "is-highlight" : ""
                    }`}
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
