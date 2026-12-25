import React from "react";
import { useNavigate } from "react-router-dom";
// import { Send } from "lucide-react";
import GlobalTradeSidebarLayout from "./components/GlobalTradeSidebarLayout";
import GlobalTradeConnectPanel from "./components/GlobalTradeConnectPanel";
import { clearAdminSession } from "./AdminAuthGuard";

/**
 * Dedicated Global Trade Connect workspace entry page (Vendor List + dedicated sidebar).
 */
export default function GlobalTradeHub() {
  const navigate = useNavigate();

  return (
    <GlobalTradeSidebarLayout
      title="Global Trade Connect — Vendor List"
      subtitle="Review registered Indian & International companies, HS codes, FTA target markets & verification workflow"
      activeKey="vendors"
      onLogout={() => clearAdminSession(navigate)}
    // headerActions={
    //   <button
    //     type="button"
    //     onClick={() => navigate("/admin/global-trade-connect/send-enquiry")}
    //     style={{
    //       display: "inline-flex",
    //       alignItems: "center",
    //       gap: "6px",
    //       padding: "8px 14px",
    //       borderRadius: "8px",
    //       border: "none",
    //       background: "#f45b18",
    //       color: "#ffffff",
    //       fontWeight: 700,
    //       fontSize: "13px",
    //       cursor: "pointer",
    //     }}
    //   >
    //     <Send size={14} /> Send Enquiry
    //   </button>
    // }
    >
      <GlobalTradeConnectPanel
        onUnauthorized={() => clearAdminSession(navigate)}
      />
    </GlobalTradeSidebarLayout>
  );
}
