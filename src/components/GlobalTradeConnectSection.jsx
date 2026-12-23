import React from "react";
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  FileSpreadsheet,
  Globe2,
  Handshake,
  Scale,
} from "lucide-react";
import "./GlobalTradeConnect.css";

const CORE_CAPABILITIES = [
  {
    title: "Buyer-Seller Matching",
    desc: "Match products, 6/8-digit HS codes, grades, MOQ volumes, payment terms, and target markets.",
    Icon: Handshake,
  },
  {
    title: "HSN Duty Comparison",
    desc: "Compare standard import duties, FTA/CEPA preferential tariffs, and rules of origin.",
    Icon: Scale,
  },
  {
    title: "Global Enquiry Board",
    desc: "Verified international buyers post requirements across India & FTA partner corridors.",
    Icon: ClipboardCheck,
  },
  {
    title: "Supplier Quotations",
    desc: "Respond with currency pricing, Incoterms (EXW–DDP), lead time, and technical documents.",
    Icon: FileSpreadsheet,
  },
  {
    title: "Trade Intelligence",
    desc: "Country-wise demand trends, partner registrations, and live trade agreement updates.",
    Icon: BarChart3,
  },
];

const PRIORITY_FTA_CORRIDORS = [
  "UAE CEPA",
  "Australia ECTA",
  "EFTA TEPA (CH/NO/IS/LI)",
  "UK CETA",
  "Oman CEPA",
  "Mauritius CECPA",
  "ASEAN FTA",
  "Japan CEPA",
  "South Korea CEPA",
  "Singapore CECA",
  "SAFTA",
  "EU • US • Global",
];

export default function GlobalTradeConnectSection({ onOpenRegistration }) {
  return (
    <section
      id="global-trade-connect"
      className="gtc-section section-wrap dark-anchor"
    >
      <div className="gtc-top-bar">
        <div className="gtc-kicker">05</div>

        <button
          type="button"
          className="gtc-blink-banner"
          onClick={onOpenRegistration}
        >
          <span className="gtc-blink-dot" aria-hidden="true" />
          <span>
            We Are Actively Creating Global Trade Connect — Launching Soon! Click to Pre-Register as a Vendor
          </span>
        </button>
      </div>

      <div className="gtc-heading-grid">
        <div>
          <h2 className="gtc-title">GLOBAL TRADE CONNECT</h2>
          <div className="gtc-subtitle">
            India &amp; International Business Connect
          </div>
          <p className="gtc-desc">
            Connecting Indian manufacturers with global buyers and international
            manufacturers with Indian buyers. Register your company, showcase
            unlimited products with HSN codes and technical specifications,
            define target FTA countries and commercial terms, and unlock early
            verified trade matching.
          </p>

          <div className="gtc-cta-row">
            <button
              type="button"
              className="gtc-primary-btn"
              onClick={onOpenRegistration}
            >
              Vendor Login / Early Registration <ArrowRight size={16} />
            </button>
          </div>
        </div>

        <div className="gtc-fta-panel">
          <div className="gtc-fta-panel-title">
            <Globe2 size={17} />
            <span>Priority Trade Agreement &amp; Global Corridors</span>
          </div>
          <div className="gtc-fta-chips">
            {PRIORITY_FTA_CORRIDORS.map((item) => (
              <span className="gtc-fta-chip" key={item}>
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="gtc-pillars-grid">
        {CORE_CAPABILITIES.map(({ title, desc, Icon }) => (
          <article
            className="gtc-pillar-card"
            key={title}
            onClick={onOpenRegistration}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenRegistration();
              }
            }}
          >
            <span className="gtc-pillar-icon">
              <Icon size={22} />
            </span>
            <h4>{title}</h4>
            <p>{desc}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
