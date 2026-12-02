# Design System & UX/UI Specification (DESIGN.md)
## Synergy5M B2B Demand Pooling & Collective Procurement Consortium Platform

**Document Version:** 1.0.0  
**Status:** Approved / Single Source of Truth for UX/UI & Front-End Engineering  
**Target Reference:** [PRD.md](file:///c:/Nikita/Synergy5m-Website/PRD.md)  
**Author:** Senior Product Designer & UX/UI Design Systems Architect  
**Last Updated:** November 2026  

---

## 1. Visual Direction & Design Principles

### 1.1 Visual Direction
Synergy5M is an enterprise-grade industrial procurement platform where industrial buyers (SMEs, factories) and Tier-1 manufacturers transact tens of millions of rupees in bulk raw materials (polymers, chemicals, solvents, metals). 

The visual direction is grounded in **Industrial Precision, High Information Density, and Institutional Credibility**. It deliberately eschews trendy, lightweight consumer SaaS tropes (no playful floating blobs, no neon gradients, no low-contrast gray text, no generic cartoon illustrations). Instead, it adopts the aesthetic of high-performance financial terminals and professional supply chain ERPs:
- **Crisp, structural borders** separating complex data points.
- **High-contrast, accessible typography** with tabular figures for instant financial comparison.
- **Purposeful color coding** that immediately signals commercial rank (`L1`, `L2`, `L3`), cost differentials, and transaction states.
- **Compact, information-dense grids** that allow sourcing committees to analyze multi-vendor bids without infinite vertical scrolling.

### 1.2 Core Design Principles

1. **High Signal-to-Noise Ratio (Data Over Decoration)**  
   Every visual element must serve a commercial purpose. Data points such as Net Landed Price, Minimum Order Quantity (MOQ), Delivery Lead Time, and Payment Terms are prioritized over decorative framing.

2. **Absolute Mathematical Transparency**  
   Procurement managers make decisions based on landed unit economics. The interface must always make cost formulation explicit:
   $$\text{Basic Price} + \text{Freight} + \text{Platform Fee} + \text{GST} = \text{Net Landed Unit Price}$$
   Never obscure fees, margins, or tax components behind generic tooltips.

3. **Defensive Anti-Disintermediation by Design**  
   The UI structurally separates buyer identity from supplier view. The design system enforces anonymous representation (`"Verified Buyer from [Location]"`) consistently across all tables, badges, modals, and exportable PDFs.

4. **Predictable & Tactile Affordances**  
   Every interactive element (sort headers, split percentage sliders, action triggers, tab buttons) must feature obvious affordances: explicit hover states, active depression states, and clear focus indicators.

5. **Fail-Safe Commercial Workflows**  
   Irreversible actions (awarding a ₹50,00,000 contract, sending counter-rates to suppliers, committing an advance deposit) must require intentional, multi-step confirmation modals with clear impact summaries.

---

## 2. Color Palette & Semantic Tokens

The color architecture is built on a resilient neutral slate scale, accented by **Industrial Enterprise Orange** (`#F97316` / `#EA580C`) representing manufacturing dynamism, and anchored by **Institutional Deep Navy** (`#0F172A`).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 CORE COLOR ARCHITECTURE                                │
├──────────────────────┬────────────────────────┬────────────────────────────────────────┤
│ TOKEN                │ HEX / VALUE            │ SEMANTIC USAGE                         │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Primary Brand        │ #EA580C (Orange 600)   │ Primary action buttons, active tabs,   │
│                      │ #F97316 (Orange 500)   │ brand logo, highlight markers          │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Foundation Dark      │ #0F172A (Slate 900)    │ Primary typography, dark headers,      │
│                      │ #1E293B (Slate 800)    │ navigation bar, table header cells     │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Surface Canvas       │ #F8FAFC (Slate 50)     │ Global application background canvas   │
│ Surface Panel        │ #FFFFFF (White)        │ Card bodies, active table cells, modal │
│ Surface Muted        │ #F1F5F9 (Slate 100)    │ Table alternate rows, input backgrounds│
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Borders & Dividers   │ #E2E8F0 (Slate 200)    │ Standard structural card/table borders │
│                      │ #CBD5E1 (Slate 300)    │ Active input boundaries, split lines   │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Success / L1 Winner  │ #059669 (Emerald 600)  │ Lowest landed quote (L1), awarded tags,│
│                      │ #ECFDF5 (Emerald 50)   │ confirmed payments, positive savings   │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Info / L2 Runner Up  │ #0284C7 (Sky 600)      │ Secondary competitive bids (L2),       │
│                      │ #F0F9FF (Sky 50)       │ RFQ dispatched notifications           │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Warning / Attention  │ #D97706 (Amber 600)    │ Counter-rate negotiations, 24h quote   │
│                      │ #FFFBEB (Amber 50)     │ expiry warnings, partial allocations   │
├──────────────────────┼────────────────────────┼────────────────────────────────────────┤
│ Danger / Rejection   │ #DC2626 (Red 600)      │ Expired quotes, rejected allocations,  │
│                      │ #FEF2F2 (Red 50)       │ over-allocated volume warnings         │
└──────────────────────┴────────────────────────┴────────────────────────────────────────┘
```

### 2.1 CSS Custom Properties (Design Tokens)

```css
:root {
  /* Surfaces */
  --color-surface-canvas: #f8fafc;
  --color-surface-panel: #ffffff;
  --color-surface-subtle: #f1f5f9;
  --color-surface-hover: #f8fafc;
  --color-surface-active: #e2e8f0;

  /* Typography */
  --color-text-primary: #0f172a;
  --color-text-secondary: #475569;
  --color-text-muted: #64748b;
  --color-text-inverse: #ffffff;

  /* Brand Primary */
  --color-brand-primary: #ea580c;
  --color-brand-hover: #c2410c;
  --color-brand-subtle: #fff7ed;
  --color-brand-border: #fed7aa;

  /* Enterprise Navy */
  --color-navy-deep: #0f172a;
  --color-navy-surface: #1e293b;
  --color-navy-border: #334155;

  /* Borders */
  --border-subtle: #e2e8f0;
  --border-default: #cbd5e1;
  --border-strong: #94a3b8;
  --border-focus: #ea580c;

  /* Commercial Tiers */
  --tier-l1-badge-bg: #ecfdf5;
  --tier-l1-badge-text: #047857;
  --tier-l1-badge-border: #a7f3d0;
  --tier-l1-column-highlight: #f0fdf4;

  --tier-l2-badge-bg: #f0f9ff;
  --tier-l2-badge-text: #0369a1;
  --tier-l2-badge-border: #bae6fd;

  --tier-l3-badge-bg: #f8fafc;
  --tier-l3-badge-text: #475569;
  --tier-l3-badge-border: #e2e8f0;
}
```

---

## 3. Typography System

The platform uses a system font stack focused on legibility across Windows, macOS, and Linux workstations. Tabular numbers (`tnum`) are strictly enforced for commercial data.

```css
font-family-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
font-family-mono: "JetBrains Mono", Consolas, "Courier New", monospace;
```

### 3.1 Type Scale & Application Hierarchy

| Style Token | Size / Line-Height | Weight | Tracking | Primary Usage |
| :--- | :--- | :--- | :--- | :--- |
| `display-lg` | 32px / 1.2 | 800 (Bold) | -0.025em | Main Landing Page Headlines, Consortium ROI Figures |
| `heading-xl` | 24px / 1.25 | 700 (Bold) | -0.02em | Page Headers (`Commercial Evaluation`, `Demand Hub`) |
| `heading-lg` | 18px / 1.3 | 700 (Bold) | -0.015em | Card Section Titles, Modal Headers, Step Dividers |
| `heading-md` | 15px / 1.35 | 600 (Semibold)| -0.01em | Table Column Headers, Form Group Titles |
| `body-md` | 14px / 1.5 | 400 (Regular) | 0.0em | Standard Paragraphs, Vendor Form Explanations |
| `body-medium`| 14px / 1.5 | 500 (Medium) | 0.0em | Primary Table Cell Content, Input Form Values |
| `caption-sm` | 12px / 1.4 | 500 (Medium) | 0.01em | Timestamps, Secondary Metrics, Table Subtitles |
| `overline-xs`| 11px / 1.3 | 700 (Bold) | 0.05em (Caps)| Section Overlines, Category Tags, Small Badges |
| `numeric-data`| 14px / 1.4 | 600 (Semibold)| 0.0em (Mono) | **Prices, Quantities, Currency, GST %, UTRs** |

### 3.2 Numeric Formatting Rule (MANDATORY)
All price fields, quantities, weights, and dates must be rendered with:
```css
font-variant-numeric: tabular-nums;
font-feature-settings: "tnum";
```
This guarantees that numbers in vertically stacked comparison columns align vertically at the decimal point, preventing optical misalignment during quotation audits.

---

## 4. Spacing, Elevation & Layout System

### 4.1 8-Point Spacing Scale
The layout follows a strict 8-point geometric scale (with 4px and 2px steps for micro-spacing):

```
Token      Pixels    Typical Usage
─────────────────────────────────────────────────────────────────
space-05   2px       Table internal micro-gaps, border offsets
space-1    4px       Badge padding, icon-to-label inline gaps
space-2    8px       Compact button padding, form input vertical gap
space-3    12px      Card inner padding (compact), table cell padding
space-4    16px      Standard container padding, grid gaps
space-5    20px      Section gap in standard forms, toolbar spacing
space-6    24px      Modal inner padding, master page lateral margins
space-8    32px      Major dashboard section vertical gutters
space-12   48px      Page footer margin, major workflow separators
space-16   64px      Landing page hero vertical padding
```

### 4.2 Elevation & Shadow Tokens
To prevent hazy, ungrounded UI, shadows are subtle and accompanied by 1px containment borders.

```css
/* Elevation 0: Flat with border */
--shadow-flat: none;
border: 1px solid var(--border-subtle);

/* Elevation 1: Table Rows & Cards */
--shadow-low: 0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 1px 2px -1px rgba(15, 23, 42, 0.02);

/* Elevation 2: Active Drawers, Sticky Toolbars & Popovers */
--shadow-medium: 0 4px 6px -1px rgba(15, 23, 42, 0.08), 0 2px 4px -2px rgba(15, 23, 42, 0.04);

/* Elevation 3: Modals & Confirmation Overlays */
--shadow-high: 0 20px 25px -5px rgba(15, 23, 42, 0.12), 0 8px 10px -6px rgba(15, 23, 42, 0.06);
```

### 4.3 Layout Grid Containers

| Container Type | Max Width | Lateral Padding | Application Scope |
| :--- | :--- | :--- | :--- |
| **Enterprise Fluid** | `100%` (Unconstrained) | `24px` (Desktop) / `16px` (Mobile) | Commercial Evaluation Matrix, Dispatched RFQ Master Table |
| **Standard Workspace** | `1440px` (Centered) | `32px` (Desktop) / `16px` (Mobile) | Collective Buy Catalog, Buyer Offer View, Admin Product List |
| **High-Compliance Form**| `840px` (Centered) | `24px` | Vendor Supply Offer Form, Buyer PO Upload & Escrow Form |
| **Modal Dialog** | `560px` – `720px` | `24px` | Single Award Modal, Counter-Rate Modal, Split Award Engine |

---

## 5. Reusable Component Specifications

### 5.1 Buttons & Action Triggers

```
┌────────────────────────────────────────────────────────────────────────┐
│                        BUTTON COMPONENT VARIANTS                       │
├─────────────┬────────────────────────────┬─────────────────────────────┤
│ VARIANT     │ STYLING SPECIFICATION      │ USAGE CONTEXT               │
├─────────────┼────────────────────────────┼─────────────────────────────┤
│ Primary     │ Solid Orange (#EA580C)     │ "Award Quote", "Submit Bid",│
│             │ Text: White (#FFFFFF)      │ "Confirm Allocation"        │
├─────────────┼────────────────────────────┼─────────────────────────────┤
│ Secondary   │ White (#FFFFFF) Body       │ "Counter-Offer", "Export",  │
│             │ Border: 1px (#CBD5E1)      │ "Toggle Compare View"       │
│             │ Text: Slate 800 (#1E293B)  │                             │
├─────────────┼────────────────────────────┼─────────────────────────────┤
│ Split Action│ Deep Navy (#0F172A) Body   │ "Multi-Source Split",       │
│             │ Text: White (#FFFFFF)      │ "Issue Master PO"           │
├─────────────┼────────────────────────────┼─────────────────────────────┤
│ Destructive │ Solid Crimson (#DC2626)    │ "Reject Bid", "Cancel Round"│
│             │ Text: White (#FFFFFF)      │                             │
├─────────────┼────────────────────────────┼─────────────────────────────┤
│ Ghost / Icon│ Transparent Body           │ Table row actions, modal    │
│             │ Hover: Slate 100 (#F1F5F9) │ close buttons, print icons  │
└─────────────┴────────────────────────────┴─────────────────────────────┘
```

#### Size Specifications:
- **Small (`btn-sm`):** Height: `32px`, Padding: `0 12px`, Font: `12px / 600`, Radius: `6px`. (Used inside table action cells).
- **Medium (`btn-md`):** Height: `40px`, Padding: `0 16px`, Font: `13.5px / 600`, Radius: `8px`. (Default standard button).
- **Large (`btn-lg`):** Height: `48px`, Padding: `0 24px`, Font: `15px / 700`, Radius: `9px`. (Hero CTAs and final checkout submit).

### 5.2 Status Badges & Ranking Indicators
Badges must feature an icon, high-contrast label, and distinct container styling.

```
[● L1 Best Match]  -> Background: #ECFDF5 | Text: #047857 | Border: 1px solid #A7F3D0
[● L2 Runner-Up]   -> Background: #F0F9FF | Text: #0369A1 | Border: 1px solid #BAE6FD
[● Split Award]    -> Background: #FAF5FF | Text: #7E22CE | Border: 1px solid #E9D5FF
[● RFQ Dispatched] -> Background: #EFF6FF | Text: #1D4ED8 | Border: 1px solid #BFDBFE
[● Under Review]   -> Background: #FFFBEB | Text: #B45309 | Border: 1px solid #FDE68A
[● Expired / Lost] -> Background: #FEF2F2 | Text: #B91C1C | Border: 1px solid #FECACA
```

### 5.3 Enterprise Horizontal Comparison Matrix Table
The core of the commercial evaluation engine (`/commercial-evaluation`). It maps the procurement spreadsheet model into a responsive web data table.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              COMPARISON TABLE ANATOMY                                  │
├─────────────────┬───────────────────┬───────────────────┬──────────────────────────────┤
│ FIXED HEADER 1  │ SUPPLIER DETAILS  │ [1] Supplier A    │ [2] Supplier B               │
├─────────────────┼───────────────────┼───────────────────┼──────────────────────────────┤
│ FIXED HEADER 2  │ SPEC / GRADE      │ Prime Virgin K-67 │ Industrial Grade             │
├─────────────────┼───────────────────┼───────────────────┼──────────────────────────────┤
│ ROW 1 (PRICE)   │ Basic Price (UOM) │ ₹ 88.00 / kg      │ ₹ 91.50 / kg                 │
│ ROW 2 (QTY)     │ Quantity Offered  │ 500 MT (100%)     │ 300 MT (60%)                 │
│ ROW 3 (FREIGHT) │ Freight Scope     │ Included          │ Extra (+₹2.50)               │
│ ROW 4 (FEE)     │ Platform Fee      │ ₹ 1.50 (1.5%)     │ ₹ 1.50 (1.5%)                │
│ ROW 5 (GST)     │ GST (18%)         │ ₹ 16.11           │ ₹ 17.19                      │
├─────────────────┼───────────────────┼───────────────────┼──────────────────────────────┤
│ HIGHLIGHT ROW   │ NET LANDED PRICE  │ ₹ 105.61 / kg     │ ₹ 112.69 / kg                │
├─────────────────┼───────────────────┼───────────────────┼──────────────────────────────┤
│ RANKING ROW     │ COMPOSITE SCORE   │ 94.5 Pts [L1] ★   │ 81.2 Pts [L2]                │
├─────────────────┼───────────────────┼───────────────────┼──────────────────────────────┤
│ ACTION ROW      │ SOURCING DECISION │ [ Award Quote ]   │ [ Request Counter-Rate ]     │
└─────────────────┴───────────────────┴───────────────────┴──────────────────────────────┘
```

#### Table Component Structural Rules:
1. **Sticky Header & Fixed Column:** Header rows remain pinned at the top on vertical scroll (`position: sticky; top: 0; z-index: 20`). The first column ("Commercial Parameter") remains pinned on horizontal scroll (`position: sticky; left: 0; z-index: 10`).
2. **Best Fit (L1) Visual Accentuation:** The winning supplier's entire vertical column is tinted with `var(--tier-l1-column-highlight)` (`#F0FDF4`), with a top accent bar (3px solid `#059669`) and an explicit `★ L1 BEST VALUE` badge.
3. **Right-Aligned Numeric Cells:** All financial values, quantities, and percentages must align to the right edge with a uniform 16px right cell padding. Parameter labels align left.

### 5.4 Metric / Stat Cards
Used on the Admin Dashboard and Opportunity View.
- **Card Anatomy:**
  - Header: Subtitle / Overline label (11px uppercase bold) + Right status pill.
  - Value: Prominent tabular metric (28px bold, Slate 900).
  - Footer: Contextual badge or delta comparison (e.g., `+150 MT today` or `₹5/kg below market`).
  - Container: 1px border (`#E2E8F0`), 12px border radius, subtle hover lift (`translateY(-1px)`).

---

## 6. Navigation, Controls & Form Design

### 6.1 Application Top Navigation Bar (`.soh-navbar`)
- **Height:** 64px fixed.
- **Layout:** Sticky top, full width, 1px border bottom (`#E2E8F0`), background `#FFFFFF`.
- **Left Cluster:**
  - Brand Mark: 38x38px icon with orange gradient (`#F97316` to `#EA580C`).
  - Wordmark: "SYNERGY5M" (16.5px, bold, Slate 900) + Sub-label ("B2B CONSORTIUM PROCUREMENT", 11px orange bold).
- **Center Cluster:**
  - Segmented Workflow Tabs: `Dispatched RFQs (N)`, `Submitted Quotes (N)`, `Commercial Evaluation`. Active tab highlighted with orange underline indicator and pill counter.
- **Right Cluster:**
  - Quick Search input (keyboard shortcut `/`).
  - "New Product Round" action button (`+ Add Collective Product`).
  - User session profile badge.

### 6.2 Form Design Patterns

```
┌────────────────────────────────────────────────────────────────────────┐
│                        FORM FIELD DESIGN ANATOMY                       │
├────────────────────────────────────────────────────────────────────────┤
│  FIELD LABEL                                           (Optional / Req)│
│  Offered Basic Unit Price *                                            │
│  ┌───────────────────────────────────────────────┬───────────────────┐ │
│  │ 88.50                                         │ INR / kg          │ │
│  └───────────────────────────────────────────────┴───────────────────┘ │
│  Helper: Ex-Works factory rate excluding freight and GST.              │
└────────────────────────────────────────────────────────────────────────┘
```

1. **Input Affix Addons:** When capturing commercial data, units of measure (`INR`, `MT`, `Days`, `%`) must be physically attached inside the input border as a suffix or prefix container (`background: #F8FAFC; border-left: 1px solid #CBD5E1`).
2. **Real-Time Dynamic Math Preview Card:**  
   In the Vendor Offer Submission (`/supply-offer`) and Buyer Allocation (`/buyer/offer`), the form must display a persistent, live-updating summary panel. As the user types their basic price or changes freight selection, the summary reflects:
   - Basic Total: `Basic Price × Quantity`
   - Estimated Freight: `Extra / Included`
   - Platform Fee (1.5%): `Calculated Value`
   - Applicable GST (18%): `Calculated Value`
   - **Grand Landed Total:** Rendered in large bold text (`#0F172A`).
3. **Validation States:**
   - Default: Border `#CBD5E1`, Background `#FFFFFF`.
   - Focus: Border `#EA580C`, Box shadow `0 0 0 3px rgba(234, 88, 12, 0.15)`.
   - Error: Border `#DC2626`, Box shadow `0 0 0 3px rgba(220, 38, 38, 0.15)`, error message rendered in 12px red font below field with warning icon.
   - Disabled / Read-Only: Border `#E2E8F0`, Background `#F1F5F9`, Cursor `not-allowed`.

---

## 7. Loading, Empty & Error States

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                           SYSTEM STATE SPECIFICATIONS                          │
├─────────────┬─────────────────────────────────┬────────────────────────────────┤
│ STATE       │ VISUAL MANIFESTATION            │ UX REQUIREMENT                 │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Loading     │ Skeleton shimmer with matching  │ Zero layout shift (CLS < 0.05).│
│ (Initial)   │ height & cell dimensions        │ Never blank the screen.        │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Loading     │ Button spinner (Lucide Loader2) │ Retain original button width;  │
│ (Action)    │ with disabled opacity (0.75)    │ prevent accidental double-tap. │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Empty       │ Centered 48px muted icon,       │ Contextual next step button:   │
│ Table       │ concise headline, secondary     │ e.g., "Dispatch RFQ to Vendors"│
│             │ explanation                     │ or "Publish Product Round".    │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Partial     │ Warning banner at table top:    │ Clear notification with button │
│ Data Load   │ "Failed to sync latest quotes." │ to "Retry Sync".               │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Form Submit │ Inline error banner above       │ Auto-scroll smoothly to first  │
│ Validation  │ primary action button           │ invalid input field.           │
├─────────────┼─────────────────────────────────┼────────────────────────────────┤
│ Expired     │ High-contrast warning card      │ "This negotiation window       │
│ Token       │ with institutional contact link │ expired on [Date]."            │
└─────────────┴─────────────────────────────────┴──────────────────────────────┘
```

### 7.1 Skeleton Loader Standards
Skeletons use a subtle linear pulse animation across `#F1F5F9` to `#E2E8F0`:
```css
@keyframes skeleton-shimmer {
  0% { background-color: #f1f5f9; }
  50% { background-color: #e2e8f0; }
  100% { background-color: #f1f5f9; }
}
.skeleton-cell {
  animation: skeleton-shimmer 1.6s ease-in-out infinite;
  border-radius: 4px;
}
```

---

## 8. Interactions, Transitions & Micro-Animations

To maintain enterprise speed, animations must be purposeful, crisp, and fast ($< 250\text{ms}$). Avoid gratuitous bounce or float physics.

```
Action / Event           Duration   Easing Function             Visual Transformation
─────────────────────────────────────────────────────────────────────────────────────────────
Button Hover / Focus     150ms      ease-out                    Background color shifts 8% darker
Card Elevation Hover     200ms      cubic-bezier(0.16, 1, 0.3, 1) translateY(-2px), shadow increases
Modal Entrance           220ms      cubic-bezier(0.16, 1, 0.3, 1) Scale (0.97 -> 1.0), Opacity (0 -> 1)
Modal Exit               180ms      ease-in                     Scale (1.0 -> 0.98), Opacity (1 -> 0)
Table Row Expand / Accordion 200ms  ease-out                    Max-height expand without clipping
Tab Switch Transition    150ms      ease-in-out                 Underline slide + content fade-in
```

### 8.1 Accessibility & Reduced Motion
All animations must respect operating system accessibility settings:
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 9. Responsive Behavior & Breakpoint Grid

The application serves factory procurement managers in mobile field offices, logistics hubs, and desktop workstation command centers.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 RESPONSIVE BREAKPOINTS                                 │
├──────────────┬──────────────────┬──────────────────────────────────────────────────────┤
│ BREAKPOINT   │ QUERY            │ LAYOUT TRANSFORMATION ADAPTATION                     │
├──────────────┼──────────────────┼──────────────────────────────────────────────────────┤
│ Mobile       │ < 640px (sm)     │ • Navigation collapses to hamburger drawer           │
│              │                  │ • Comparison Table switches to stacked cards         │
│              │                  │ • Buttons expand to 100% full width                  │
│              │                  │ • Sticky bottom checkout bar for buyer acceptance    │
├──────────────┼──────────────────┼──────────────────────────────────────────────────────┤
│ Tablet       │ 640px – 1024px   │ • Two-column structured forms                        │
│              │ (md / lg)        │ • Table displays horizontal scroll with pinned       │
│              │                  │   first column ("Parameter Name")                    │
│              │                  │ • Filters collapse into a slide-over drawer          │
├──────────────┼──────────────────┼──────────────────────────────────────────────────────┤
│ Desktop      │ 1024px – 1440px  │ • Standard full desktop experience                   │
│              │ (xl)             │ • Full comparison grid visible without pagination    │
│              │                  │ • Multi-column forms (3 columns for commercial math) │
├──────────────┼──────────────────┼──────────────────────────────────────────────────────┤
│ Ultra-Wide   │ > 1440px (2xl)   │ • Unconstrained fluid table view                     │
│              │                  │ • Up to 6 competing vendor columns side-by-side      │
└──────────────┴──────────────────┴──────────────────────────────────────────────────────┘
```

---

## 10. Accessibility Requirements (WCAG 2.1 AA)

1. **Color Contrast:**  
   All textual elements must exceed standard WCAG 2.1 AA contrast ratios:
   - Normal text ($< 18\text{px}$): Minimum **$4.5:1$** against background.
   - Large text ($\ge 18\text{px}$ or $14\text{px}$ bold): Minimum **$3:1$**.
   - Input borders and interactive controls: Minimum **$3:1$** against adjacent surfaces.
2. **Keyboard Focus Rings:**  
   Never suppress focus outlines. All interactive elements must show a distinct, high-contrast outline on keyboard tab navigation:
   ```css
   :focus-visible {
     outline: 2px solid #ea580c;
     outline-offset: 2px;
   }
   ```
3. **Screen Reader Semantics:**  
   - Tables must use standard tabular semantics (`<table>`, `<thead>`, `<tbody>`, `<th scope="col">`, `<th scope="row">`).
   - Comparison headers must declare vendor names as column scopes.
   - Ranking badges must provide aria-labels (e.g., `<span aria-label="Ranked L1: Lowest Landed Unit Price">L1</span>`).
4. **Touch Target Size:**  
   All tap targets on touch devices must be at least **$44 \times 44\text{px}$** with adequate spacing to prevent accidental mis-taps.

---

## 11. Page-Level Layout Guidance

### 11.1 Collective Buying Showcase (`/collective-buy`)
- **Structure:**
  1. *Hero Banner:* Industrial dark navy background (`#0F172A`), white typography, showcasing active aggregate purchasing volume and consortium savings counter.
  2. *Category Filter Bar:* Horizontal scrollable pill buttons (`All Categories`, `Polymers`, `Solvents`, `Chemicals`, `Metals`).
  3. *Product Grid:* 3-column responsive card layout.
  4. *Card Anatomy:*
     - Product Title + Grade badge.
     - Progress bar showing current pooled MT vs. minimum threshold.
     - Platform Fee badge (e.g., `1.5% Success Fee`).
     - "Join Collective Pool" action button.

### 11.2 Vendor Supply Offer Portal (`/supply-offer?rfq=...`)
- **Structure:**
  1. *Header Card:* Clean summary displaying RFQ Reference Number, Product Name, Grade, and Masked Delivery Clusters (`Destination: Pune, Gujarat · Total Demand: 100 MT`).
  2. *Two-Column Input Layout:*
     - Left Column (70%): Commercial Form (Basic Price, Offered Qty, Validity, Freight Scope, GST %, Payment Terms).
     - Right Column (30%): Persistent Sticky Cost Breakdown Card (`soh-calc-card`), updating automatically with every keystroke to show Net Landed Unit Price and Total Contract Value.
  3. *Footer Section:* Formal vendor declaration checkbox + Primary Submit button.

### 11.3 Commercial Evaluation Hub (`/commercial-evaluation`)
- **Structure:**
  1. *Toolbar Row:* Product round dropdown selector, destination filter, sort control (`Smart Fit`, `Price: Low to High`, `Fastest Lead Time`), and View Toggle (`Table Matrix` vs `Cards`).
  2. *Comparison Grid Container:* Unconstrained fluid full-width container with sticky headers and pinned parameter column.
  3. *Action Row:* One-click triggers embedded directly in each vendor column footer:
     - `Award Quotation` (Opens Single Award Modal).
     - `Request Counter-Rate` (Opens Counter-Offer Modal).
     - `Split Allocation` (Opens Multi-Source Split Modal).

### 11.4 Buyer Proforma Allocation View (`/buyer/offer/:allocationId`)
- **Structure:**
  1. *Success Banner:* Emerald themed alert: "Bulk Discount Rate Secured via Synergy5M Consortium".
  2. *Allocated Quota Summary:* Highlighted metric cards (Allocated Tonnage, Base Rate, Freight, Platform Fee, Total Landed Unit Price).
  3. *Document Preview:* Official printable proforma invoice layout with print trigger button (`@media print` styled).
  4. *Action Section:* 72-hour countdown warning + PO upload drag-and-drop zone + Bank RTGS advance transfer instructions.

---
*End of Design System & UX/UI Specification (DESIGN.md)*
