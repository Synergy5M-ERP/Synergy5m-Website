# API Specification & Integration Contract (API.md)
## Synergy5M B2B Demand Pooling & Collective Procurement Consortium Platform

**Document Version:** 1.0.0  
**Status:** Approved / Single Source of Truth for API Engineering & System Integration  
**Target References:** [PRD.md](file:///c:/Nikita/Synergy5m-Website/PRD.md) • [ARCHITECTURE.md](file:///c:/Nikita/Synergy5m-Website/ARCHITECTURE.md) • [DATABASE.md](file:///c:/Nikita/Synergy5m-Website/DATABASE.md)  
**Author:** Senior Backend Architect & API Integration Engineer  
**Last Updated:** November 2026  

---

## 1. Global API Standards & Conventions

### 1.1 Base URLs & Transport
- **Production Base URL:** `https://synergy5m.com/api`
- **Development Base URL:** `http://localhost:5000/api`
- **Transport Security:** Mandatory HTTPS over TLS 1.3. Plain HTTP connections are automatically redirected with HSTS (`max-age=31536000`).

### 1.2 Data Serialization & Payloads
- **Content-Type:** `application/json` (UTF-8 encoded) for all API payloads.
- **Multipart Uploads:** `multipart/form-data` for file uploads (Corporate POs, COA test certificates, GRN slips).
- **Date/Time Formatting:** ISO 8601 extended format in UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`). Date-only fields follow `YYYY-MM-DD`.
- **Monetary & Quantity Figures:** Numeric values with 2 decimal places (`DECIMAL(18, 2)`). Never transmit formatted currency symbols in raw data payloads.

### 1.3 Uniform Response Envelopes

#### Success Envelope (`HTTP 200 / 201`)
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully.",
  "meta": {
    "total": 128,
    "page": 1,
    "limit": 20
  }
}
```

#### Error Envelope (`HTTP 4xx / 5xx`)
```json
{
  "success": false,
  "error": "Human-readable error description.",
  "code": "VALIDATION_ERROR",
  "details": [
    {
      "field": "offeredUnitPrice",
      "issue": "Basic unit price must be greater than zero."
    }
  ]
}
```

### 1.4 Standard HTTP Status Codes

| Status Code | Semantics | Application Context |
| :--- | :--- | :--- |
| `200 OK` | Request succeeded | Standard read queries and successful updates |
| `201 Created` | Resource created | Product published, quotation submitted, PO booked |
| `400 Bad Request` | Validation failure | Missing required fields, invalid math, unparsable JSON |
| `401 Unauthorized` | Missing / Invalid Token | Missing JWT on admin routes, expired RFQ token |
| `403 Forbidden` | Access denied | Non-admin attempting to access sourcing evaluation |
| `404 Not Found` | Resource missing | RFQ reference or quotation ID does not exist |
| `409 Conflict` | Duplicate key | Quotation number or booking reference already exists |
| `422 Unprocessable` | Domain rule breach | Split percentages do not sum to 100.0% |
| `429 Too Many Req` | Rate limit tripped | Exceeded submission threshold on public forms |
| `500 Server Error` | Unhandled exception | Azure SQL connection timeout, unhandled error |

---

## 2. Authentication & Authorization Architecture

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                AUTHENTICATION TIERS                                    │
├─────────────────┬──────────────────────┬───────────────────────────────────────────────┤
│ TIER            │ MECHANISM            │ SCOPE & SECURITY CONSTRAINTS                  │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Tier 1: Public  │ None (Anonymous)     │ Read open product catalog; submit purchase    │
│                 │                      │ inquiries. Protected by IP rate limiting.     │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Tier 2: Vendor  │ Tokenized URL        │ Token parameter (`?rfq=...`) carrying signed  │
│                 │ (Cryptographic HMAC) │ context. Valid only for specified RFQ round.  │
│                 │                      │ Strictly blocks access to rival vendor quotes.│
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Tier 3: Buyer   │ Tokenized Link       │ Token parameter (`/buyer/offer/:allocId`)     │
│                 │ (UUID / Expiry)      │ Valid for 72 hours. Blocks direct access to   │
│                 │                      │ manufacturer contact credentials.             │
├─────────────────┼──────────────────────┼───────────────────────────────────────────────┤
│ Tier 4: Admin   │ JWT Bearer Token     │ `Authorization: Bearer <TOKEN>` header.       │
│                 │ (`verifyAdminToken`) │ Access to evaluation scoring, RFQ dispatch,   │
│                 │                      │ counter-offers, split awards, and master PO.  │
└─────────────────┴──────────────────────┴───────────────────────────────────────────────┘
```

### 2.1 Anti-Disintermediation Air-Gap Rule
All vendor-facing endpoints (`/api/supply-offer/*`, `/api/send-enquiry-email`) **MUST** filter data through `services/dataSanitizer.js`. The API layer guarantees that:
1. Buyer Company Names are replaced with `"Verified Buyer #[ID] ([City])"`.
2. Buyer Phone Numbers and Direct Email Addresses are completely excluded from the JSON serialization tree.
3. Billing addresses are withheld until official Order Confirmation (Stage 7).

---

## 3. Core API Modules & Endpoint Specifications

```mermaid
flowchart LR
    subgraph M1["Module 1: Product & Pool"]
        E1["GET /api/public/products"]
        E2["POST /api/public/enquiries"]
    end
    subgraph M2["Module 2: RFQ Dispatch"]
        E3["POST /api/send-enquiry-email"]
        E4["GET /api/supply-offers/sent"]
    end
    subgraph M3["Module 3: Vendor Bids"]
        E5["POST /api/supply-offer/submit"]
        E6["GET /api/supply-offer/view/:ref"]
    end
    subgraph M4["Module 4: Evaluation"]
        E7["POST /api/supply-offers/evaluate"]
    end
    subgraph M5["Module 5: Allocations"]
        E8["POST /api/buyer-allocations/generate"]
        E9["POST /api/buyer-allocations/respond"]
    end

    E1 --> E2 --> E3 --> E5 --> E7 --> E8 --> E9
```

---

### Module 1: Product Catalog & Demand Pooling

#### 1.1 `GET /api/public/products`
Retrieves all collective purchasing commodities currently open for inquiry pooling.
- **Access Level:** Public / Anonymous
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "count": 2,
  "data": [
    {
      "id": "PROD-PVC-K67",
      "productMaster": {
        "productName": "Polyvinyl Chloride (PVC Resin)",
        "category": "Polymers",
        "gradeVariant": "K-67 Suspension Grade",
        "sku": "SKU-POL-PVC-001",
        "hsnCode": "390410",
        "uom": "MT"
      },
      "opportunity": {
        "status": "Open for Enquiries",
        "minEnquiryQuantity": 10.0,
        "maxEnquiryQuantity": 2000.0,
        "domesticSuccessFeePercent": 1.5,
        "importSuccessFeePercent": 2.0,
        "enquiryOpeningDate": "2026-11-01",
        "enquiryClosingDate": "2026-12-15"
      },
      "currentPooledDemand": 450.0,
      "totalEnquiriesCount": 8
    }
  ]
}
```

#### 1.2 `POST /api/public/enquiries`
Allows industrial buyers to pool their raw material purchase demand into an active product round.
- **Access Level:** Public (Protected by `publicFormLimiter`)
- **Request Body:**
```json
{
  "productId": "PROD-PVC-K67",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "companyName": "Apex Pipes & Extrusions Pvt Ltd",
  "contactPerson": "Rajesh Mehta",
  "email": "procurement@apexpipes.com",
  "phone": "+91 98200 12345",
  "requiredQuantity": 50.0,
  "uom": "MT",
  "deliveryLocation": "Pune, Maharashtra",
  "region": "Domestic",
  "targetDeliveryDate": "2026-12-20",
  "comments": "Prime virgin grade required with COA."
}
```
- **Validation Rules:**
  - `productId`: Required, must exist in `[CollectiveProducts]`.
  - `requiredQuantity`: Must be $\ge \text{MinEnquiryQuantity}$.
  - `email`: Valid RFC 5322 email syntax.
  - `phone`: Valid 10-digit mobile number with optional country code.
- **Response Format (`201 Created`):**
```json
{
  "success": true,
  "message": "Your purchase requirement has been pooled successfully.",
  "data": {
    "enquiryId": 108,
    "totalPooledDemand": 500.0,
    "productName": "Polyvinyl Chloride (PVC Resin)"
  }
}
```

#### 1.3 `POST /api/admin/products`
Publishes a new collective buying commodity round.
- **Access Level:** Admin (`verifyAdminToken`)
- **Request Body:**
```json
{
  "productName": "Linear Alkyl Benzene (LAB)",
  "category": "Solvents & Chemicals",
  "gradeVariant": "Commercial Grade",
  "sku": "SKU-CHEM-LAB-01",
  "hsnCode": "381700",
  "uom": "MT",
  "minEnquiryQuantity": 20.0,
  "maxEnquiryQuantity": 5000.0,
  "domesticSuccessFeePercent": 1.50,
  "importSuccessFeePercent": 2.00,
  "enquiryOpeningDate": "2026-12-01",
  "enquiryClosingDate": "2026-12-31"
}
```
- **Validation Rules:**
  - `domesticSuccessFeePercent` and `importSuccessFeePercent`: **COMPULSORY** ($\ge 0.00$).
  - `enquiryClosingDate` must be $\ge \text{enquiryOpeningDate}$.

---

### Module 2: RFQ Aggregation & Vendor Dispatch

#### 2.1 `GET /api/potential-vendors`
Returns qualified suppliers filtered by category and domestic/international source.
- **Access Level:** Admin (`verifyAdminToken`)
- **Query Parameters:**
  - `category` (string, optional)
  - `source` (enum: `DOMESTIC`, `INTERNATIONAL`, `ALL`)
  - `search` (string, search across vendor name or email)
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "count": 3,
  "data": [
    {
      "id": 14,
      "vendorName": "Skant Healthcare Ltd",
      "contactPerson": "Amit Sharma",
      "email": "sales@skanthealthcare.com",
      "category": "Polymers",
      "source": "DOMESTIC",
      "vendorRating": 4.8
    }
  ]
}
```

#### 2.2 `POST /api/send-enquiry-email`
Consolidates buyer demand clusters and dispatches a single high-volume RFQ email to selected vendors.
- **Access Level:** Admin (`verifyAdminToken`)
- **Request Body:**
```json
{
  "mode": "vendor-collective",
  "productId": "PROD-PVC-K67",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "category": "Polymers",
  "grade": "K-67",
  "totalDemand": 500.0,
  "uom": "MT",
  "selectedVendors": [
    { "id": 14, "name": "Skant Healthcare Ltd", "email": "sales@skanthealthcare.com" },
    { "id": 22, "name": "Reliance Petrochem Dist", "email": "b2b@reliancepetro.com" }
  ],
  "enquiries": [
    { "id": 101, "requiredQuantity": 300.0, "deliveryLocation": "Pune, Maharashtra" },
    { "id": 102, "requiredQuantity": 200.0, "deliveryLocation": "Surat, Gujarat" }
  ]
}
```
- **Processing Logic:**
  1. Generates unique RFQ reference: `RFQ-CB-2026-XXXX`.
  2. Runs `sanitizeEnquiriesForVendor()` stripping buyer names and contact info.
  3. Generates tokenized URL: `/supply-offer?rfq=[REF]&product=...&demand=...`.
  4. Inserts dispatch record into `[SentSupplyOffers]`.
  5. Queues transactional email via SMTP with CC to `sales@synergy5m.com`.
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "message": "Consortium RFQ successfully dispatched to 2 vendors.",
  "rfqReference": "RFQ-CB-2026-4077",
  "dispatchedCount": 2
}
```

---

### Module 3: Vendor Quotation & Document Portal

#### 3.1 `GET /api/supply-offer/rfq-context`
Fetches aggregate demand parameters to pre-fill the vendor quotation submission portal.
- **Access Level:** Tokenized / Public via `?rfq=...`
- **Query Parameters:** `rfq` (Required)
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "rfqReference": "RFQ-CB-2026-4077",
    "productName": "Polyvinyl Chloride (PVC Resin)",
    "category": "Polymers",
    "grade": "K-67",
    "totalDemand": 500.0,
    "uom": "MT",
    "destinationClusters": "Pune (300 MT), Surat (200 MT)",
    "status": "Sent"
  }
}
```

#### 3.2 `POST /api/supply-offer/submit`
Submits a formal commercial supply quotation against an active RFQ.
- **Access Level:** Public / Tokenized (`publicFormLimiter`)
- **Request Body:**
```json
{
  "rfqReference": "RFQ-CB-2026-4077",
  "opportunityId": "PROD-PVC-K67",
  "vendorQuotationNo": "QT-2026-9041",
  "quotationDate": "2026-11-30",
  "quotationValidUntil": "2026-12-15",
  "vendorName": "Skant Healthcare Ltd",
  "contactPerson": "Amit Sharma",
  "vendorEmail": "sales@skanthealthcare.com",
  "mobileNumber": "+91 98111 22334",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "offeredQuantity": 500.0,
  "moq": 50.0,
  "offeredUnitPrice": 88.00,
  "currency": "INR",
  "priceBasis": "Ex-Works",
  "gstRate": 18.00,
  "freightIncluded": false,
  "freightCharges": 2.50,
  "otherCharges": 1.32,
  "deliveryLeadTimeDays": 7,
  "paymentTerms": "30 Days Credit",
  "advancePaymentPercentage": 0.00,
  "creditPeriodDays": 30,
  "commercialRemarks": "Ready stock at Dahej plant. Immediate dispatch.",
  "declarationConfirmed": true
}
```
- **Backend Validation & Auto-Calculation:**
  $$\text{Total Basic} = 88.00 \times 500 = ₹44,000.00$$
  $$\text{Landed Unit Price} = 88.00 + 2.50 + 1.32 = ₹91.82/\text{kg}$$
  $$\text{GST Amount} = (44,000 + 1,250) \times 0.18 = ₹8,145.00$$
  $$\text{Grand Total Value} = 44,000 + 1,250 + 660 + 8,145 = ₹54,055.00$$
- **Response Format (`201 Created`):**
```json
{
  "success": true,
  "message": "Quotation submitted successfully.",
  "offerReference": "OFFER-CB-1793868195958",
  "documentUrl": "/supply-offer/view?offerRef=OFFER-CB-1793868195958"
}
```

#### 3.3 `GET /api/supply-offer/view/:offerRef`
Fetches complete itemized quotation details to render printable official PDF documents.
- **Access Level:** Public via valid `offerRef`
- **Response Format (`200 OK`):** Complete 50-column quotation object matching `[SupplyOfffertbl]` schema.

---

### Module 4: Commercial Evaluation & Sourcing Actions

#### 4.1 `GET /api/supply-offers/evaluation`
Returns the side-by-side comparative evaluation matrix for all bids received under an RFQ round, pre-scored with the 100-Point Composite Algorithm.
- **Access Level:** Admin (`verifyAdminToken`)
- **Query Parameters:** `rfq` (string, required)
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "rfqReference": "RFQ-CB-2026-4077",
  "totalDemand": 500.0,
  "uom": "MT",
  "quotesCount": 2,
  "quotes": [
    {
      "offerReference": "OFFER-CB-1793868195958",
      "vendorName": "Skant Healthcare Ltd",
      "basicUnitPrice": 88.00,
      "freightCharges": 2.50,
      "landedUnitPrice": 91.82,
      "offeredQuantity": 500.0,
      "deliveryLeadTimeDays": 7,
      "paymentTerms": "30 Days Credit",
      "score": 94.5,
      "rank": "L1",
      "status": "Submitted"
    },
    {
      "offerReference": "OFFER-CB-1793868196120",
      "vendorName": "Reliance Petrochem Dist",
      "basicUnitPrice": 91.50,
      "freightCharges": 0.00,
      "landedUnitPrice": 93.37,
      "offeredQuantity": 300.0,
      "deliveryLeadTimeDays": 14,
      "paymentTerms": "100% Advance",
      "score": 78.2,
      "rank": "L2",
      "status": "Submitted"
    }
  ]
}
```

#### 4.2 `POST /api/supply-offers/evaluate`
Executes sourcing committee decisions. Supports 4 distinct operational actions via payload polymorphism:

##### Action A: Single Vendor Award (`action: "award"`)
```json
{
  "action": "award",
  "offerRef": "OFFER-CB-1793868195958",
  "rfqReference": "RFQ-CB-2026-4077",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "awardRemarks": "Approved by Sourcing Committee: Lowest landed price and 30-day credit."
}
```

##### Action B: Request Counter-Rate / Price Revision (`action: "counter"`)
```json
{
  "action": "counter",
  "offerRef": "OFFER-CB-1793868195958",
  "rfqReference": "RFQ-CB-2026-4077",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "counterUnitPrice": 85.00,
  "counterRemarks": "High volume pooled (500 MT). Target rate ₹85/kg required to lock round."
}
```

##### Action C: Multi-Source Split Allocation (`action: "split"`)
```json
{
  "action": "split",
  "rfqReference": "RFQ-CB-2026-4077",
  "productName": "Polyvinyl Chloride (PVC Resin)",
  "splits": [
    {
      "offerRef": "OFFER-CB-1793868195958",
      "vendorName": "Skant Healthcare Ltd",
      "allocatedQty": 300.0,
      "splitPercent": 60.0,
      "remarks": "Primary supplier - 60% volume"
    },
    {
      "offerRef": "OFFER-CB-1793868196120",
      "vendorName": "Reliance Petrochem Dist",
      "allocatedQty": 200.0,
      "splitPercent": 40.0,
      "remarks": "Secondary supplier - 40% volume"
    }
  ]
}
```
- **Validation Rule:** Backend enforces $\sum \text{splitPercent} = 100.0\%$.

##### Action D: Reset Evaluation Status (`action: "reset"`)
Reverts quote statuses to `Submitted` for renegotiation.

---

### Module 5: Buyer Quota Allocation & Proforma Offers

#### 5.1 `POST /api/buyer-allocations/generate`
Formulates buyer quota allocations based on awarded vendor capacity and landed pricing.
- **Access Level:** Admin (`verifyAdminToken`)
- **Request Body:**
```json
{
  "opportunityId": "PROD-PVC-K67",
  "winningOfferRef": "OFFER-CB-1793868195958"
}
```
- **Processing:** Inserts records into `[CollectiveOffers]` with 72-hour expiration timestamps (`DATEADD(hour, 72, GETDATE())`).
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "message": "Allocations generated for 8 buyers.",
  "allocatedCount": 8,
  "totalAllocatedQty": 500.0
}
```

#### 5.2 `POST /api/buyer-allocations/send-email`
Dispatches personalized Proforma Offer notification emails to allocated buyers.
- **Access Level:** Admin (`verifyAdminToken`)
- **Request Body:** `{ "allocationId": "ALLOC-2026-0012" }`
- **Outcome:** Email dispatched with link to `/buyer/offer/ALLOC-2026-0012`.

#### 5.3 `POST /api/buyer-allocations/respond`
Handles buyer order confirmation, PO document upload, and bank advance payment details.
- **Access Level:** Public / Tokenized (`uploadFields` middleware)
- **Request (Multipart Form-Data):**
  - `allocationId` (string, required)
  - `action` (string, `accept` or `reject`)
  - `buyerPoNumber` (string, required if accepted)
  - `poFile` (binary PDF/DOCX file, $\le 10\text{MB}$)
  - `paymentMode` (string: `RTGS`, `NEFT`, `LC`)
  - `advanceUtrNumber` (string, required)
  - `advanceAmount` (decimal)
- **Response Format (`200 OK`):**
```json
{
  "success": true,
  "message": "Order confirmed. Booking reference generated.",
  "bookingReference": "BOOK-2026-9041",
  "paymentStatus": "Advance Secured"
}
```

---

### Module 6: Master PO Execution & Settlement

#### 6.1 `POST /api/master-po/issue`
Issues the back-to-back Master Purchase Order to the winning manufacturer for the cumulative pooled volume.
- **Access Level:** Admin (`verifyAdminToken`)
- **Request Body:**
```json
{
  "offerReference": "OFFER-CB-1793868195958",
  "advanceDisbursed": 8800.00,
  "deliveryManifestJson": [
    { "destination": "Pune Hub", "quantity": 300.0, "consignee": "Warehouse A" },
    { "destination": "Surat Hub", "quantity": 200.0, "consignee": "Warehouse B" }
  ]
}
```
- **Response Format (`201 Created`):**
```json
{
  "success": true,
  "masterPoNumber": "MPO-SYN-2026-004",
  "contractValue": 54055.00,
  "status": "Issued"
}
```

---

## 4. Inbound Webhooks & Event Verification

### 4.1 Bank Escrow Payment Notification Webhook
- **Endpoint:** `POST /api/webhooks/bank-deposit`
- **Purpose:** Automatically verifies buyer advance payments and transitions booking records to `Advance Secured`.
- **Signature Verification:**
  - Header: `X-Synergy-Signature`
  - Formula: $\text{HMAC-SHA256}(\text{RawBody}, \text{BANK\_WEBHOOK\_SECRET})$
  - Requests failing signature verification are rejected immediately with `401 Unauthorized`.
- **Idempotency:** Header `Idempotency-Key` is validated against previously processed transaction IDs to prevent duplicate booking confirmations.

---

## 5. Rate Limiting & Denial-of-Service Defense

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              RATE LIMITING SPECIFICATIONS                              │
├────────────────────┬──────────────────────┬──────────────────────┬─────────────────────┤
│ LIMITER INSTANCE   │ APPLIED ENDPOINTS    │ WINDOW / MAX REQ     │ ACTION ON EXCEED    │
├────────────────────┼──────────────────────┼──────────────────────┼─────────────────────┤
│ `publicFormLimiter`│ /api/public/enquiries│ 15 Minutes /         │ HTTP 429: Too many  │
│                    │ /api/supply-offer/sub│ 20 Submissions per IP│ submissions.        │
├────────────────────┼──────────────────────┼──────────────────────┼─────────────────────┤
│ `loginLimiter`     │ /api/admin/login     │ 15 Minutes /         │ HTTP 429: Brute-    │
│                    │                      │ 5 Attempts per IP    │ force lockout.      │
├────────────────────┼──────────────────────┼──────────────────────┼─────────────────────┤
│ `globalApiLimiter` │ All /api/* endpoints │ 1 Minute /           │ HTTP 429: Scraping  │
│                    │                      │ 120 Requests per IP  │ throttle.           │
└────────────────────┴──────────────────────┴──────────────────────┴─────────────────────┘
```

---

## 6. Environment Variables Reference

```ini
# Core Server Configuration
PORT=5000
NODE_ENV=production
APP_BASE_URL=https://synergy5m.com

# Database Connection String (Azure SQL Database)
DB_CONNECTION_STRING=Server=tcp:synergy5m.database.windows.net,1433;Initial Catalog=synergy5m_db;Persist Security Info=False;User ID=synergyadmin;Password=YourPassword;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;

# JWT Authentication
JWT_SECRET=super_secret_jwt_signing_key_min_64_characters
JWT_EXPIRES_IN=7d

# SMTP Transactional Email
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=sales@synergy5m.com
SMTP_PASS=app_specific_secure_password
SALES_EMAIL=sales@synergy5m.com

# Inbound Webhooks
BANK_WEBHOOK_SECRET=bank_escrow_hmac_secret_key

# File Uploads
UPLOAD_DIR=uploads/
MAX_FILE_SIZE_BYTES=10485760
```

---

## 7. Data Privacy, Error Handling & Failure Recovery

### 7.1 Data Privacy Guarantees
- **Client-Side Secret Shielding:** API keys, database credentials, and SMTP passwords are never exposed in frontend bundles or returned in JSON responses.
- **Payload Scrubbing:** Exception stack traces are suppressed in production mode (`NODE_ENV=production`), returning generic error messages to clients while logging full traces internally.

### 7.2 Fault Tolerance & Recovery Protocols
1. **SMTP Gateway Failure:** If the email server times out during quotation dispatch, the database transaction **does not fail**. The quotation record is committed, the email is logged as `DeliveryStatus = 'Queued'` in `[EmailDispatchHistory]`, and an asynchronous retry worker re-dispatches the notice.
2. **Database Auto-Reconnect:** In the event of transient Azure SQL connection drops, the `mssql` connection pool automatically handles re-connection attempts with exponential backoff before throwing a 500 error.

---
*End of API Specification & Integration Contract (API.md)*
