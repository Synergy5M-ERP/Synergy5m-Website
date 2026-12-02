# Product Requirements Document (PRD)
## Synergy5M B2B Demand Pooling & Collective Procurement Consortium Platform

**Document Version:** 1.0.0  
**Status:** Approved / Source of Truth for Engineering & AI Coding Agents  
**Target Architecture:** Node.js / Express Backend • React.js Single-Page Application (SPA) • Microsoft Azure SQL Database  
**Author:** Senior Product Manager & Software Architect  
**Last Updated:** November 2026  

---

## 1. Executive Summary & Value Proposition

### 1.1 Executive Summary
Synergy5M is a specialized B2B Aggregate Business & Demand Pooling Consortium platform designed for industrial procurement (chemicals, polymers, raw materials, solvents, packaging, and manufacturing commodities). 

In traditional industrial supply chains, small-to-medium enterprises (SMEs) purchase materials individually at small volumes, paying premium retail pricing, high logistical overhead, and unfavorable credit terms. Conversely, Tier-1 manufacturers, large importers, and refineries prefer dealing exclusively in massive, container-load volumes and reject or deprioritize small inquiries due to high sales and billing overhead.

Synergy5M solves this asymmetry by mathematically pooling fragmented SME purchase inquiries into single, high-volume Requests for Quotation (RFQs). By negotiating with primary producers using aggregated consortium leverage, the platform unlocks wholesale Tier-1 pricing, distributes volume to buyers, provides structured commercial evaluation, and secures monetization via compulsory platform fees and transaction spreads.

### 1.2 Core Value Proposition

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 THE SYNERGY5M FLYWHEEL                                │
├──────────────────────────┬─────────────────────────────┬───────────────────────────────┤
│    INDUSTRIAL BUYERS     │     SYNERGY5M CONSORTIUM    │     TIER-1 MANUFACTURERS      │
├──────────────────────────┼─────────────────────────────┼───────────────────────────────┤
│ • Tier-1 Bulk Pricing    │ • Compulsory Platform Fee   │ • Zero Customer Acq Cost (CAC)│
│ • Aggregated Logistics   │   (Domestic & Import %)     │ • Single Consolidated PO      │
│ • Verified Spec / Quality│ • Trade Spread Monetization │ • Guaranteed Escrow Advance   │
│ • Access to Raw Materials│ • Anti-Disintermediation    │ • Clear Demand Forecasting    │
│   at Lower MOQs          │   Mediation Protection      │ • Multi-Location Drop-off     │
└──────────────────────────┴─────────────────────────────┴───────────────────────────────┘
```

1. **For Industrial Buyers (SMEs & Processors):**
   - Access factory-direct bulk discount rates previously reserved for Fortune 500 conglomerates.
   - Lower effective Minimum Order Quantities (MOQ) via cooperative volume pooling.
   - Transparent price formulation (Base Price + Freight + Mandatory Platform Fee + GST).

2. **For Tier-1 Manufacturers & Authorized Distributors:**
   - Single-point sales interface: Receive one massive 500 MT – 5,000 MT bulk inquiry instead of managing dozens of individual micro-buyers.
   - Guaranteed payment security via consortium-backed escrow advances and confirmed purchase orders.
   - Clear multi-destination logistics schedules.

3. **For Synergy5M Platform Operators:**
   - **Monetization Guarantee:** Automated calculation and compulsory deduction of Platform Success Fees (e.g., 1.5% Domestic / 2.0% Import) on every metric ton transacted.
   - **Anti-Disintermediation Engine:** Buyer names and direct contact details remain masked (`"Verified Buyer from [Location]"`) until commercial allocation is locked, preventing direct supplier bypass.
   - **Network Sticky Effect:** Proprietary multi-factor quotation scoring engine and allocation engine.

### 1.3 Target User Personas

| Persona | Primary Goal | Key Pain Points | System Role |
| :--- | :--- | :--- | :--- |
| **Industrial Buyer** *(Procurement Mgr / SME Owner)* | Purchase certified raw materials at wholesale bulk pricing with flexible credit. | Paying 10–25% premiums on small orders; high shipping costs; unreliable local traders. | `BUYER` (Public / Authenticated) |
| **Category Seller** *(Manufacturer / Tier-1 Trader)* | Move high tonnage with minimal sales overhead and guaranteed payments. | High customer acquisition cost (CAC) for SMEs; credit default risks; fragmented dispatch orders. | `VENDOR` (Tokenized Access) |
| **Platform Sourcing Admin** *(Category Manager / Sourcing Ops)* | Aggregate demand, solicit competitive quotes, evaluate margins, and award allocations. | Manual spreadsheet comparisons; communication leaks; disintermediation risk; price tracking. | `ADMIN` (RBAC Protected) |
| **Finance & Escrow Admin** | Collect buyer advances, verify purchase orders, issue Master POs, and disburse supplier funds. | Payment delays; unverified UTR numbers; reconciling split allocations against single master invoices. | `FINANCE_ADMIN` (Internal) |

---

## 2. Core User Journeys & End-to-End Workflow

The platform operates across a 9-step, 2-phase lifecycle spanning Demand Discovery through to Financial Settlement.

```mermaid
flowchart TD
    subgraph Phase1["PHASE 1: DEMAND DISCOVERY & QUOTATION SOURCING"]
        S1["Step 1: Admin Adds Collective Product<br/>(Catalog Publishing & Platform Fee Setup)"] --> S2["Step 2: Multiple Buyers Submit Inquiries<br/>(Demand Pooling & Volume Aggregation)"]
        S2 --> S3["Step 3: Admin Consolidates & Issues Bulk RFQ<br/>(Dispatch to Verified Category Vendors)"]
        S3 --> S4["Step 4: Sellers Submit Structured Quotations<br/>(Pricing, Freight, Capacity, Credit Terms)"]
    end

    subgraph Phase2["PHASE 2: COMMERCIAL EVALUATION, ALLOCATION & SETTLEMENT"]
        S4 --> S5["Step 5: Commercial Evaluation & Decision Engine<br/>(Single Award / Price Revision / Multi-Source Split)"]
        S5 --> S6["Step 6: Buyer Quota Allocation & Proforma Offers<br/>(Dispatch Landed Price Offers to Buyers)"]
        S6 --> S7["Step 7: Buyer Order Acceptance & Advance Escrow<br/>(PO Upload & Advance Deposit)"]
        S7 --> S8["Step 8: Back-to-Back Master PO to Manufacturer<br/>(Consortium Issues Production Order)"]
        S8 --> S9["Step 9: Dispatch, Logistics, GRN & Final Settlement<br/>(Delivery, Platform Fee Retention & Payout)"]
    end
```

### 2.1 Step-by-Step Operational Journeys

#### Step 1: Admin Catalog Publishing
- **Actor:** Platform Admin / Category Manager
- **Action:** Creates product round in `/admin/add-product` with SKU, Category, Grade/Specs, Min/Max pooling thresholds, Round Opening/Closing Dates, and compulsory Platform Success Fee % (Domestic and Import).
- **Outcome:** Product transitions to `Open for Enquiries` in `[CollectiveProducts]` and appears on `/collective-buy`.

#### Step 2: Buyer Demand Pooling
- **Actor:** Industrial Buyers
- **Action:** Buyers browse `/collective-buy`, select an active commodity, specify Required Quantity (MT/Kg), Delivery City/State, and Arrival Deadline.
- **Outcome:** Row added to `[CollectiveEnquiries]`. Total pooled demand increments in real-time. System sends auto-acknowledgement email to buyer (`"Your requirement is pooled"`).

#### Step 3: RFQ Aggregation & Dispatch
- **Actor:** Platform Sourcing Admin
- **Action:** Admin navigates to `/admin/opportunity-view`, reviews pooled demand clusters, selects candidate vendors from `[Potential_Vendor]`, and triggers `POST /api/send-enquiry-email`.
- **Outcome:** Unique RFQ (`RFQ-CB-YYYY-XXXX`) logged in `[SentSupplyOffers]`. Selected vendors receive an email containing a secure tokenized quotation link (`/supply-offer?rfq=...`). Buyer company identities are masked as `"Verified Buyer from [Location]"`.

#### Step 4: Seller Quotation Submission
- **Actor:** Invited Supplier / Manufacturer
- **Action:** Seller accesses `/supply-offer?rfq=...`, inputs Quotation Ref, Unit Basic Price, Offered Capacity, Freight Scope, GST %, Payment Terms (Advance % / Credit Days), Delivery Lead Time, and Validity.
- **Outcome:** Quotation stored in `[SupplyOfffertbl]`. System generates quotation PDF (`/supply-offer/view?offerRef=...`) and sends confirmation email to vendor with CC to Synergy5M operations.

#### Step 5: Commercial Evaluation & Sourcing Decision
- **Actor:** Sourcing Committee / Admin
- **Action:** Admin accesses `/commercial-evaluation` or `/supply-offers?tab=evaluation`. The system computes composite scores (0–100) across Net Landed Price, Proximity, Lead Time, Credit Terms, and Capacity. Admin chooses:
  - **Option A (Single Award):** Full volume awarded to winning supplier (`L1`).
  - **Option B (Counter-Offer / Price Revision):** System dispatches counter-rate request to vendor.
  - **Option C (Multi-Source Split):** Volume split (e.g., 60% to Vendor A, 40% to Vendor B) for risk mitigation.
- **Outcome:** `[SupplyOfffertbl]` status updated to `Awarded` or `Under Negotiation`.

#### Step 6: Buyer Quota Allocation & Proforma Formulation
- **Actor:** Platform Allocation Engine / Admin
- **Action:** Platform maps awarded vendor pricing to registered buyers in `[CollectiveOffers]`:
  $$\text{Buyer Landed Price} = \text{Seller Base Price} + \text{Freight} + \text{Platform Fee} + \text{GST}$$
- **Outcome:** System emails time-sensitive (48–72 hr) Proforma Offers (`/buyer/offer/:allocationId`) to each participating buyer.

#### Step 7: Buyer Order Acceptance & Advance Escrow Deposit
- **Actor:** Buyer
- **Action:** Buyer accepts allocated quota, uploads corporate Purchase Order (PO) PDF, and remits advance deposit (10–20%) via Bank Transfer / RTGS / Payment Gateway.
- **Outcome:** `[OrderBookingTbl]` created with status `Advance Secured`. Synergy5M Finance receives verification trigger.

#### Step 8: Master Purchase Order Issued to Manufacturer
- **Actor:** Synergy5M Finance & Operations
- **Action:** Synergy5M issues back-to-back Master PO to winning supplier covering 100% of pooled demand and remits required supplier advance payment.
- **Outcome:** Logged in `[MasterPurchaseOrders]`. Supplier schedules production and dispatch against the provided multi-destination delivery manifest.

#### Step 9: Dispatch, Quality Acceptance (GRN) & Settlement
- **Actor:** Seller $\rightarrow$ Logistics $\rightarrow$ Buyer $\rightarrow$ Synergy5M Finance
- **Action:** Material dispatched with E-Way Bill and Certificate of Analysis (COA). Buyer inspects material at destination and uploads Goods Receipt Note (GRN). Buyer pays remaining 80% balance.
- **Outcome:** Synergy5M retains its Platform Success Fee, disburses balance to supplier, and marks transaction `Delivered & Completed`.

---

## 3. Core User Stories & Acceptance Criteria

### US-1: Demand Aggregation
- **As an** Industrial Buyer,
- **I want to** pool my raw material requirements with other buyers for a specific product,
- **So that** I qualify for Tier-1 factory volume discount pricing.
- **Acceptance Criteria:**
  - Given an active round on `/collective-buy`, when a buyer inputs quantity $\ge \text{Min Qty}$, delivery pincode, and contact details, then an enquiry record is created in `[CollectiveEnquiries]` and the public pool demand meter increments.
  - An email confirmation must be dispatched within 60 seconds with pool reference details.
  - Buyer's identity must remain invisible to external competitors and vendors.

### US-2: Disintermediation-Protected RFQ Dispatch
- **As a** Sourcing Administrator,
- **I want to** dispatch a single bulk RFQ to multiple verified vendors with masked buyer profiles,
- **So that** vendors provide factory-direct bulk pricing without attempting to bypass the platform.
- **Acceptance Criteria:**
  - When the admin selects multiple enquiries and triggers dispatch, the email and web view must display destination clusters and volumes only (e.g., `"Buyer 1: 50 MT to Pune, Maharashtra"`).
  - The vendor email must contain a unique, non-guessable tokenized link pre-populating RFQ Reference, Product Name, and Total Demand.
  - Dispatches must be auditable in `[SentSupplyOffers]`.

### US-3: Structured Multi-Factor Quotation Submission
- **As a** Category Supplier,
- **I want to** submit a granular commercial quote with tiered payment terms and freight scopes,
- **So that** my quotation can be evaluated accurately against competing offers.
- **Acceptance Criteria:**
  - Form must validate that Basic Price, Validity Date, Offered Capacity, and Payment Terms are complete.
  - Form must automatically compute Net Landed Value based on user selections (Freight Included vs. Extra, GST 18%, Platform Fee).
  - On submission, an official PDF view (`/supply-offer/view?offerRef=...`) must be generated instantly.

### US-4: Multi-Factor Commercial Evaluation Matrix
- **As a** Sourcing Committee Member,
- **I want to** compare competing quotations in both a horizontal spreadsheet matrix and analytical cards with automated L1/L2/L3 scoring,
- **So that** I can transparently select the best supplier or negotiate counter-rates.
- **Acceptance Criteria:**
  - The evaluation view must display all bids side-by-side matching the enterprise matrix layout (Supplier Name, Basic Price, Freight, GST, Net Landed Unit Price, Credit Terms, Delivery Lead Time).
  - The system must rank quotes using the 100-point algorithm, clearly highlighting the Best Fit (L1) vendor.
  - The admin must have one-click modals to: (1) Award Quote, (2) Submit Counter-Rate, or (3) Execute Multi-Source Split.

### US-5: Transparent Buyer Quota Allocation
- **As an** Industrial Buyer,
- **I want to** receive an itemized allocation proforma showing my secured unit price and savings,
- **So that** I can issue my purchase order and deposit escrow funds with confidence.
- **Acceptance Criteria:**
  - System generates unique allocation records in `[CollectiveOffers]` linking `EnquiryId` to `SupplyOfferId`.
  - Proforma view must show factory base price, freight, platform fee, GST, and net landed price per unit.
  - Acceptance token must expire after 72 hours if no payment or PO is submitted.

---

## 4. Functional Requirements & Feature Specifications

### 4.1 Module 1: Product Catalog & Round Management
- **FR-1.1:** Admin shall create products with: Title, Category (Polymers, Chemicals, Metals, Packaging), Grade/Variant (e.g., K-67, PVC Resin), SKU, HSN Code, UOM (MT, Kg, Liters), Min/Max Pooling Quantity, Round Opening and Closing Timestamps.
- **FR-1.2 Compulsory Platform Fee:** Admin must define default Domestic Success Fee % (e.g., 1.5%) and Import Success Fee % (e.g., 2.0%). Product cannot be published without both fee fields populated.
- **FR-1.3 Round Lifecycle Engine:** Product states:
  - `Draft`: Initial setup, hidden from public.
  - `Open for Enquiries`: Publicly accepting buyer demand.
  - `Under RFQ`: Demand threshold met; vendor bidding active.
  - `Evaluation & Allocation`: Quotations being scored; proformas issued.
  - `Closed / Fulfilled`: Master PO executed or round expired.

### 4.2 Module 2: Demand Pooling & Buyer Inquiry Engine
- **FR-2.1:** Public showcase (`/collective-buy`) displays active rounds with real-time pooled tonnage meters, countdown timers, and minimum volume triggers.
- **FR-2.2:** Inquiry form enforces company name, GSTIN (optional for initial pooling, mandatory at PO stage), delivery location (City, State, Pincode), target arrival date, and demanded quantity.
- **FR-2.3 Auto-Aggregation:** Real-time calculation:
  $$\text{Total Pooled Demand} = \sum \text{Enquiry Quantity for Product Round}$$
- **FR-2.4 Anti-Leak Mechanism:** Public and vendor-facing views must never display real buyer names, phone numbers, or corporate emails.

### 4.3 Module 3: RFQ Aggregation & Multi-Vendor Dispatch
- **FR-3.1:** Opportunity Management (`/admin/opportunity-view`) groups buyer inquiries by product and geographical clusters.
- **FR-3.2 Vendor Directory Querying:** Admin can filter vendors from `[Potential_Vendor]` by:
  - Product Category
  - Source (`DOMESTIC` vs `INTERNATIONAL`)
  - Verification Rating / Supply History
- **FR-3.3 Batch RFQ Generation:** Generating an RFQ creates a unique tracking code `RFQ-CB-[YEAR]-[RANDOM_SEQ]`.
- **FR-3.4 Secure Vendor Link Generation:** Generates tokenized URLs carrying `rfq`, `vendorEmail`, `product`, `demand`, and `destinations`.
- **FR-3.5 Audit Logging:** Every dispatched email is logged in `[SentSupplyOffers]` with full payload metadata, timestamp, and vendor ID.

### 4.4 Module 4: Vendor Quotation & Bid Intake Portal
- **FR-4.1:** Responsive vendor portal accessible without mandatory user registration via secure tokenized RFQ link.
- **FR-4.2 Commercial Data Fields:**
  - Vendor Quotation Reference No. (e.g., `QT-2026-4077`)
  - Offer Validity Period (Days / Expiry Date)
  - Offered Quantity (Full pool quantity or partial supply)
  - Minimum Order Quantity (MOQ)
  - Unit Basic Price (Ex-Works / Basic INR or USD)
  - Price Basis: `Ex-Works`, `FOR Destination`, `CIF Port`
  - Freight Scope: `Included in Basic Price` vs `Extra Freight per UOM`
  - Applicable GST Rate (0%, 5%, 12%, 18%, 28%)
  - Delivery Lead Time (Days from PO confirmation to dispatch)
  - Expected Dispatch Date & Delivery Date
  - Payment Terms: Advance % (0% to 100%), Credit Days (0 to 90 days), Letter of Credit (LC) / Bank Guarantee (BG)
- **FR-4.3 Commercial Math Engine:** Real-time client and server validation:
  $$\text{Net Landed Unit Price} = \text{Basic Unit Price} + \text{Freight per Unit} + \text{Platform Fee per Unit}$$
  $$\text{Total Basic Value} = \text{Basic Unit Price} \times \text{Offered Quantity}$$
  $$\text{GST Amount} = (\text{Total Basic Value} + \text{Freight Total}) \times \frac{\text{GST Rate}}{100}$$
  $$\text{Grand Total Order Value} = \text{Total Basic Value} + \text{Freight Total} + \text{GST Amount}$$
- **FR-4.4 Quotation PDF Generator:** Upon submission, an official, printable quotation document is compiled and accessible at `/supply-offer/view?offerRef=[REF]`.

### 4.5 Module 5: Commercial Evaluation & Comparison Matrix
- **FR-5.1 Central Hub (`/commercial-evaluation`):**
  - **Tab 1: Dispatched RFQs:** History of sent consortium RFQs, vendor recipient counts, and response status.
  - **Tab 2: Submitted Offers:** Feed of incoming vendor quotations with quick-action drawers.
  - **Tab 3: Commercial Evaluation:** Side-by-side comparative matrix.
- **FR-5.2 Comparative Layouts:**
  - **Enterprise Horizontal Matrix:** Direct mapping of the procurement quotation sheet:
    - *Header Row:* Supplier Details (Source, Vendor No, Name, Country, UOM, Quote No, Date, Payment Terms, Price Basis, Validity, MOQ).
    - *Product Specs Row:* Product Code, Description, Spec / Grade.
    - *Commercial Breakdown Rows:* Basic Price, Offered Qty, Discount %, Discount Value, Net Price, GST %, GST Value, Freight, Net Landed Unit Price, Supplier Rating (L1, L2, L3).
  - **Analytical Card View:** Collapsible cards highlighting unit landed cost, MOQ, lead time, and credit duration.
- **FR-5.3 Multi-Factor Composite Scoring Algorithm (100 Points):**

| Factor | Weight | Evaluation Logic |
| :--- | :---: | :--- |
| **Net Landed Price** | **40 Pts** | Lowest landed price ($P_{\min}$) gets 40 pts. Others scored as: $40 \times \frac{P_{\min}}{P_{\text{vendor}}}$ |
| **Logistics & Location Match** | **20 Pts** | Factory/Warehouse proximity to buyer clusters; freight-included score bonus. |
| **Delivery Lead Time** | **15 Pts** | Fastest dispatch turnaround gets 15 pts; deductions for every 7 days delay. |
| **Payment & Credit Terms** | **15 Pts** | 30–60 days credit = 15 pts; 100% advance = 5 pts. |
| **Capacity vs Demand** | **10 Pts** | Capacity $\ge 100\%$ pooled demand = 10 pts; proportional for partial capacity. |

- **FR-5.4 Sourcing Action Modals:**
  - **Award Single Vendor:** Marks winning quote `Awarded`; locks round for allocation.
  - **Submit Counter-Rate:** Admin specifies target price (e.g., ₹85/kg vs ₹90/kg) and remarks; dispatches renegotiation email to supplier with link to `/supply-offer?mode=revise&counterRate=...`.
  - **Multi-Source Split:** Allows splitting aggregate volume between two or more vendors (e.g., 60% to L1 Vendor at ₹88/kg, 40% to L2 Vendor at ₹89/kg) to balance supply risk. Validates that $\sum \text{Split Percentages} = 100\%$.

### 4.6 Module 6: Buyer Quota Allocation & Proforma Engine
- **FR-6.1 Allocation Formulation:** Once a vendor quote is awarded (or split-awarded), platform maps volume to registered buyer enquiries in `[CollectiveOffers]`:
  $$\text{Buyer Allocated Qty} = \text{Enquiry Qty} \times \frac{\text{Awarded Capacity}}{\text{Total Pooled Demand}}$$
- **FR-6.2 Buyer Landed Price Calculation:** Computes buyer-specific final unit price including allocated freight to their specific city/plant + compulsory Synergy5M platform fee + 18% GST.
- **FR-6.3 Proforma Offer Email Dispatch:** Dispatches personalized notification emails to all allocated buyers with button linking to `/buyer/offer/:allocationId`.
- **FR-6.4 Proforma Acceptance Page:** Displays complete cost breakdown, volume allocated, delivery timeline, and escrow deposit instructions. Valid for 72 hours.

### 4.7 Module 7: Buyer Order Acceptance & Advance Escrow Deposit
- **FR-7.1 Order Confirmation:** Buyer confirms allocation quota online.
- **FR-7.2 Purchase Order Attachment:** Enforces upload of buyer's official corporate Purchase Order (PDF/DOCX, max 10MB).
- **FR-7.3 Advance Escrow Payment:**
  - Captures payment mode: RTGS/NEFT Bank Transfer, Letter of Credit (LC), or Payment Gateway.
  - For Bank Transfer: Captures UTR / Transaction Reference Number, Bank Name, Remittance Date, and Payment Slip attachment.
- **FR-7.4 Order Booking Creation:** Creates record in `[OrderBookingTbl]` with `Status = 'Advance Secured'`.

### 4.8 Module 8: Back-to-Back Master PO Execution
- **FR-8.1 Back-to-Back Guarantee:** Synergy5M issues one Master Purchase Order to the winning manufacturer for the cumulative pooled volume.
- **FR-8.2 Delivery Manifest Attachment:** Master PO includes a delivery schedule specifying truckload drops per destination cluster without disclosing buyer pricing terms.
- **FR-8.3 Advance Remittance:** Synergy5M Finance issues manufacturer advance from escrow account.
- **FR-8.4 Record Logging:** Logged in `[MasterPurchaseOrders]`.

### 4.9 Module 9: Dispatch, Logistics, Quality GRN & Settlement
- **FR-9.1 Dispatch Notification:** Supplier uploads E-Way Bill Number, Transporter LR (Lorry Receipt) Number, Truck Numbers, and Certificate of Analysis (COA).
- **FR-9.2 Milestone Tracking:** Status updates: `Dispatched` $\rightarrow$ `In Transit` $\rightarrow$ `Delivered at Plant`.
- **FR-9.3 Goods Receipt Note (GRN):** Buyer inspects shipment at plant gate, records accepted weight and quality pass, and uploads signed GRN / Weight Bridge Slip.
- **FR-9.4 Financial Settlement & Fee Retention:**
  - Buyer remits remaining 80% balance to Synergy5M escrow account.
  - Synergy5M automatically retains its calculated Platform Success Fee and margin spread.
  - Synergy5M releases final balance payment to the manufacturer.
  - Transaction closed in `[OrderBookingTbl]`.

---

## 5. Non-Functional Requirements (NFRs)

### 5.1 Performance & Scalability
- **NFR-1.1 Page Load Speed:** Core pages (`/collective-buy`, `/commercial-evaluation`, `/supply-offer`) must achieve First Contentful Paint (FCP) $< 1.2\text{s}$ and Time to Interactive (TTI) $< 2.0\text{s}$ on standard 4G broadband connections.
- **NFR-1.2 API Response Time:** All read endpoints (`/api/supply-offers/sent`, `/api/supply-offers/submitted`) must respond in $< 350\text{ms}$ under a load of 100 concurrent requests.
- **NFR-1.3 Database Query Efficiency:** Database tables (`[CollectiveEnquiries]`, `[SentSupplyOffers]`, `[SupplyOfffertbl]`, `[OrderBookingTbl]`) must maintain clustered primary keys and non-clustered indexes on `RFQReference`, `OfferReference`, `ProductId`, and `Status`.

### 5.2 Security & Anti-Disintermediation
- **NFR-2.1 Buyer Anonymity (Anti-Disintermediation):** At no point during the inquiry, RFQ, quotation, or evaluation stages shall a vendor have access to a buyer's company name, email address, phone number, or exact billing address. All RFQs must display sanitized buyer tags (e.g., `"Verified Industrial Buyer #B-104 · Pune Hub"`).
- **NFR-2.2 Tokenized Access:** Quotation links (`/supply-offer?rfq=...`) must use cryptographically signed tokens or non-sequential identifiers to prevent URL enumeration and competitive price snooping.
- **NFR-2.3 Role-Based Access Control (RBAC):** Admin endpoints (`/admin/*`, `/api/admin/*`, `/commercial-evaluation`) must be protected by authentication guards (`AdminAuthGuard`), verifying session tokens.
- **NFR-2.4 Data Encryption:** All communication must be strictly enforced over HTTPS (TLS 1.3). Database connections to Azure SQL must use Encrypted Connection Strings with certificate validation. Sensitive files (Buyer POs, Vendor COAs) must be stored with secure randomized filenames in protected storage buckets.

### 5.3 Reliability, Auditability & Fault Tolerance
- **NFR-3.1 Transactional Integrity:** Allocation creation, order booking, and status updates must execute within ACID database transactions. A failure to update one buyer allocation must roll back the entire batch.
- **NFR-3.2 Email Delivery Queue & Retries:** SMTP dispatches must log every outbound email in `[EmailDispatchHistory]`. In the event of an SMTP gateway timeout, failed dispatches must be flagged with `DeliveryStatus = 'Failed'` and queued for automated exponential retry (up to 3 attempts).
- **NFR-3.3 Immutability of Submitted Quotes:** Once a vendor submits a quotation, that specific record in `[SupplyOfffertbl]` is immutable. If a price revision or counter-offer is negotiated, a new quotation version is generated, maintaining a full audit trail.

---

## 6. Page & Screen Architecture

```
SYNERGY5M PLATFORM ROUTE MAP
├── Public Marketplace & Buyer Portal
│   ├── /                                      (NewLandingPage.jsx - Consortium Overview)
│   ├── /collective-buy                        (ProductsOpenForEnquiries.jsx - Live Pooling Rounds)
│   ├── /products-open-for-enquiries           (Alias to /collective-buy)
│   ├── /opportunity/:id                       (OpportunityView.jsx - Single Product Pooling Detail)
│   ├── /buyer/offer/:allocationId             (BuyerOfferViewPage.jsx - Proforma Allocation View)
│   └── /buyer/confirm-order?enqId=...         (Order Confirmation & PO/Escrow Upload)
│
├── Vendor Supply Offer Portal
│   ├── /supply-offer?rfq=...                  (VendorSupplyOfferForm.jsx - Structured Quotation Input)
│   ├── /vendor/supply-offer                   (Direct access to VendorSupplyOfferForm.jsx)
│   ├── /supply-offer/view?offerRef=...        (SupplyOfferViewPage.jsx - Printable Quotation PDF)
│   └── /offer-view/:offerRef                  (Alias to SupplyOfferViewPage.jsx)
│
└── Admin & Sourcing Committee Portal (Protected by AdminAuthGuard)
    ├── /admin/dashboard                       (AdminAddProduct.jsx tab='dashboard')
    ├── /admin/add-product                     (AdminAddProduct.jsx tab='form' - Catalog Publishing)
    ├── /admin/products                        (AdminAddProduct.jsx tab='table' - Product Inventory)
    ├── /admin/collective-enquiries            (AdminAddProduct.jsx tab='enquiries' - Master Pool List)
    ├── /admin/opportunity-view                (OpportunityView.jsx - Demand Clustering & RFQ Dispatch)
    ├── /admin/opportunity-send-to-vendors     (SendEnquiryToVendors.jsx - Vendor Filter & Email Dispatch)
    ├── /supply-offers                         (SupplyOffersHub.jsx - RFQ Dispatch History)
    ├── /submittedoffer                        (SupplyOffersHub.jsx - Vendor Submitted Quotes)
    ├── /commercial-evaluation                 (SupplyOffersHub.jsx tab='evaluation' - Scoring & Allocation)
    ├── /admin/email-history                   (EmailDispatchHistory.jsx - SMTP Delivery Audit)
    └── /enquiryMapper                         (EnquiryMapper.jsx - Category Mapping Tool)
```

### 6.1 Screen Specifications

#### Screen 1: Collective Buy Showcase (`/collective-buy`)
- **Purpose:** Public marketplace listing products open for aggregate buying.
- **Key Elements:**
  - Product Category filters (Polymers, Chemicals, Solvents).
  - Cards showing: Product Name, Grade, Current Pooled Volume (MT), Target Pool Threshold, Progress Bar (%), Days Remaining, Platform Fee badge.
  - "Join Collective Pool" CTA button opening the inquiry capture drawer.

#### Screen 2: Vendor Supply Offer Portal (`/supply-offer?rfq=...`)
- **Purpose:** Fast, friction-free quotation submission for invited vendors.
- **Key Elements:**
  - Header: RFQ Reference ID, Product Name, Aggregated Demand (MT), Destination Cluster summary.
  - Form Section 1: Vendor Quotation No., Offer Validity Date, Offered Supply Qty, MOQ.
  - Form Section 2: Basic Unit Price (INR/USD), Price Basis (Ex-Works / FOR / CIF), Freight Scope (Included vs Extra), Applicable GST Rate (18%).
  - Form Section 3: Delivery Lead Time (Days), Dispatch Date, Payment Terms (Advance % / Credit Days).
  - Form Section 4: Live Net Landed Calculation summary box (Basic + Freight + Platform Fee + GST = Total Order Value).
  - Action: "Submit Official Supply Offer" button.

#### Screen 3: Sourcing Hub & Commercial Evaluation (`/commercial-evaluation`)
- **Purpose:** Sourcing committee control center for scoring bids, negotiating counter-offers, and executing split awards.
- **Key Elements:**
  - Top Filter Bar: Product Round selector, Destination Filter, Sort Criteria (`Smart Score`, `Lowest Landed Price`, `Fastest Lead Time`, `Best Credit Terms`).
  - View Toggle: Enterprise Comparison Table vs. Analytical Cards.
  - Enterprise Comparison Table (Horizontal Grid):
    - Columns: Supplier Details, Product Specs/Grade, Basic Price, Offered Qty, Discount %, Discount Value, Net Price, GST %, GST Value, Freight, Net Landed Unit Price, Supplier Rating (L1, L2, L3).
    - Status Badges: `L1 Best Match`, `L2 Runner Up`, `Awarded`, `Split Award`.
  - Action Triggers:
    - `Award Quotation`: Opens single-award confirmation modal with remark input.
    - `Counter-Rate`: Opens price revision modal to dispatch renegotiation email.
    - `Multi-Source Split`: Opens modal allowing custom percentage split (e.g. 50/50 or 60/40) between top vendors.
  - Stage 7 Tab: Buyer Allocations list with one-click "Generate Allocations" and "Dispatch Proforma Offers".

#### Screen 4: Buyer Proforma Allocation View (`/buyer/offer/:allocationId`)
- **Purpose:** Personalized proforma offer view for allocated buyers.
- **Key Elements:**
  - Congratulations banner highlighting collective discount achieved vs. market spot price.
  - Allocated Quantity (MT), Factory Base Rate, Freight, Compulsory Platform Fee, Total Landed Unit Price.
  - Acceptance countdown timer (72-hour validity).
  - Action Section: "Accept Allocation & Confirm Order", PO File Upload, and Bank Escrow details.

---

## 7. Roles, Permissions & Access Control (RBAC)

| Resource / Action | Public / Guest | Registered Buyer | Invited Vendor | Sourcing Admin | Finance Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Browse Active Products (`/collective-buy`) | Read | Read | Read | Read / Write | Read |
| Submit Purchase Inquiry (Demand Pooling) | Write | Write | No | Write (On-Behalf) | Read |
| View Raw Buyer Names & Direct Contacts | No | Self Only | No | Read | Read |
| Dispatch RFQ to Vendors (`/api/send-enquiry-email`) | No | No | No | Execute | No |
| Access Quotation Form (`/supply-offer?rfq=...`) | No | No | Tokenized Access | Read / Test | No |
| View Submitted Vendor Bids | No | No | Self Only | Read | Read |
| Execute Commercial Award / Counter / Split | No | No | No | Execute | No |
| Access Commercial Evaluation Hub | No | No | No | Read / Write | Read |
| View / Accept Buyer Proforma Allocation | No | Tokenized Access | No | Read | Read |
| Upload Buyer Purchase Order & Advance UTR | No | Tokenized Access | No | Read / Verify | Verify |
| Issue Master PO to Manufacturer | No | No | No | Approve | Execute |
| Final Financial Settlement & Fee Retention | No | No | No | Read | Execute |

---

## 8. Data Architecture & Entity Relationship Schema

The system relies on 7 core relational tables in Microsoft Azure SQL Database (`[dbo]`).

```mermaid
erDiagram
    CollectiveProducts ||--o{ CollectiveEnquiries : receives
    CollectiveProducts ||--o{ SentSupplyOffers : aggregates_into
    SentSupplyOffers ||--o{ SupplyOfffertbl : generates_quotes
    CollectiveEnquiries ||--o{ CollectiveOffers : allocates_to
    SupplyOfffertbl ||--o{ CollectiveOffers : supplies_volume
    CollectiveOffers ||--o{ OrderBookingTbl : confirms_into
    SupplyOfffertbl ||--o{ MasterPurchaseOrders : contracted_via

    CollectiveProducts {
        bigint Id PK
        nvarchar ProductId UK
        nvarchar ProductName
        nvarchar Category
        nvarchar Grade
        nvarchar UOM
        decimal MinEnquiryQty
        decimal DomesticSuccessFeePercent
        decimal ImportSuccessFeePercent
        nvarchar Status
    }

    CollectiveEnquiries {
        bigint Id PK
        nvarchar ProductId FK
        nvarchar CompanyName
        nvarchar ContactPerson
        nvarchar Email
        nvarchar Phone
        decimal RequiredQty
        nvarchar DeliveryLocation
        nvarchar Status
    }

    SentSupplyOffers {
        bigint Id PK
        nvarchar RFQReference UK
        nvarchar ProductId FK
        nvarchar VendorEmail
        nvarchar VendorName
        decimal PooledDemand
        nvarchar SubmitOfferUrl
        datetime DispatchedAt
    }

    SupplyOfffertbl {
        bigint Id PK
        nvarchar OfferReference UK
        nvarchar RFQReference FK
        nvarchar VendorQuotationNo
        nvarchar VendorName
        nvarchar VendorEmail
        decimal BasicUnitPrice
        decimal OfferedQty
        nvarchar PriceBasis
        nvarchar FreightScope
        decimal FreightAmount
        decimal GSTPercent
        decimal LandedUnitPrice
        decimal TotalOrderValue
        int LeadTimeDays
        decimal AdvancePercent
        int CreditDays
        nvarchar Status
    }

    CollectiveOffers {
        bigint Id PK
        nvarchar AllocationReference UK
        bigint EnquiryId FK
        nvarchar OfferReference FK
        decimal AllocatedQty
        decimal FinalLandedUnitPrice
        decimal TotalAllocatedValue
        nvarchar ProformaStatus
    }

    OrderBookingTbl {
        bigint Id PK
        nvarchar BookingReference UK
        nvarchar AllocationReference FK
        nvarchar BuyerPOFilePath
        nvarchar PaymentMode
        nvarchar AdvanceUTRNumber
        decimal AdvanceAmountReceived
        nvarchar PaymentStatus
        nvarchar DeliveryStatus
    }

    MasterPurchaseOrders {
        bigint Id PK
        nvarchar MasterPONumber UK
        nvarchar OfferReference FK
        nvarchar VendorName
        decimal TotalContractQty
        decimal ContractValue
        decimal AdvancePaidToVendor
        nvarchar POStatus
    }
```

### 8.1 Table Specifications

#### 1. `[dbo].[CollectiveProducts]`
Stores product definitions and compulsory monetization fee percentages.
- `Id` (BIGINT, IDENTITY, PK)
- `ProductId` (NVARCHAR(50), UNIQUE, NOT NULL) — e.g., `PROD-1793180043375`
- `ProductName` (NVARCHAR(200), NOT NULL)
- `Category` (NVARCHAR(100), NOT NULL) — Polymers, Solvents, etc.
- `Grade` (NVARCHAR(100), NULL) — e.g., `K-67`, `Prime Virgin`
- `SKU` (NVARCHAR(100), NULL)
- `HSNCode` (NVARCHAR(20), NULL)
- `UOM` (NVARCHAR(20), DEFAULT 'MT')
- `MinEnquiryQty` (DECIMAL(18,2), DEFAULT 1.0)
- `MaxEnquiryQty` (DECIMAL(18,2), NULL)
- `DomesticSuccessFeePercent` (DECIMAL(5,2), NOT NULL, DEFAULT 1.50) — COMPULSORY
- `ImportSuccessFeePercent` (DECIMAL(5,2), NOT NULL, DEFAULT 2.00) — COMPULSORY
- `OpeningDate` (DATETIME, NOT NULL)
- `ClosingDate` (DATETIME, NOT NULL)
- `Status` (NVARCHAR(50), DEFAULT 'Open for Enquiries') — `Draft`, `Open for Enquiries`, `Under RFQ`, `Closed`
- `CreatedAt` (DATETIME, DEFAULT GETDATE())

#### 2. `[dbo].[CollectiveEnquiries]`
Stores individual buyer purchase inquiries pooled under a product.
- `Id` (BIGINT, IDENTITY, PK)
- `ProductId` (NVARCHAR(50), FK, NOT NULL)
- `CompanyName` (NVARCHAR(200), NOT NULL)
- `ContactPerson` (NVARCHAR(150), NOT NULL)
- `Email` (NVARCHAR(150), NOT NULL)
- `Phone` (NVARCHAR(50), NOT NULL)
- `RequiredQty` (DECIMAL(18,2), NOT NULL)
- `DeliveryLocation` (NVARCHAR(255), NOT NULL) — City, State, Pincode
- `TargetArrivalDate` (DATE, NULL)
- `SpecialRemarks` (NVARCHAR(MAX), NULL)
- `Status` (NVARCHAR(50), DEFAULT 'Pooled') — `Pooled`, `Allocated`, `Ordered`, `Cancelled`
- `CreatedAt` (DATETIME, DEFAULT GETDATE())

#### 3. `[dbo].[SentSupplyOffers]`
Audit log of dispatched consortium RFQs sent to candidate suppliers.
- `Id` (BIGINT, IDENTITY, PK)
- `RFQReference` (NVARCHAR(100), NOT NULL, INDEXED) — e.g., `RFQ-CB-2026-0001`
- `ProductId` (NVARCHAR(50), NOT NULL)
- `ProductName` (NVARCHAR(200), NOT NULL)
- `VendorName` (NVARCHAR(200), NOT NULL)
- `VendorEmail` (NVARCHAR(150), NOT NULL)
- `PooledDemand` (DECIMAL(18,2), NOT NULL)
- `DestinationsSummary` (NVARCHAR(MAX), NULL) — Masked clusters (e.g., `Pune: 50 MT, Surat: 50 MT`)
- `SubmitOfferUrl` (NVARCHAR(MAX), NOT NULL) — Tokenized quotation link
- `DispatchedAt` (DATETIME, DEFAULT GETDATE())
- `Status` (NVARCHAR(50), DEFAULT 'RFQ Dispatched') — `RFQ Dispatched`, `Offer Received`, `Closed / Won`, `Closed / Lost`

#### 4. `[dbo].[SupplyOfffertbl]`
Comprehensive 50-column quotation record submitted by vendors.
- `Id` (BIGINT, IDENTITY, PK)
- `OfferReference` (NVARCHAR(100), UNIQUE, NOT NULL) — e.g., `OFFER-CB-1793868195958`
- `RFQReference` (NVARCHAR(100), NOT NULL, INDEXED)
- `ProductId` (NVARCHAR(50), NOT NULL)
- `VendorQuotationNo` (NVARCHAR(100), NOT NULL) — Vendor's invoice/quote ref
- `VendorName` (NVARCHAR(200), NOT NULL)
- `VendorEmail` (NVARCHAR(150), NOT NULL)
- `Country` (NVARCHAR(100), DEFAULT 'India')
- `BasicUnitPrice` (DECIMAL(18,2), NOT NULL)
- `OfferedQty` (DECIMAL(18,2), NOT NULL)
- `UOM` (NVARCHAR(20), DEFAULT 'MT')
- `PriceBasis` (NVARCHAR(50), NOT NULL) — `Ex-Works`, `FOR Destination`, `CIF`
- `FreightScope` (NVARCHAR(50), NOT NULL) — `Included`, `Extra`
- `FreightAmount` (DECIMAL(18,2), DEFAULT 0.0)
- `GSTPercent` (DECIMAL(5,2), DEFAULT 18.0)
- `LandedUnitPrice` (DECIMAL(18,2), NOT NULL)
- `TotalOrderValue` (DECIMAL(18,2), NOT NULL)
- `DeliveryLeadTimeDays` (INT, NOT NULL)
- `ExpectedDispatchDate` (DATE, NULL)
- `PaymentTerms` (NVARCHAR(100), NOT NULL)
- `AdvancePercent` (DECIMAL(5,2), DEFAULT 0.0)
- `CreditDays` (INT, DEFAULT 0)
- `ValidityDate` (DATE, NOT NULL)
- `MOQ` (DECIMAL(18,2), NOT NULL)
- `EvaluationScore` (DECIMAL(5,2), NULL) — Composite 0–100 score
- `EvaluationRank` (NVARCHAR(10), NULL) — `L1`, `L2`, `L3`
- `Status` (NVARCHAR(50), DEFAULT 'Submitted') — `Submitted`, `Under Negotiation`, `Awarded`, `Split Award`, `Rejected`
- `VendorRemarks` (NVARCHAR(MAX), NULL)
- `AdminRemarks` (NVARCHAR(MAX), NULL)
- `SubmittedAt` (DATETIME, DEFAULT GETDATE())

#### 5. `[dbo].[CollectiveOffers]`
Allocated buyer quotas connecting supply bids to buyer inquiries.
- `Id` (BIGINT, IDENTITY, PK)
- `AllocationReference` (NVARCHAR(100), UNIQUE, NOT NULL) — e.g., `ALLOC-2026-0012`
- `EnquiryId` (BIGINT, FK, NOT NULL)
- `OfferReference` (NVARCHAR(100), FK, NOT NULL)
- `AllocatedQty` (DECIMAL(18,2), NOT NULL)
- `FinalLandedUnitPrice` (DECIMAL(18,2), NOT NULL)
- `TotalAllocatedValue` (DECIMAL(18,2), NOT NULL)
- `ProformaStatus` (NVARCHAR(50), DEFAULT 'Proforma Issued') — `Proforma Issued`, `Accepted`, `Expired`, `Cancelled`
- `ProformaIssuedAt` (DATETIME, DEFAULT GETDATE())
- `ProformaExpiresAt` (DATETIME, NOT NULL)

#### 6. `[dbo].[OrderBookingTbl]`
Confirmed transactions backed by buyer PO and advance escrow deposit.
- `Id` (BIGINT, IDENTITY, PK)
- `BookingReference` (NVARCHAR(100), UNIQUE, NOT NULL) — e.g., `BOOK-2026-9041`
- `AllocationReference` (NVARCHAR(100), FK, NOT NULL)
- `BuyerPOFilePath` (NVARCHAR(500), NOT NULL)
- `PaymentMode` (NVARCHAR(50), NOT NULL) — `RTGS`, `NEFT`, `LC`, `Gateway`
- `AdvanceUTRNumber` (NVARCHAR(100), NULL)
- `AdvanceAmountReceived` (DECIMAL(18,2), NOT NULL)
- `PaymentStatus` (NVARCHAR(50), DEFAULT 'Advance Secured') — `Pending Verification`, `Advance Secured`, `Fully Paid`
- `DeliveryStatus` (NVARCHAR(50), DEFAULT 'Processing') — `Processing`, `Dispatched`, `Delivered`, `GRN Approved`
- `GRNFilePath` (NVARCHAR(500), NULL)
- `SettlementDate` (DATETIME, NULL)
- `CreatedAt` (DATETIME, DEFAULT GETDATE())

#### 7. `[dbo].[MasterPurchaseOrders]`
Back-to-back Master PO issued by Synergy5M to the primary manufacturer.
- `Id` (BIGINT, IDENTITY, PK)
- `MasterPONumber` (NVARCHAR(100), UNIQUE, NOT NULL) — e.g., `MPO-SYN-2026-004`
- `OfferReference` (NVARCHAR(100), FK, NOT NULL)
- `VendorName` (NVARCHAR(200), NOT NULL)
- `TotalContractQty` (DECIMAL(18,2), NOT NULL)
- `ContractValue` (DECIMAL(18,2), NOT NULL)
- `AdvancePaidToVendor` (DECIMAL(18,2), NOT NULL)
- `POFilePath` (NVARCHAR(500), NOT NULL)
- `POStatus` (NVARCHAR(50), DEFAULT 'Issued') — `Issued`, `Acknowledged`, `In Production`, `Fulfilled`
- `IssuedAt` (DATETIME, DEFAULT GETDATE())

---

## 9. Integrations & External Services

```
┌────────────────────────────────────────────────────────────────────────┐
│                        EXTERNAL INTEGRATIONS MAP                       │
├──────────────────────┬──────────────────────┬──────────────────────────┤
│       SERVICE        │      TECHNOLOGY      │         FUNCTION         │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ Transactional Email  │ SMTP / Nodemailer    │ Dispatches RFQs, Quote   │
│                      │ SendGrid / Amazon SES│ Confirmations, Proformas │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ Document & PDF       │ React-to-Print /     │ Generates printable      │
│ Engine               │ Puppeteer / html2pdf │ Quotations, POs, GRNs    │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ Payment & Escrow     │ Bank API / RTGS Web- │ Verifies advance UTRs    │
│ Gateway              │ hook / RazorpayX B2B │ and manages escrow holds │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ Mobile Broadcasts    │ WhatsApp Cloud API / │ Instant alert on RFQs,   │
│                      │ Twilio WhatsApp      │ bids, and delivery status│
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ Cloud Storage        │ Azure Blob Storage / │ Encrypted storage for PO │
│                      │ AWS S3 / Local Multer│ PDFs, COAs, and GRN slips│
└──────────────────────┴──────────────────────┴──────────────────────────┘
```

### 9.1 Transactional Email Service
- **Provider:** Nodemailer over secure SMTP (`sales@synergy5m.com`).
- **Templates Required:**
  1. `buyer_inquiry_ack.html`: Confirms demand pooling to buyer.
  2. `vendor_rfq_dispatch.html`: Consolidated demand notice with tokenized quote CTA.
  3. `vendor_quote_confirmation.html`: Itemized quote summary and PDF link.
  4. `vendor_counter_offer.html`: Target price negotiation request with 24-hour response link.
  5. `buyer_proforma_offer.html`: Bulk discount achieved notice with allocation breakdown and 72-hour checkout CTA.
  6. `master_po_dispatch.html`: Formal signed Master PO to manufacturer with multi-destination logistics schedule.

### 9.2 PDF Generation Engine
- **Client-Side:** Responsive print CSS styling with `@media print` optimized for A4 output (`SupplyOfferViewPage.jsx`, `BuyerOfferViewPage.jsx`).
- **Server-Side Generation:** Headless PDF generation for automated email attachments of official POs and Invoices.

### 9.3 Payment & Banking Escrow Verification
- **Advance Verification:** Sourcing and Finance Admins verify incoming UTR numbers against bank statements before moving `PaymentStatus` from `Pending Verification` to `Advance Secured`.
- **Planned B2B Gateway Integration:** RazorpayX / Cashfree Escrow API for automated virtual account creation per deal.

---

## 10. UI States, Edge Cases & Error Handling

### 10.1 System States

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                              STATE HANDLING MATRIX                             │
├───────────────┬─────────────────────────────────┬──────────────────────────────┤
│     STATE     │          TRIGGER EVENT          │          UI DISPLAY          │
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Loading       │ Fetching hub data, submitting   │ Skeleton table shimmer,      │
│               │ quote, generating allocation    │ spinner overlay with message │
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Empty (Hub)   │ Zero RFQs dispatched or zero    │ Centered illustration,       │
│               │ quotes received for product     │ "No quotations submitted yet"│
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Empty (Pool)  │ Product has zero pooled buyers  │ "Be the first to pool volume"│
│               │                                 │ with dynamic incentive badge │
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Token Expired │ Vendor/Buyer clicks link past   │ Clean alert: "This link has  │
│               │ expiration window               │ expired. Request new token." │
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Split Error   │ Multi-source split percentages  │ Form alert: "Total split     │
│               │ do not equal 100.0%             │ must equal 100% (Current: X%)│
├───────────────┼─────────────────────────────────┼──────────────────────────────┤
│ Network Error │ Server down or Azure DB timeout │ Dismissible warning toast    │
│               │                                 │ with "Retry Fetch" button    │
└───────────────┴─────────────────────────────────┴──────────────────────────────┘
```

### 10.2 Critical Edge Cases & Mitigations
1. **Partial Vendor Capacity:**
   - *Problem:* Total pooled demand is 1,000 MT, but the lowest bidder (L1) can only supply 600 MT.
   - *Mitigation:* System enables the Multi-Source Split Engine. Sourcing Admin awards 600 MT (60%) to L1 and remaining 400 MT (40%) to L2. Allocations map proportionally across all buyers.
2. **Buyer Quota Default:**
   - *Problem:* Buyer pools for 100 MT, but fails to submit PO/Advance within the 72-hour window.
   - *Mitigation:* Allocation status changes to `Expired`. System automatically offers the released quota to waitlisted buyers or allows the winning vendor to adjust final dispatch volume.
3. **Price Discrepancy on Freight:**
   - *Problem:* Vendor quotes Ex-Works without estimating freight to delivery hubs.
   - *Mitigation:* Vendor form displays mandatory freight clarification: if Ex-Works is selected, vendor must provide estimated freight or indicate `"Buyer Scope / Transport by Consortium"`.

---

## 11. MVP Scope, Roadmap & Success Metrics

### 11.1 Phase 1 & 2 MVP Scope (In-Scope)
- [x] Product round publishing with compulsory domestic & import platform fees (`/admin/add-product`).
- [x] Public collective buying showcase with live pooled demand counter (`/collective-buy`).
- [x] Buyer demand inquiry capture with anti-disintermediation masking (`/opportunity/:id`).
- [x] Admin demand aggregation and batch RFQ dispatch with secure tokenized URLs (`/admin/opportunity-view`).
- [x] Vendor structured quotation submission portal with real-time tax/freight math (`/supply-offer`).
- [x] Printable quotation PDF generation (`/supply-offer/view`).
- [x] Commercial evaluation hub featuring:
  - Three-tab workflow (Sent RFQs, Submitted Offers, Commercial Evaluation).
  - Side-by-side horizontal enterprise comparison matrix (matching spreadsheet structure).
  - 100-Point multi-factor composite scoring algorithm (L1/L2/L3 ranking).
  - Single Award, Counter-Rate negotiation, and Multi-Source Split actions.
- [x] Buyer quota allocation formulation and proforma generation (`/buyer/offer/:allocationId`).
- [x] Purchase order upload and advance escrow payment recording (`[OrderBookingTbl]`).
- [x] Back-to-back Master Purchase Order logging (`[MasterPurchaseOrders]`).

### 11.2 Out-of-Scope (Future Phases)
- **AI Dynamic Price Forecasting:** Machine learning models predicting chemical commodity price trends.
- **Automated Trade Factoring & Credit Lines:** Third-party NBFC integration for automated 90-day buyer credit underwriting.
- **Real-Time GPS Vehicle Tracking:** IoT sensor integration on delivery trucks.
- **Cross-Border Customs Clearance Automation:** Automated bill of entry parsing for deep-sea imports.

### 11.3 Assumptions & Flagged Decisions

> [!NOTE]
> **Documented Technical Assumptions**
> - All domestic transactions are calculated based on an 18% standard GST rate unless specifically overridden by the product's HSN classification.
> - Buyer identities remain strictly confidential and represented solely by city and demand volume until Stage 7 (Order Confirmation).
> - Azure SQL Database is configured for auto-scaling during high-frequency quotation rounds.

> [!IMPORTANT]
> **Decisions Requiring Stakeholder Approval**
> 1. **Escrow Bank Verification:** Should advance payment verification be strictly manual by Synergy5M Finance (via UTR matching), or should an automated B2B escrow gateway (e.g. RazorpayX / Cashfree Virtual Accounts) be integrated in Phase 2?
> 2. **Proforma Offer Validity Window:** The current specification enforces a 72-hour deadline for buyers to confirm allocations and upload POs. Should this window be adjustable per product category (e.g., volatile solvents = 24 hours; polymers = 72 hours)?
> 3. **Split Allocation Pricing Uniformity:** When executing a Multi-Source Split (e.g., Vendor A @ ₹88/kg and Vendor B @ ₹90/kg), should buyers be billed a **blended weighted average price** (₹88.80/kg), or should allocations be distributed on a first-come, first-served basis?

### 11.4 Success Criteria & Key Performance Indicators (KPIs)
- **Consortium Fill Rate:** $\ge 75\%$ of published product rounds successfully reach minimum pooled threshold.
- **Quotation Turnaround Time (TAT):** Average vendor quotation submission $< 36\text{ hours}$ from RFQ dispatch.
- **Buyer Price Savings:** Achieved landed unit price is $\ge 7\%\text{ to }15\%$ lower than prevailing local retail market rates.
- **Platform Fee Realization:** $100\%$ of completed transactions realize the mandatory platform fee without leakage or direct vendor bypass.
- **Zero Disintermediation Incidents:** Zero identified cases of suppliers circumventing the platform during active RFQ rounds.

---
*End of Product Requirements Document (PRD.md)*
