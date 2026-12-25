import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ClipboardList,
  Building2,
  CalendarClock,
  Layers,
  PackagePlus,
  Mail,
  Users,
  FileSpreadsheet,
  Globe2,
  ArrowUpRight,
} from "lucide-react";

const PIE_PALETTE = [
  "#0e7c86",
  "#ea580c",
  "#2563eb",
  "#10b981",
  "#7c3aed",
  "#f59e0b",
];

/**
 * Interactive SVG Donut / Pie chart for status & lead-channel proportions.
 */
function AdminDonutChart({ data = [], centerLabel = "Total" }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const total = data.reduce((acc, item) => acc + (Number(item.value) || 0), 0);

  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 74;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "20px", flexWrap: "wrap", justifyContent: "center" }}>
      <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Distribution pie chart">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#eef2f6"
            strokeWidth="26"
          />
          {total > 0 &&
            data.map((slice, idx) => {
              const val = Number(slice.value) || 0;
              if (val <= 0) return null;
              const segLen = (val / total) * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segLen;
              const isHover = hoveredIdx === idx;
              return (
                <circle
                  key={slice.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={slice.color || PIE_PALETTE[idx % PIE_PALETTE.length]}
                  strokeWidth={isHover ? 31 : 26}
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                  style={{ cursor: "pointer", transition: "stroke-width 0.16s ease" }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            textAlign: "center",
            padding: "0 24px",
          }}
        >
          <span style={{ fontSize: "24px", fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>
            {hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx].value : total}
          </span>
          <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 600, marginTop: "3px" }}>
            {hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx].label : centerLabel}
          </span>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: "170px", display: "flex", flexDirection: "column", gap: "8px" }}>
        {data.map((item, idx) => {
          const val = Number(item.value) || 0;
          const pct = total > 0 ? Math.round((val / total) * 100) : 0;
          const color = item.color || PIE_PALETTE[idx % PIE_PALETTE.length];
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "6px 10px",
                borderRadius: "8px",
                background: hoveredIdx === idx ? "#f1f5f9" : "transparent",
                cursor: "default",
                fontSize: "12.5px",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#334155", fontWeight: 600 }}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
                {item.label}
              </span>
              <span style={{ color: "#0f172a", fontWeight: 700 }}>
                {val} <span style={{ color: "#64748b", fontWeight: 500 }}>({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Interactive SVG Multi-Series Line Chart for 6-month inquiry trends.
 */
function AdminLineChart({ months = [] }) {
  const [hoverMonthIdx, setHoverMonthIdx] = useState(null);

  const series = [
    { key: "erp", label: "ERP Trials", color: "#0e7c86" },
    { key: "business", label: "Buying & Selling", color: "#ea580c" },
    { key: "demo", label: "Demo Requests", color: "#2563eb" },
    { key: "collective", label: "Collective Buy", color: "#10b981" },
  ];

  const width = 560;
  const height = 225;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = months.flatMap((m) => series.map((s) => Number(m[s.key]) || 0));
  const maxVal = Math.max(4, ...allVals);

  const getX = (idx) =>
    months.length <= 1 ? padL + plotW / 2 : padL + (idx / (months.length - 1)) * plotW;
  const getY = (val) => padT + plotH - (val / maxVal) * plotH;

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", marginBottom: "10px" }}>
        {series.map((s) => (
          <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 600, color: "#334155" }}>
            <span style={{ width: 10, height: 3, borderRadius: 99, background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Monthly inquiries line chart">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH - t * plotH;
          const tick = Math.round(t * maxVal);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#64748b">
                {tick}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          if (months.length === 0) return null;
          const points = months.map((m, i) => `${getX(i)},${getY(Number(m[s.key]) || 0)}`).join(" ");
          return (
            <g key={s.key}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
              {months.map((m, i) => (
                <circle
                  key={`${s.key}-${m.monthKey}`}
                  cx={getX(i)}
                  cy={getY(Number(m[s.key]) || 0)}
                  r={hoverMonthIdx === i ? 5 : 3.5}
                  fill="#ffffff"
                  stroke={s.color}
                  strokeWidth="2.2"
                />
              ))}
            </g>
          );
        })}

        {months.map((m, i) => (
          <g key={m.monthKey}>
            <text x={getX(i)} y={height - 10} textAnchor="middle" fontSize="11" fill="#475569" fontWeight="600">
              {m.label}
            </text>
            <rect
              x={getX(i) - 26}
              y={padT}
              width="52"
              height={plotH + 16}
              fill="transparent"
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoverMonthIdx(i)}
              onMouseLeave={() => setHoverMonthIdx(null)}
            />
          </g>
        ))}
      </svg>

      {hoverMonthIdx !== null && months[hoverMonthIdx] && (
        <div
          style={{
            marginTop: "6px",
            padding: "8px 12px",
            borderRadius: "8px",
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            fontSize: "12px",
            color: "#334155",
            display: "flex",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <strong>{months[hoverMonthIdx].label}:</strong>
          {series.map((s) => (
            <span key={s.key}>
              <span style={{ color: s.color, fontWeight: 700 }}>{s.label}:</span>{" "}
              {months[hoverMonthIdx][s.key] || 0}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Interactive SVG Vertical Bar Graph for module counts and outreach reach.
 */
function AdminBarChart({ bars = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const width = 620;
  const height = 230;
  const padL = 40;
  const padR = 16;
  const padT = 24;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(5, ...bars.map((b) => Number(b.value) || 0));
  const step = bars.length > 0 ? plotW / bars.length : plotW;
  const barW = Math.min(44, step * 0.56);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Platform volume bar chart">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = padT + plotH - t * plotH;
        const tick = Math.round(t * maxVal);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#64748b">
              {tick}
            </text>
          </g>
        );
      })}

      {bars.map((b, idx) => {
        const val = Number(b.value) || 0;
        const barH = maxVal > 0 ? (val / maxVal) * plotH : 0;
        const x = padL + idx * step + (step - barW) / 2;
        const y = padT + plotH - barH;
        const isHover = hoverIdx === idx;
        return (
          <g
            key={b.label}
            style={{ cursor: "pointer" }}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <rect
              x={x}
              y={y}
              width={barW}
              height={Math.max(2, barH)}
              rx="6"
              fill={b.color || "#0e7c86"}
              opacity={isHover ? 1 : 0.88}
            />
            <text
              x={x + barW / 2}
              y={Math.max(14, y - 6)}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="700"
              fill="#0f172a"
            >
              {val}
            </text>
            <text
              x={x + barW / 2}
              y={height - 16}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              fill="#475569"
            >
              {b.shortLabel || b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Admin overview dashboard with KPI count blocks and Pie, Line, and Bar charts.
 */
export default function AdminDashboardOverview({
  stats,
  loading,
  onRefresh,
  onSelectTab,
}) {
  const navigate = useNavigate();
  const [pieMode, setPieMode] = useState("channels");

  const erp = stats?.erpTrials || { total: 0, approved: 0, rejected: 0, pending: 0 };
  const biz = stats?.businessEnquiries || { total: 0, buyers: 0, sellers: 0, both: 0, approved: 0, rejected: 0, pending: 0 };
  const demo = stats?.demoRequests || { total: 0, approved: 0, rejected: 0, pending: 0 };
  const subs = stats?.subscriptionInquiries || { total: 0, byPlan: [] };
  const gtc = stats?.globalTrade || { total: 0, verified: 0, underReview: 0, submitted: 0 };
  const col = stats?.collective || { products: 0, enquiries: 0, offers: 0, allocations: 0 };
  const out = stats?.outreach || { vendors: 0, emailBatches: 0, emailsSent: 0, emailsFailed: 0 };
  const monthlyTrend = stats?.monthlyTrend || [];

  const cards = [
    {
      title: "ERP Trial Requests",
      value: erp.total,
      meta: `${erp.pending} Pending · ${erp.approved} Approved`,
      color: "#0e7c86",
      bg: "#f0fdfa",
      icon: ClipboardList,
      action: () => onSelectTab("erp"),
    },
    {
      title: "Business Connect Leads",
      value: biz.total,
      meta: `${biz.buyers} Buyers · ${biz.sellers} Sellers · ${biz.both} Both`,
      color: "#ea580c",
      bg: "#fff7ed",
      icon: Building2,
      action: () => onSelectTab("buyingselling"),
    },
    {
      title: "ERP Demo Tracker",
      value: demo.total,
      meta: `${demo.pending} Pending · ${demo.approved} Approved`,
      color: "#2563eb",
      bg: "#eff6ff",
      icon: CalendarClock,
      action: () => navigate("/demo-req"),
    },
    {
      title: "Subscription Inquiries",
      value: subs.total,
      meta: subs.byPlan[0] ? `Top: ${subs.byPlan[0].plan}` : "View & manage plan inquiries",
      color: "#7c3aed",
      bg: "#f5f3ff",
      icon: FileSpreadsheet,
      action: () => onSelectTab("subscription"),
    },
    {
      title: "Global Trade Connect",
      value: gtc.total,
      meta: `${gtc.verified} Verified · ${gtc.underReview} In Review`,
      color: "#062f63",
      bg: "#eff6ff",
      icon: Globe2,
      action: () => navigate("/admin/global-trade-connect"),
    },
    {
      title: "Aggregate Products",
      value: col.products,
      meta: `${col.enquiries} Collective Enquiries`,
      color: "#0f766e",
      bg: "#ecfdf5",
      icon: PackagePlus,
      action: () => navigate("/admin/products/add"),
    },
    {
      title: "Supply Offers & Alloc.",
      value: col.offers,
      meta: `${col.allocations} Buyer Allocations`,
      color: "#d97706",
      bg: "#fffbeb",
      icon: Layers,
      action: () => navigate("/supply-offers"),
    },
    {
      title: "Potential Vendors",
      value: out.vendors,
      meta: "Directory reach for RFQs",
      color: "#0284c7",
      bg: "#f0f9ff",
      icon: Users,
      action: () => navigate("/vendor-emails"),
    },
    {
      title: "Emails Dispatched",
      value: out.emailsSent,
      meta: `${out.emailBatches} Batches · ${out.emailsFailed} Failed`,
      color: "#16a34a",
      bg: "#f0fdf4",
      icon: Mail,
      action: () => navigate("/admin/email-history"),
    },
  ];

  const channelPieData = [
    { label: "ERP Trials", value: erp.total, color: "#0e7c86" },
    { label: "Buyers", value: biz.buyers, color: "#ea580c" },
    { label: "Sellers", value: biz.sellers, color: "#2563eb" },
    { label: "Buyer + Seller", value: biz.both, color: "#7c3aed" },
    { label: "Demo Requests", value: demo.total, color: "#10b981" },
    { label: "Plan Inquiries", value: subs.total, color: "#f59e0b" },
  ];

  const statusPieData = [
    {
      label: "Pending Review",
      value: erp.pending + biz.pending + demo.pending,
      color: "#f59e0b",
    },
    {
      label: "Approved / Active",
      value: erp.approved + biz.approved + demo.approved,
      color: "#10b981",
    },
    {
      label: "Rejected",
      value: erp.rejected + biz.rejected + demo.rejected,
      color: "#ef4444",
    },
  ];

  const barData = [
    { label: "ERP Trials", shortLabel: "ERP Trials", value: erp.total, color: "#0e7c86" },
    { label: "Business Connect", shortLabel: "Biz Leads", value: biz.total, color: "#ea580c" },
    { label: "Demo Req", shortLabel: "Demos", value: demo.total, color: "#2563eb" },
    { label: "Plan Inquiries", shortLabel: "Plans", value: subs.total, color: "#7c3aed" },
    { label: "Agg Products", shortLabel: "Products", value: col.products, color: "#0f766e" },
    { label: "Collective Enq", shortLabel: "Coll. Enq", value: col.enquiries, color: "#10b981" },
    { label: "Supply Offers", shortLabel: "Offers", value: col.offers, color: "#d97706" },
    { label: "Emails Sent", shortLabel: "Emails", value: out.emailsSent, color: "#16a34a" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>


      {/* KPI Count Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "14px",
        }}
      >
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.action}
              style={{
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "16px 18px",
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
                transition: "transform 0.15s ease, box-shadow 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                <span
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "9px",
                    background: card.bg,
                    color: card.color,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon size={18} />
                </span>
                <ArrowUpRight size={15} color="#94a3b8" />
              </div>
              <div>
                <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#64748b" }}>{card.title}</div>
                <div style={{ fontSize: "26px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                  {card.value.toLocaleString("en-IN")}
                </div>
                <div style={{ fontSize: "11.5px", color: "#475569", marginTop: "4px" }}>{card.meta}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Line Chart + Pie / Donut Chart */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "16px",
        }}
      >
        <section
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "18px 20px",
            boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
          }}
        >
          <div style={{ marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700, color: "#0f172a" }}>
              6-Month Inquiry &amp; Lead Trend (Line Chart)
            </h3>
            <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#64748b" }}>
              Monthly incoming volume across ERP trials, business enquiries, demos, and collective buying.
            </p>
          </div>
          <AdminLineChart months={monthlyTrend} />
        </section>

        <section
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "18px 20px",
            boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", marginBottom: "14px", flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700, color: "#0f172a" }}>
                Lead Mix &amp; Approval Ratio (Pie Chart)
              </h3>
              <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#64748b" }}>
                Switch between source channels and approval status breakdown.
              </p>
            </div>
            <div style={{ display: "inline-flex", background: "#f1f5f9", padding: "3px", borderRadius: "8px", gap: "3px" }}>
              <button
                type="button"
                onClick={() => setPieMode("channels")}
                style={{
                  border: "none",
                  borderRadius: "6px",
                  padding: "5px 10px",
                  fontSize: "11.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  background: pieMode === "channels" ? "#0e7c86" : "transparent",
                  color: pieMode === "channels" ? "#ffffff" : "#475569",
                }}
              >
                Channels
              </button>
              <button
                type="button"
                onClick={() => setPieMode("status")}
                style={{
                  border: "none",
                  borderRadius: "6px",
                  padding: "5px 10px",
                  fontSize: "11.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  background: pieMode === "status" ? "#0e7c86" : "transparent",
                  color: pieMode === "status" ? "#ffffff" : "#475569",
                }}
              >
                Statuses
              </button>
            </div>
          </div>

          <AdminDonutChart
            data={pieMode === "channels" ? channelPieData : statusPieData}
            centerLabel={pieMode === "channels" ? "Total Leads" : "All Requests"}
          />
        </section>
      </div>

      {/* Bar Graph */}
      <section
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          padding: "18px 20px",
          boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700, color: "#0f172a" }}>
              Cross-Module Activity Comparison (Bar Graph)
            </h3>
            <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#64748b" }}>
              Total records across onboarding, subscription plans, collective sourcing, and email dispatch.
            </p>
          </div>
          {subs.byPlan.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {subs.byPlan.map((p) => (
                <span
                  key={p.plan}
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 600,
                    background: "#fff7ed",
                    color: "#c2410c",
                    border: "1px solid #fed7aa",
                    padding: "4px 9px",
                    borderRadius: "999px",
                  }}
                >
                  {p.plan}: {p.count}
                </span>
              ))}
            </div>
          )}
        </div>
        <AdminBarChart bars={barData} />
      </section>
    </div>
  );
}
