# System Architecture Specification (ARCHITECTURE.md)
## Synergy5M B2B Demand Pooling & Collective Procurement Consortium Platform

**Document Version:** 1.0.0  
**Status:** Approved / Single Source of Truth for Engineering & Infrastructure  
**Target References:** [PRD.md](file:///c:/Nikita/Synergy5m-Website/PRD.md) • [DESIGN.md](file:///c:/Nikita/Synergy5m-Website/DESIGN.md)  
**Author:** Senior Software Architect  
**Last Updated:** November 2026  

---

## 1. Executive Architecture Summary & Principles

The Synergy5M platform is architected as a **Modular Enterprise Monolith** utilizing a Node.js / Express backend, a React Single-Page Application (SPA) frontend, and a managed Microsoft Azure SQL Database.

### 1.1 Architectural Philosophy: "Simplest Reliable Architecture"
1. **Monolithic Over Microservices (Zero Network Overhead):**  
   Procurement transactions require strict ACID guarantees across demand aggregation, vendor quotation, and buyer quota allocation. Splitting this domain into microservices would introduce distributed transaction failure modes, two-phase commit overhead, and high cloud infrastructure costs. A modular monolith provides sub-millisecond in-process communication, atomic SQL transactions, and unified deployments.
2. **Database-Enforced Integrity:**  
   Financial numbers (landed unit rates, GST amounts, advance deposit records) must never exist solely in application memory. The database enforces consistency via unique constraints, foreign keys, and atomic transactions.
3. **Defensive Anti-Disintermediation Boundary:**  
   The system acts as a cryptographic air-gap between buyer and seller. The architecture guarantees at the data serialization layer that sensitive buyer identities are never exposed in vendor-facing APIs.
4. **Stateless Scalability:**  
   The backend API retains zero in-memory session state, allowing horizontal scaling across multiple Azure App Service worker instances behind an Azure Application Gateway / Load Balancer.

---

## 2. Recommended Technology Stack

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                   TECHNOLOGY STACK                                     │
├────────────────────┬─────────────────────────────┬─────────────────────────────────────┤
│ LAYER              │ SELECTION                   │ TECHNICAL JUSTIFICATION             │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Frontend Client    │ React 19.x                  │ Component-driven SPA, fast virtual  │
│                    │ React Router v7.x           │ DOM reconciliation, broad ecosystem │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ UI Framework       │ Tailwind CSS + Lucide Icons │ Minimal bundle footprint, zero CSS  │
│                    │ + Native CSS Modules        │ runtime overhead, tree-shakeable    │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Backend Runtime    │ Node.js 20.x LTS            │ Asynchronous event-loop, optimal for│
│                    │ Express.js 5.x              │ high I/O database & email dispatch  │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Primary Database   │ Microsoft Azure SQL         │ Enterprise ACID compliance, native  │
│                    │ (PaaS Managed Engine)       │ connection pooling via `mssql`      │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Security & Auth    │ JWT (jsonwebtoken)          │ Stateless token authentication for  │
│                    │ + bcryptjs + Helmet         │ Admins; HMAC signed tokens for RFQs │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Email Engine       │ Nodemailer (SMTP / Pool)    │ Direct transactional delivery with  │
│                    │ SendGrid / Amazon SES       │ connection reuse and failover logs  │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ File Storage       │ Azure Blob Storage / Multer │ Secure encrypted storage for Buyer  │
│                    │ (AES-256 Cloud Storage)     │ Purchase Orders, COAs, and GRNs     │
├────────────────────┼─────────────────────────────┼─────────────────────────────────────┤
│ Document Rendering │ Client Print CSS / html2pdf │ Zero-server-overhead official PDF   │
│                    │ Puppeteer (Server Fallback) │ document generation for quotations  │
└────────────────────┴─────────────────────────────┴─────────────────────────────────────┘
```

---

## 3. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Clients["CLIENT LAYER (SPA)"]
        BuyerClient["Buyer Browser<br/>(/collective-buy, /buyer/offer)"]
        VendorClient["Vendor Browser<br/>(/supply-offer?rfq=...)"]
        AdminClient["Sourcing Committee<br/>(/commercial-evaluation, /admin)"]
    end

    subgraph Edge["EDGE & SECURITY GATEWAY"]
        CDN["Azure Front Door / Cloudflare<br/>(TLS 1.3, DDoS, Static Assets)"]
        RateLimit["Express Rate Limiter<br/>(Brute-force & Scraping Defense)"]
        AuthGuard["AdminAuthGuard & Token Validator<br/>(JWT & Tokenized RFQ Verifier)"]
    end

    subgraph AppServer["NODE.JS / EXPRESS APPLICATION SERVER"]
        Router["Express API Router<br/>(/api/*)"]
        
        subgraph Modules["Domain Service Modules"]
            ProductMod["Catalog & Product Service"]
            EnquiryMod["Demand Pooling Engine"]
            RFQMod["RFQ Aggregation & Dispatch"]
            QuoteMod["Vendor Quotation Engine"]
            EvalMod["Commercial Evaluation & Scoring"]
            AllocMod["Buyer Quota Allocation Engine"]
            OrderMod["Master PO & Escrow Service"]
        end

        subgraph Infrastructure["Infrastructure Services"]
            EmailService["Nodemailer SMTP Pool"]
            FileService["Multer / Blob Storage Manager"]
            DataSanitizer["Anti-Disintermediation Filter"]
        end
    end

    subgraph DataLayer["DATA PERSISTENCE LAYER"]
        AzureSQL[("Microsoft Azure SQL Database<br/>Connection Pool (mssql)")]
        BlobStore[("Azure Blob Storage<br/>(Encrypted PDF & PO Docs)")]
    end

    BuyerClient --> CDN
    VendorClient --> CDN
    AdminClient --> CDN

    CDN --> RateLimit
    RateLimit --> AuthGuard
    AuthGuard --> Router

    Router --> ProductMod
    Router --> EnquiryMod
    Router --> RFQMod
    Router --> QuoteMod
    Router --> EvalMod
    Router --> AllocMod
    Router --> OrderMod

    RFQMod --> DataSanitizer
    QuoteMod --> EmailService
    AllocMod --> EmailService
    OrderMod --> FileService

    ProductMod --> AzureSQL
    EnquiryMod --> AzureSQL
    RFQMod --> AzureSQL
    QuoteMod --> AzureSQL
    EvalMod --> AzureSQL
    AllocMod --> AzureSQL
    OrderMod --> AzureSQL
    FileService --> BlobStore
```

---

## 4. End-to-End Data Flow & Transaction Lifecycle

The platform executes a 9-step commercial transaction cycle spanning buyer pooling to supplier settlement.

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Industrial Buyer
    actor Admin as Sourcing Admin
    actor Vendor as Category Vendor
    participant API as Express API Server
    participant DB as Azure SQL Database
    participant SMTP as Transactional Email

    Note over Buyer, DB: PHASE 1: DEMAND DISCOVERY & POOLING
    Admin->>API: POST /api/admin/collective-products (Add Product + Platform Fee %)
    API->>DB: INSERT INTO [CollectiveProducts] (Status = 'Open for Enquiries')
    Buyer->>API: POST /api/collective-enquiries (Qty = 100 MT, Loc = Pune)
    API->>DB: INSERT INTO [CollectiveEnquiries] & Calculate Total Demand
    API->>SMTP: Send Enquiry Acknowledgement to Buyer

    Note over Admin, Vendor: PHASE 2: CONSOLIDATION & RFQ DISPATCH
    Admin->>API: POST /api/send-enquiry-email (Select Enquiries + Vendor List)
    API->>API: DataSanitizer: Mask Buyer Names ("Verified Buyer #101 · Pune")
    API->>DB: INSERT INTO [SentSupplyOffers] (RFQReference = 'RFQ-CB-2026-0001')
    API->>SMTP: Dispatch Consolidated RFQ Email with Tokenized Link to Vendor

    Note over Vendor, Admin: PHASE 3: QUOTATION & COMMERCIAL EVALUATION
    Vendor->>API: POST /api/supply-offer/submit (Basic ₹88/kg, Freight, 18% GST, 30d Credit)
    API->>DB: INSERT INTO [SupplyOfffertbl] (Status = 'Submitted')
    API->>SMTP: Send Formal Quote Confirmation PDF to Vendor & CC Admin
    Admin->>API: GET /api/supply-offers/evaluation?rfq=RFQ-CB-2026-0001
    API->>API: Compute 100-Pt Composite Score (Price, Location, Lead Time, Credit, Capacity)
    API-->>Admin: Return Evaluation Matrix with L1 / L2 / L3 Rankings
    Admin->>API: POST /api/supply-offers/award (Award L1 Vendor or Multi-Source Split)
    API->>DB: UPDATE [SupplyOfffertbl] SET Status = 'Awarded'

    Note over Buyer, Vendor: PHASE 4: ALLOCATION, ADVANCE & MASTER PO
    Admin->>API: POST /api/allocations/generate (Map awarded pricing to buyers)
    API->>DB: INSERT INTO [CollectiveOffers] (AllocatedQty, LandedUnitPrice, 72h Expiry)
    API->>SMTP: Send Proforma Offer Emails to Individual Buyers
    Buyer->>API: POST /api/buyer/confirm-order (Upload PO PDF + Advance UTR)
    API->>DB: INSERT INTO [OrderBookingTbl] (Status = 'Advance Secured')
    Admin->>API: POST /api/master-po/issue (Consortium Master PO to Manufacturer)
    API->>DB: INSERT INTO [MasterPurchaseOrders]
    API->>SMTP: Send Master PO PDF + Multi-Drop Logistics Manifest to Vendor
```

---

## 5. Repository & Folder Structure

A standardized, modular architecture isolating client code, API routes, database models, and domain services.

```
Synergy5M-Website/
├── .github/
│   └── workflows/
│       └── main_synergy5mbiz.yml      # CI/CD deployment pipeline to Azure
├── public/                            # Public assets, favicon, robots.txt, manifest
│   ├── index.html
│   └── aggregate-tables-schema.html
├── src/                               # Frontend React 19 SPA
│   ├── assets/                        # Static UI assets and icons
│   ├── components/                    # Reusable UI Design System components
│   │   ├── Button.jsx                 # Primary, Secondary, Split, Danger buttons
│   │   ├── Badge.jsx                  # Status badges (L1, L2, Awarded, Dispatched)
│   │   ├── ComparisonTable.jsx        # Enterprise Horizontal Comparison Matrix
│   │   ├── DynamicMathCard.jsx        # Live Landed Price Calculator card
│   │   ├── Modal.jsx                  # Single Award, Counter-Offer, Split dialogs
│   │   └── SkeletonLoader.jsx         # Non-shifting table/card shimmer states
│   ├── pages/                         # Route Page Controllers
│   │   ├── CollectiveBuyShowcase.jsx  # /collective-buy (Public catalog)
│   │   ├── OpportunityView.jsx        # /opportunity/:id (Demand pooling view)
│   │   ├── VendorSupplyOfferForm.jsx  # /supply-offer (Vendor bidding portal)
│   │   ├── SupplyOffersHub.jsx        # /commercial-evaluation (Sourcing matrix)
│   │   ├── SupplyOfferViewPage.jsx    # /supply-offer/view (Printable quote PDF)
│   │   ├── BuyerOfferViewPage.jsx     # /buyer/offer/:id (Proforma allocation)
│   │   └── AdminAddProduct.jsx        # /admin/add-product (Catalog publishing)
│   ├── App.js                         # React Router v7 route definitions
│   ├── AdminAuthGuard.jsx             # Client-side authentication wrapper
│   ├── index.css                      # Tailwind base and print CSS rules
│   └── SupplyOffersHub.css            # Scoped design tokens and table styles
├── routes/                            # Backend API Route Controllers
│   ├── collectiveProductRoutes.js     # /api/collective-* endpoints
│   ├── supplyOfferRoutes.js           # /api/supply-offer/* and evaluation endpoints
│   ├── vendorRoutes.js                # /api/vendors/* directory endpoints
│   └── orderRoutes.js                 # /api/orders/* and Master PO endpoints
├── services/                          # Business Logic & Infrastructure Services
│   ├── scoringService.js              # 100-Point Composite Evaluation Algorithm
│   ├── allocationService.js           # Buyer Quota Allocation & Math Formulation
│   ├── emailService.js                # Nodemailer SMTP transporter & HTML templates
│   ├── dataSanitizer.js               # Anti-Disintermediation masking filter
│   └── whatsappService.js             # WhatsApp alert broadcaster
├── middleware/
│   ├── auth.js                        # JWT Admin verification middleware
│   ├── rateLimiter.js                 # Brute-force protection middleware
│   └── upload.js                      # Multer disk/blob upload middleware
├── db.js                              # Azure SQL Connection Pool & lifecycle
├── server.js                          # Express application entrypoint
├── ARCHITECTURE.md                    # System architecture specification
├── DESIGN.md                          # Design system & UX specification
├── PRD.md                             # Product requirements document
├── package.json                       # Dependencies & build scripts
└── .env                               # Server environment variables (Git ignored)
```

---

## 6. Database Architecture & Interaction Layer

### 6.1 Azure SQL Connection Pooling (`db.js`)
Database interaction utilizes the official `mssql` driver configured with managed connection pooling to avoid per-request connection overhead.

```javascript
// Database Pool Configuration Parameters
const poolConfig = {
  connectionTimeout: 15000,
  requestTimeout: 30000,
  pool: {
    max: 20,                // Maximum concurrent connections
    min: 4,                 // Minimum idle connections
    idleTimeoutMillis: 30000
  },
  options: {
    encrypt: true,          // Required for Azure SQL Database
    trustServerCertificate: false
  }
};
```

### 6.2 Transactional Integrity & Isolation
Operations that modify multiple records (such as **Single Award**, **Multi-Source Split**, and **Buyer Quota Allocation**) are strictly wrapped inside explicit SQL transactions with `READ COMMITTED` or `SERIALIZABLE` isolation.

```
BEGIN TRANSACTION;
  1. UPDATE [SupplyOfffertbl] SET Status = 'Awarded' WHERE OfferReference = @OfferRef;
  2. UPDATE [SentSupplyOffers] SET Status = 'Closed / Won' WHERE RFQReference = @RFQRef;
  3. INSERT INTO [CollectiveOffers] (EnquiryId, OfferReference, AllocatedQty, ...)
     SELECT Id, @OfferRef, (RequiredQty * @AwardRatio), ...
     FROM [CollectiveEnquiries] WHERE ProductId = @ProductId;
  4. UPDATE [CollectiveEnquiries] SET Status = 'Allocated' WHERE ProductId = @ProductId;
COMMIT TRANSACTION;
-- Any single failure triggers an automatic ROLLBACK TRANSACTION.
```

### 6.3 Query Parameterization & SQL Injection Defense
Raw string concatenation is forbidden. All SQL executions must bind typed inputs:
- `sql.BigInt` for primary keys
- `sql.NVarChar(N)` for alphanumeric codes and strings
- `sql.Decimal(18, 2)` for prices, monetary values, and quantities
- `sql.DateTime` for timestamps

---

## 7. Authentication, Authorization & Security Boundaries

### 7.1 Security & Access Control Model

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              SECURITY & ACCESS BOUNDARIES                              │
├─────────────────┬──────────────────────┬───────────────────────────────────────────────┤
│ ROLE            │ AUTHENTICATION TYPE  │ PERMISSION SCOPE & CONSTRAINTS                │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Public Visitor  │ Anonymous            │ Read active rounds on /collective-buy;       │
│                 │                      │ submit buyer pooling inquiry                  │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Category Vendor │ Tokenized URL        │ Access /supply-offer for specific RFQ;        │
│                 │ (Cryptographic HMAC) │ submit formal bid; view submitted quote PDF. │
│                 │                      │ CANNOT view buyer identities or rival bids.   │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Industrial Buyer│ Tokenized URL        │ Access /buyer/offer for assigned quota;       │
│                 │ (Cryptographic Token)│ upload corporate PO and advance deposit UTR.  │
│                 │                      │ CANNOT view manufacturer direct contacts.     │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Sourcing Admin  │ JWT Bearer Token     │ Full read/write access to /admin/*,           │
│                 │ (AdminAuthGuard)     │ /commercial-evaluation, dispatch, award, split│
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Finance Admin   │ JWT Bearer Token     │ Verify escrow advances, issue Master PO,      │
│                 │ (AdminAuthGuard)     │ execute final financial settlements           │
└─────────────────┴──────────────────────┴───────────────────────────────────────────────┘
```

### 7.2 Anti-Disintermediation Enforcement (`services/dataSanitizer.js`)
To safeguard the platform's commercial mediation, the API layer implements an immutable data sanitizer that processes all data payloads destined for vendors:
```javascript
// Strips buyer business entities, emails, and contact numbers
function sanitizeEnquiriesForVendor(enquiries) {
  return enquiries.map((enq, index) => ({
    RefId: `BUYER-REQ-${enq.Id || index + 1}`,
    MaskedName: `Verified Buyer #${index + 1} (${enq.DeliveryLocation.split(',')[0].trim()})`,
    RequiredQty: enq.RequiredQty,
    UOM: enq.UOM || 'MT',
    DeliveryLocation: enq.DeliveryLocation,
    TargetArrivalDate: enq.TargetArrivalDate
  }));
}
```

### 7.3 Rate Limiting & Network Hardening
1. **Public Inquiries & Bidding:** Rate limited via `express-rate-limit` to 20 submissions per IP per 15-minute window to eliminate spam and scraping.
2. **Security Headers (Helmet):** Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Strict-Transport-Security` (HSTS), and a restrictive `Content-Security-Policy`.
3. **CORS:** Restricts API consumption strictly to authorized domain origins (`https://synergy5m.com`, `https://synergy5mbiz.com`).

---

## 8. API Architecture & Endpoint Contracts

All API endpoints follow RESTful conventions returning structured JSON responses:
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully"
}
```

### 8.1 Primary API Endpoints

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/collective-products` | Public | List active collective buying product rounds |
| `POST`| `/api/collective-products` | Admin | Create product round with compulsory platform fee % |
| `POST`| `/api/collective-enquiries` | Public | Pool buyer demand inquiry |
| `POST`| `/api/send-enquiry-email` | Admin | Consolidate demand and dispatch RFQ to vendor list |
| `GET` | `/api/supply-offers/sent` | Admin | Fetch audit log of dispatched RFQs |
| `GET` | `/api/supply-offers/submitted`| Admin | Fetch submitted vendor quotations |
| `POST`| `/api/supply-offer/submit` | Token | Submit vendor quotation with pricing, taxes & terms |
| `GET` | `/api/supply-offer/view` | Public/Token | Fetch single quotation payload for printable PDF view |
| `GET` | `/api/supply-offers/evaluation`| Admin | Fetch multi-quote comparative matrix with scores |
| `POST`| `/api/supply-offers/award` | Admin | Execute single vendor award |
| `POST`| `/api/supply-offers/counter` | Admin | Issue target price counter-offer to vendor |
| `POST`| `/api/supply-offers/split` | Admin | Execute multi-source split allocation |
| `POST`| `/api/allocations/generate`| Admin | Formulate buyer quota allocations |
| `POST`| `/api/orders/confirm` | Token | Buyer order acceptance, PO upload & advance UTR |
| `POST`| `/api/master-po/issue` | Admin | Issue back-to-back Master PO to manufacturer |

---

## 9. External Services & Integrations

1. **Transactional Email Engine (Nodemailer / SMTP):**
   - Dispatches consolidated RFQs to sellers, quotation receipts, counter-rate negotiations, and buyer proforma offers.
   - Configured with connection pooling (`maxConnections: 3`), keepalive sockets, and automated logging into `[dbo].[EmailDispatchHistory]`.
2. **Document & PDF Generation:**
   - Client-side `@media print` layout engine rendering official quotation documents (`SupplyOfferViewPage.jsx`) and buyer proforma invoices (`BuyerOfferViewPage.jsx`).
   - Server-side fallback generating signed Master PO attachments via headless engine.
3. **Secure Document Storage (Multer / Azure Blob):**
   - Handles multi-part file uploads for Buyer Corporate Purchase Orders (`.pdf`, `.docx`) and Manufacturer Certificates of Analysis (COA).
   - Validates MIME types, restricts file sizes to $\le 10\text{MB}$, and stores files with UUID-randomized filenames.
4. **WhatsApp Communication Service (`services/whatsappService.js`):**
   - Broadcasts real-time milestone alerts (e.g., `"Your pool for PVC Resin reached 100 MT"`, `"Official quotation received"`).

---

## 10. AI Architecture (Pragmatic & Isolated)

To adhere to the principle of "Simplest Reliable Architecture", AI capabilities are kept **modular, decoupled, and non-blocking**. The platform remains 100% operational if AI services are disabled.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PRAGMATIC AI INTEGRATION                        │
├─────────────────────┬───────────────────┬──────────────────────────────┤
│ CAPABILITY          │ ENGINE            │ FAILURE FALLBACK             │
├─────────────────────┼───────────────────┼──────────────────────────────┤
│ Raw Material HSN &  │ OpenAI / Gemini   │ Default to manual category   │
│ Spec Categorization │ Text API          │ dropdown and admin review    │
├─────────────────────┼───────────────────┼──────────────────────────────┤
│ Quotation PDF Data  │ Document Parsing  │ Vendor inputs fields manually│
│ Extraction          │ Extraction API    │ into the web submission form │
└─────────────────────┴───────────────────┴──────────────────────────────┘
```

---

## 11. Environment Configuration

All environment variables must be declared in `.env` and injected into production runtime via Azure App Service Application Settings:

```ini
# Server Configuration
NODE_ENV=production
PORT=5000
APP_BASE_URL=https://synergy5m.com

# Microsoft Azure SQL Connection (ODBC / TDS)
DB_CONNECTION_STRING=Server=tcp:synergy5m-sql.database.windows.net,1433;Initial Catalog=synergy5m_db;Persist Security Info=False;User ID=synergyadmin;Password=YourSecurePassword;MultipleActiveResultSets=False;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;

# JWT Authentication
JWT_SECRET=super_secret_jwt_signing_key_min_64_characters
JWT_EXPIRES_IN=7d

# SMTP Transactional Email
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=sales@synergy5m.com
SMTP_PASS=app_specific_secure_password
SMTP_FROM_NAME="Synergy5M Procurement Consortium"

# File Upload / Storage Configuration
UPLOAD_DIR=uploads/
MAX_FILE_SIZE_BYTES=10485760

# WhatsApp Integration (Optional)
WHATSAPP_ENABLED=true
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
```

---

## 12. Error Handling & Observability

### 12.1 Centralized Express Error Middleware
All route exceptions funnel into a unified error handler, preventing unhandled promise rejections and server crashes:
```javascript
app.use((err, req, res, next) => {
  console.error(`[ERROR] ${req.method} ${req.url} ->`, err.message);
  
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    error: process.env.NODE_ENV === 'production' 
      ? 'An unexpected error occurred. Please contact Synergy5M support.' 
      : err.message,
    code: err.code || 'INTERNAL_SERVER_ERROR'
  });
});
```

### 12.2 Database Audit Trails
1. `[SentSupplyOffers]`: Records every outbound RFQ, recipient, pooled tonnage, and timestamp.
2. `[EmailDispatchHistory]`: Records recipient, subject, delivery status, and error logs for every transactional email.
3. `[OrderBookingTbl]`: Tracks state transitions: `Advance Secured` $\rightarrow$ `Master PO Issued` $\rightarrow$ `Dispatched` $\rightarrow$ `GRN Accepted` $\rightarrow$ `Settled`.

---

## 13. Testing & Verification Strategy

```
┌────────────────────────────────────────────────────────────────────────┐
│                        TESTING PYRAMID HIERARCHY                       │
├─────────────────────┬───────────────────┬──────────────────────────────┤
│ TIER                │ FRAMEWORK         │ TESTING SCOPE                │
├─────────────────────┼───────────────────┼──────────────────────────────┤
│ 1. Unit Tests       │ Jest              │ • Commercial Landed Math     │
│                     │                   │ • 100-Pt Composite Scoring   │
│                     │                   │ • Multi-Source Split Math    │
├─────────────────────┼───────────────────┼──────────────────────────────┤
│ 2. Integration Tests│ Supertest + SQL   │ • RFQ Dispatch Endpoints     │
│                     │ Test Container    │ • Quotation Intake Validation│
│                     │                   │ • Buyer Quota Allocation     │
├─────────────────────┼───────────────────┼──────────────────────────────┤
│ 3. End-to-End Tests │ Playwright        │ • Complete 9-Step Transaction│
│                     │                   │ • Form Submission & Modals   │
│                     │                   │ • PDF Generation Verification│
└─────────────────────┴───────────────────┴──────────────────────────────┘
```

---

## 14. Deployment & DevOps Pipeline

1. **Continuous Integration & Delivery (CI/CD):**
   - Pipeline defined in `.github/workflows/main_synergy5mbiz.yml`.
   - On push to `main`:
     1. Runs `npm ci` and executes linting and unit test suite.
     2. Runs `npm run build` compiling production React assets into `build/`.
     3. Deploys unified Node.js package to Azure App Service via Azure Zip Deploy.
2. **Zero-Downtime Swaps:**
   - Deploys initially to Azure `staging` deployment slot.
   - Runs automated health-check verification (`GET /api/health`).
   - Executes warm traffic swap to `production` slot with zero dropped requests.

---
*End of System Architecture Specification (ARCHITECTURE.md)*
