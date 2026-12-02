# Database Architecture & Data Model Specification (DATABASE.md)
## Synergy5M B2B Demand Pooling & Collective Procurement Consortium Platform

**Document Version:** 1.0.0  
**Status:** Approved / Single Source of Truth for Data Architecture & DBAs  
**Target References:** [PRD.md](file:///c:/Nikita/Synergy5m-Website/PRD.md) • [ARCHITECTURE.md](file:///c:/Nikita/Synergy5m-Website/ARCHITECTURE.md)  
**Author:** Senior Database Architect & Backend Data Engineer  
**Last Updated:** November 2026  

---

## 1. Database Technology & Engine Specification

### 1.1 RDBMS Selection
The platform utilizes **Microsoft Azure SQL Database** (PaaS Managed Engine / SQL Server 2022+ compatibility level 150+).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              DATABASE ENGINE CONFIGURATION                             │
├─────────────────────────┬──────────────────────────────────────────────────────────────┤
│ PARAMETER               │ SPECIFICATION / PRODUCTION SETTING                           │
├─────────────────────────┼──────────────────────────────────────────────────────────────┤
│ Engine Type             │ Microsoft Azure SQL Database (General Purpose / Serverless)  │
│ Compatibility Level     │ 150 (SQL Server 2019 / 2022)                                 │
│ Default Collation       │ Latin1_General_100_CI_AS_SC_UTF8 (UTF-8 Unicode Support)     │
│ Storage Engine          │ Rowstore B-Tree with Clustered Primary Keys                  │
│ Encryption at Rest      │ Transparent Data Encryption (TDE) with Service-Managed Keys  │
│ Encryption in Transit   │ Mandatory TLS 1.3 (Encrypt=True; TrustServerCertificate=False)│
│ Connection Protocol     │ TDS (Tabular Data Stream) via `mssql` Node.js connection pool│
└─────────────────────────┴──────────────────────────────────────────────────────────────┘
```

### 1.2 Architectural Principles for Data
1. **Financial Precision:** Currency, tax amounts, freight charges, and landed unit prices are strictly stored as `DECIMAL(18, 2)`. Floating-point numbers (`FLOAT`, `REAL`) are strictly forbidden.
2. **Strict Referential Integrity:** Foreign keys enforce data sanity across product rounds, inquiries, bids, and order allocations. Cascade deletes are disabled (`ON DELETE NO ACTION`) on all financial records to preserve permanent audit trails.
3. **Structured vs. Semi-Structured Data:** Core transactional attributes (rates, quantities, terms, timestamps) are modeled as discrete indexed relational columns. Staggered delivery schedules, file attachments, and audit payloads are stored as `NVARCHAR(MAX)` validated JSON.
4. **Anti-Disintermediation Air-Gap:** Sensitive buyer identities (`CompanyName`, `ContactPerson`, `Phone`, `Email`) are segregated in `[CollectiveEnquiries]`. Supplier quotation tables store only sanitized RFQ references and masked destination clusters.

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    CollectiveProducts ||--o{ CollectiveEnquiries : "aggregates demand"
    CollectiveProducts ||--o{ SentSupplyOffers : "dispatches RFQ"
    Potential_Vendor ||--o{ SentSupplyOffers : "receives RFQ"
    SentSupplyOffers ||--o{ SupplyOfffertbl : "receives bids"
    CollectiveEnquiries ||--o{ CollectiveOffers : "allocated quota"
    SupplyOfffertbl ||--o{ CollectiveOffers : "supplies volume"
    CollectiveOffers ||--o{ OrderBookingTbl : "books contract"
    SupplyOfffertbl ||--o{ MasterPurchaseOrders : "executes back-to-back"
    OrderBookingTbl ||--o{ MasterPurchaseOrders : "consolidates into"

    CollectiveProducts {
        nvarchar Id PK "PROD-YYYY-XXXX"
        nvarchar ProductName "Commodity Name"
        nvarchar Category "Polymers, Solvents, etc"
        nvarchar GradeVariant "K-67, Prime Virgin"
        nvarchar Sku "Internal Stock Code"
        nvarchar HsnCode "Tax Harmonized Code"
        nvarchar Status "Open for Enquiries"
        nvarchar Uom "MT, Kg, Liters"
        decimal MinEnquiryQuantity "Minimum threshold"
        decimal MaxEnquiryQuantity "Maximum target"
        decimal DomesticSuccessFeePercent "Compulsory Fee %"
        decimal ImportSuccessFeePercent "Compulsory Fee %"
        date EnquiryOpeningDate "Round Start"
        date EnquiryClosingDate "Round End"
        nvarchar ProductJson "Extended Attributes"
        datetime CreatedAt "Audit Timestamp"
        datetime UpdatedAt "Audit Timestamp"
    }

    CollectiveEnquiries {
        int Id PK "Auto Identity"
        nvarchar ProductId FK "PROD Reference"
        nvarchar CompanyName "Buyer Enterprise Name"
        nvarchar ContactPerson "Procurement Officer"
        nvarchar Email "Buyer Contact Email"
        nvarchar Phone "Mobile / Telephone"
        decimal RequiredQuantity "Demanded Tonnage"
        nvarchar Uom "MT"
        nvarchar DeliveryLocation "City, State, Pincode"
        nvarchar Region "Domestic / International"
        date TargetDeliveryDate "Requested Arrival"
        nvarchar Comments "Special Spec Notes"
        nvarchar Status "Pooled / Allocated"
        datetime CreatedAt "Audit Timestamp"
    }

    Potential_Vendor {
        int Id PK "Auto Identity"
        nvarchar VendorName "Company Title"
        nvarchar ContactPerson "Sales Representative"
        nvarchar Email "Quotation Email"
        nvarchar Phone "Contact Number"
        nvarchar Category "Product Class"
        nvarchar Source "DOMESTIC / INTERNATIONAL"
        nvarchar VerificationStatus "Verified / Pending"
        decimal VendorRating "1.0 - 5.0 Scale"
        datetime CreatedAt "Registration Date"
    }

    SentSupplyOffers {
        int Id PK "Auto Identity"
        nvarchar RfqReference UK "RFQ-CB-YYYY-XXXX"
        nvarchar OpportunityId FK "PROD Reference"
        int VendorId FK "Vendor Directory ID"
        nvarchar VendorName "Supplier Name"
        nvarchar VendorEmail "Recipient Email"
        nvarchar ProductName "Product Name"
        nvarchar Category "Commodity Category"
        nvarchar Grade "Grade / Spec"
        decimal TotalDemand "Aggregated Pooled MT"
        nvarchar Uom "MT"
        nvarchar Destination "Masked Clusters"
        int BuyerEnquiriesCount "Total Buyers Pooled"
        nvarchar SubmitOfferUrl "Tokenized Portal Link"
        nvarchar Status "Sent / Bid Received"
        datetime SentAt "Dispatch Timestamp"
        datetime CreatedAt "Audit Timestamp"
    }

    SupplyOfffertbl {
        int Id PK "Auto Identity"
        nvarchar OfferReference UK "OFFER-CB-XXXX"
        nvarchar RfqReference FK "RFQ Reference"
        nvarchar OpportunityId "Product Round ID"
        nvarchar VendorQuotationNo "Vendor Invoice/Quote #"
        date QuotationDate "Vendor Issue Date"
        date QuotationValidUntil "Quote Expiry"
        nvarchar VendorName "Supplier Legal Entity"
        nvarchar ContactPerson "Signatory Person"
        nvarchar VendorEmail "Supplier Email"
        nvarchar MobileNumber "Supplier Phone"
        nvarchar ProductName "Product Quoted"
        nvarchar Category "Category"
        nvarchar Grade "Grade Quoted"
        decimal TotalRequiredDemand "Demand Target"
        nvarchar Uom "MT"
        nvarchar Destination "Delivery Hub"
        bit CanSupplyFull "1 = 100%, 0 = Partial"
        decimal OfferedQuantity "Supplied Tonnage"
        decimal Moq "Minimum Order Qty"
        decimal MaxSupplyCapacity "Max Production Cap"
        nvarchar ProductAvailability "Ready / Production"
        nvarchar PackagingType "Bags, Drums, Bulk"
        decimal OfferedUnitPrice "Ex-Works Base Price"
        nvarchar Currency "INR / USD"
        nvarchar PriceBasis "Ex-Works / FOR / CIF"
        decimal GstRate "Standard 18%"
        decimal GstAmount "Total GST Value"
        bit FreightIncluded "1 = Inc, 0 = Extra"
        decimal FreightCharges "Freight Amount"
        decimal OtherCharges "Compulsory Platform Fee"
        decimal TotalBasicAmount "Basic Value"
        decimal EstimatedTotalValue "Grand Order Value"
        int DeliveryLeadTimeDays "Turnaround Days"
        date ExpectedDispatchDate "Dispatch Target"
        date ExpectedDeliveryDate "Arrival Target"
        nvarchar TransportationResponsibility "Vendor / Buyer"
        nvarchar PaymentTerms "Payment Condition"
        decimal AdvancePaymentPercentage "0 - 100%"
        int CreditPeriodDays "Credit Window"
        nvarchar EnquiryAllocationsJson "Cluster breakdown"
        nvarchar StaggeredScheduleJson "Shipment batches"
        nvarchar AttachmentsJson "COA, Spec Sheets"
        decimal EvaluationScore "0 - 100 Composite"
        nvarchar EvaluationRank "L1, L2, L3"
        nvarchar Status "Submitted / Awarded / Split"
        datetime CreatedAt "Audit Timestamp"
        datetime UpdatedAt "Audit Timestamp"
    }

    CollectiveOffers {
        nvarchar Id PK "ALLOC-YYYY-XXXX"
        nvarchar OpportunityId FK "PROD Reference"
        int EnquiryId FK "Buyer Enquiry Ref"
        nvarchar OfferReference FK "Winning Quote Ref"
        nvarchar ProductName "Product Title"
        nvarchar BuyerCompanyName "Masked / Real Buyer"
        nvarchar BuyerEmail "Recipient Email"
        decimal AllocatedQuantity "Assigned Tonnage"
        decimal UnitBasePrice "Supplier Base Rate"
        decimal UnitFreight "Freight per Unit"
        decimal UnitPlatformFee "Platform Success Fee"
        decimal UnitLandedPrice "Final Buyer Unit Price"
        decimal TotalOrderValue "Grand Landed Value"
        nvarchar Status "Proforma Issued / Accepted"
        datetime ProformaExpiresAt "72h Countdown Deadline"
        datetime CreatedAt "Issue Timestamp"
        datetime UpdatedAt "Audit Timestamp"
    }

    OrderBookingTbl {
        int Id PK "Auto Identity"
        nvarchar BookingReference UK "BOOK-YYYY-XXXX"
        nvarchar AllocationId FK "Allocation Ref"
        nvarchar BuyerPoNumber "Corporate PO #"
        nvarchar BuyerPoFilePath "Stored PO Document"
        nvarchar PaymentMode "RTGS / NEFT / LC / Gateway"
        nvarchar AdvanceUtrNumber "Bank Transaction UTR"
        decimal AdvanceAmountReceived "Secured Deposit"
        nvarchar PaymentStatus "Advance Secured"
        nvarchar DeliveryStatus "Processing / Dispatched"
        nvarchar GrnFilePath "Accepted Weight Slip"
        datetime SettlementDate "Fee Realization Date"
        datetime CreatedAt "Booking Timestamp"
    }

    MasterPurchaseOrders {
        int Id PK "Auto Identity"
        nvarchar MasterPoNumber UK "MPO-SYN-YYYY-XXX"
        nvarchar OfferReference FK "Winning Bid Ref"
        nvarchar VendorName "Manufacturer Name"
        decimal TotalContractQty "Total Pooled MT"
        decimal ContractValue "Manufacturer PO Total"
        decimal AdvancePaidToVendor "Advance Disbursed"
        nvarchar PoFilePath "Signed Master PO PDF"
        nvarchar PoStatus "Issued / Fulfilled"
        datetime IssuedAt "Dispatch Timestamp"
    }

    EmailDispatchHistory {
        int Id PK "Auto Identity"
        nvarchar MessageType "RFQ / Quote / Proforma / PO"
        nvarchar RecipientEmail "Destination Address"
        nvarchar SubjectLine "Email Subject"
        nvarchar ReferenceNumber "RFQ / Offer / Alloc Ref"
        nvarchar DeliveryStatus "Success / Failed"
        nvarchar ErrorDetails "SMTP Exception"
        datetime DispatchedAt "Dispatch Timestamp"
    }
```

---

## 3. Relational Table Specifications

### 3.1 `[dbo].[CollectiveProducts]` (Product Rounds & Monetization)
Defines commodity rounds and mandates the platform's core monetization model.

```sql
CREATE TABLE [dbo].[CollectiveProducts] (
    [Id] NVARCHAR(100) NOT NULL,
    [ProductName] NVARCHAR(255) NOT NULL,
    [Category] NVARCHAR(150) NOT NULL,
    [GradeVariant] NVARCHAR(150) NULL,
    [Sku] NVARCHAR(100) NULL,
    [HsnCode] NVARCHAR(50) NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT 'Open for Enquiries',
    [Uom] NVARCHAR(50) NOT NULL DEFAULT 'MT',
    [MinEnquiryQuantity] DECIMAL(18, 2) NOT NULL DEFAULT 1.00,
    [MaxEnquiryQuantity] DECIMAL(18, 2) NULL,
    [DomesticSuccessFeePercent] DECIMAL(5, 2) NOT NULL DEFAULT 1.50,
    [ImportSuccessFeePercent] DECIMAL(5, 2) NOT NULL DEFAULT 2.00,
    [EnquiryOpeningDate] DATE NOT NULL,
    [EnquiryClosingDate] DATE NOT NULL,
    [ProductJson] NVARCHAR(MAX) NULL,
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),
    [UpdatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_CollectiveProducts] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [CK_CollectiveProducts_Dates] CHECK ([EnquiryClosingDate] >= [EnquiryOpeningDate]),
    CONSTRAINT [CK_CollectiveProducts_Fees] CHECK ([DomesticSuccessFeePercent] >= 0.00 AND [ImportSuccessFeePercent] >= 0.00),
    CONSTRAINT [CK_CollectiveProducts_Status] CHECK ([Status] IN ('Draft', 'Open for Enquiries', 'Under RFQ', 'Evaluation', 'Closed', 'Cancelled'))
);
```

### 3.2 `[dbo].[CollectiveEnquiries]` (Demand Pooling Ledger)
Stores industrial buyer purchase demand pooled under active product rounds.

```sql
CREATE TABLE [dbo].[CollectiveEnquiries] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [ProductId] NVARCHAR(100) NOT NULL,
    [ProductName] NVARCHAR(255) NOT NULL,
    [CompanyName] NVARCHAR(255) NOT NULL,
    [ContactPerson] NVARCHAR(255) NOT NULL,
    [Email] NVARCHAR(255) NOT NULL,
    [Phone] NVARCHAR(50) NOT NULL,
    [RequiredQuantity] DECIMAL(18, 2) NOT NULL,
    [Uom] NVARCHAR(50) NOT NULL DEFAULT 'MT',
    [DeliveryLocation] NVARCHAR(255) NOT NULL,
    [Region] NVARCHAR(100) NOT NULL DEFAULT 'Domestic',
    [TargetDeliveryDate] DATE NULL,
    [Comments] NVARCHAR(MAX) NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT 'Submitted',
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_CollectiveEnquiries] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_CollectiveEnquiries_Product] FOREIGN KEY ([ProductId]) 
        REFERENCES [dbo].[CollectiveProducts] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [CK_CollectiveEnquiries_Qty] CHECK ([RequiredQuantity] > 0.00),
    CONSTRAINT [CK_CollectiveEnquiries_Status] CHECK ([Status] IN ('Submitted', 'Pooled', 'Allocated', 'Confirmed', 'Cancelled'))
);
```

### 3.3 `[dbo].[Potential_Vendor]` (Master Vendor Directory)
Master registry of qualified industrial manufacturers, authorized importers, and distributors.

```sql
CREATE TABLE [dbo].[Potential_Vendor] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [VendorName] NVARCHAR(255) NOT NULL,
    [ContactPerson] NVARCHAR(255) NULL,
    [Email] NVARCHAR(255) NOT NULL,
    [Phone] NVARCHAR(50) NULL,
    [Category] NVARCHAR(150) NOT NULL,
    [Source] NVARCHAR(50) NOT NULL DEFAULT 'DOMESTIC',
    [Country] NVARCHAR(100) NOT NULL DEFAULT 'India',
    [VerificationStatus] NVARCHAR(50) NOT NULL DEFAULT 'Verified',
    [VendorRating] DECIMAL(3, 2) NOT NULL DEFAULT 4.50,
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_Potential_Vendor] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [CK_Potential_Vendor_Source] CHECK ([Source] IN ('DOMESTIC', 'INTERNATIONAL')),
    CONSTRAINT [CK_Potential_Vendor_Rating] CHECK ([VendorRating] BETWEEN 1.00 AND 5.00)
);
```

### 3.4 `[dbo].[SentSupplyOffers]` (Dispatched Consortium RFQs)
Audits high-volume bulk RFQs dispatched to candidate category suppliers.

```sql
CREATE TABLE [dbo].[SentSupplyOffers] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [RfqReference] NVARCHAR(100) NOT NULL,
    [OpportunityId] NVARCHAR(100) NOT NULL,
    [VendorId] INT NULL,
    [VendorName] NVARCHAR(255) NOT NULL,
    [VendorEmail] NVARCHAR(255) NOT NULL,
    [ProductName] NVARCHAR(255) NOT NULL,
    [Category] NVARCHAR(255) NULL,
    [Grade] NVARCHAR(255) NULL,
    [TotalDemand] DECIMAL(18, 2) NOT NULL,
    [Uom] NVARCHAR(50) NOT NULL DEFAULT 'MT',
    [Destination] NVARCHAR(255) NULL,
    [BuyerEnquiriesCount] INT NOT NULL DEFAULT 1,
    [SubmitOfferUrl] NVARCHAR(MAX) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT 'Sent',
    [SentAt] DATETIME NOT NULL DEFAULT GETDATE(),
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_SentSupplyOffers] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_SentSupplyOffers_RfqVendor] UNIQUE ([RfqReference], [VendorEmail]),
    CONSTRAINT [FK_SentSupplyOffers_Product] FOREIGN KEY ([OpportunityId]) 
        REFERENCES [dbo].[CollectiveProducts] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [CK_SentSupplyOffers_Demand] CHECK ([TotalDemand] > 0.00),
    CONSTRAINT [CK_SentSupplyOffers_Status] CHECK ([Status] IN ('Sent', 'Bid Received', 'Closed / Won', 'Closed / Lost', 'Expired'))
);
```

### 3.5 `[dbo].[SupplyOfffertbl]` (Vendor Quotations & Evaluation Matrix)
The core commercial quotation engine recording multi-factor parameters submitted by vendors.

```sql
CREATE TABLE [dbo].[SupplyOfffertbl] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [OfferReference] NVARCHAR(100) NOT NULL,
    [RfqReference] NVARCHAR(100) NOT NULL,
    [OpportunityId] NVARCHAR(100) NOT NULL,
    [VendorQuotationNo] NVARCHAR(100) NOT NULL,
    [QuotationDate] DATE NOT NULL,
    [QuotationValidUntil] DATE NOT NULL,
    [VendorName] NVARCHAR(255) NOT NULL,
    [ContactPerson] NVARCHAR(255) NULL,
    [VendorEmail] NVARCHAR(255) NOT NULL,
    [MobileNumber] NVARCHAR(50) NULL,
    [ProductName] NVARCHAR(255) NOT NULL,
    [Category] NVARCHAR(255) NULL,
    [Grade] NVARCHAR(255) NULL,
    [TotalRequiredDemand] DECIMAL(18, 2) NOT NULL,
    [Uom] NVARCHAR(50) NOT NULL DEFAULT 'MT',
    [Destination] NVARCHAR(255) NULL,
    [CanSupplyFull] BIT NOT NULL DEFAULT 1,
    [OfferedQuantity] DECIMAL(18, 2) NOT NULL,
    [Moq] DECIMAL(18, 2) NOT NULL DEFAULT 1.00,
    [MaxSupplyCapacity] DECIMAL(18, 2) NULL,
    [ProductAvailability] NVARCHAR(100) NOT NULL DEFAULT 'Ready Stock',
    [PackagingType] NVARCHAR(100) NOT NULL DEFAULT 'Standard Bags',
    [OfferedUnitPrice] DECIMAL(18, 2) NOT NULL,
    [Currency] NVARCHAR(20) NOT NULL DEFAULT 'INR',
    [PriceBasis] NVARCHAR(50) NOT NULL DEFAULT 'Ex-Works',
    [GstRate] DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
    [GstAmount] DECIMAL(18, 2) NOT NULL,
    [FreightIncluded] BIT NOT NULL DEFAULT 1,
    [FreightCharges] DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    [OtherCharges] DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    [TotalBasicAmount] DECIMAL(18, 2) NOT NULL,
    [EstimatedTotalValue] DECIMAL(18, 2) NOT NULL,
    [DeliveryLeadTimeDays] INT NOT NULL DEFAULT 7,
    [ExpectedDispatchDate] DATE NULL,
    [ExpectedDeliveryDate] DATE NULL,
    [DeliverySchedule] NVARCHAR(100) NULL,
    [TransportationResponsibility] NVARCHAR(100) NOT NULL DEFAULT 'Vendor Scope',
    [PaymentTerms] NVARCHAR(255) NOT NULL DEFAULT '100% Advance',
    [AdvancePaymentPercentage] DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    [CreditPeriodDays] INT NOT NULL DEFAULT 0,
    [EnquiryAllocationsJson] NVARCHAR(MAX) NULL,
    [StaggeredScheduleJson] NVARCHAR(MAX) NULL,
    [AttachmentsJson] NVARCHAR(MAX) NULL,
    [CommercialRemarks] NVARCHAR(MAX) NULL,
    [SpecialConditions] NVARCHAR(MAX) NULL,
    [DeclarationConfirmed] BIT NOT NULL DEFAULT 1,
    [EvaluationScore] DECIMAL(5, 2) NULL,
    [EvaluationRank] NVARCHAR(10) NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT 'Submitted',
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),
    [UpdatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_SupplyOfffertbl] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_SupplyOfffertbl_OfferRef] UNIQUE ([OfferReference]),
    CONSTRAINT [CK_SupplyOfffertbl_Pricing] CHECK ([OfferedUnitPrice] > 0.00 AND [OfferedQuantity] > 0.00),
    CONSTRAINT [CK_SupplyOfffertbl_Validity] CHECK ([QuotationValidUntil] >= [QuotationDate]),
    CONSTRAINT [CK_SupplyOfffertbl_Gst] CHECK ([GstRate] IN (0.00, 5.00, 12.00, 18.00, 28.00)),
    CONSTRAINT [CK_SupplyOfffertbl_Advance] CHECK ([AdvancePaymentPercentage] BETWEEN 0.00 AND 100.00),
    CONSTRAINT [CK_SupplyOfffertbl_Status] CHECK ([Status] IN ('Submitted', 'Under Negotiation', 'Awarded', 'Split Award', 'Rejected', 'Expired'))
);
```

### 3.6 `[dbo].[CollectiveOffers]` (Buyer Quota Allocations)
Maps winning bulk supplier quotation volumes and final landed prices to individual buyers.

```sql
CREATE TABLE [dbo].[CollectiveOffers] (
    [Id] NVARCHAR(100) NOT NULL,
    [OpportunityId] NVARCHAR(100) NOT NULL,
    [EnquiryId] INT NOT NULL,
    [OfferReference] NVARCHAR(100) NOT NULL,
    [ProductName] NVARCHAR(255) NOT NULL,
    [BuyerCompanyName] NVARCHAR(255) NOT NULL,
    [BuyerEmail] NVARCHAR(255) NOT NULL,
    [AllocatedQuantity] DECIMAL(18, 2) NOT NULL,
    [UnitBasePrice] DECIMAL(18, 2) NOT NULL,
    [UnitFreight] DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    [UnitPlatformFee] DECIMAL(18, 2) NOT NULL,
    [UnitLandedPrice] DECIMAL(18, 2) NOT NULL,
    [TotalOrderValue] DECIMAL(18, 2) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT 'Proforma Issued',
    [ProformaExpiresAt] DATETIME NOT NULL,
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),
    [UpdatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_CollectiveOffers] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_CollectiveOffers_Enquiry] FOREIGN KEY ([EnquiryId]) 
        REFERENCES [dbo].[CollectiveEnquiries] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_CollectiveOffers_Offer] FOREIGN KEY ([OfferReference]) 
        REFERENCES [dbo].[SupplyOfffertbl] ([OfferReference]) ON DELETE NO ACTION,
    CONSTRAINT [CK_CollectiveOffers_Qty] CHECK ([AllocatedQuantity] > 0.00),
    CONSTRAINT [CK_CollectiveOffers_Status] CHECK ([Status] IN ('Proforma Issued', 'Accepted', 'Expired', 'Cancelled'))
);
```

### 3.7 `[dbo].[OrderBookingTbl]` (Confirmed Orders & Escrow Tracking)
Stores confirmed buyer commitments backed by corporate POs and verified advance deposits.

```sql
CREATE TABLE [dbo].[OrderBookingTbl] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [BookingReference] NVARCHAR(100) NOT NULL,
    [AllocationId] NVARCHAR(100) NOT NULL,
    [BuyerPoNumber] NVARCHAR(100) NOT NULL,
    [BuyerPoFilePath] NVARCHAR(500) NOT NULL,
    [PaymentMode] NVARCHAR(50) NOT NULL DEFAULT 'RTGS',
    [AdvanceUtrNumber] NVARCHAR(100) NULL,
    [AdvanceAmountReceived] DECIMAL(18, 2) NOT NULL,
    [PaymentStatus] NVARCHAR(50) NOT NULL DEFAULT 'Advance Secured',
    [DeliveryStatus] NVARCHAR(50) NOT NULL DEFAULT 'Processing',
    [GrnFilePath] NVARCHAR(500) NULL,
    [SettlementDate] DATETIME NULL,
    [CreatedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_OrderBookingTbl] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_OrderBookingTbl_BookingRef] UNIQUE ([BookingReference]),
    CONSTRAINT [FK_OrderBookingTbl_Allocation] FOREIGN KEY ([AllocationId]) 
        REFERENCES [dbo].[CollectiveOffers] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [CK_OrderBookingTbl_Advance] CHECK ([AdvanceAmountReceived] >= 0.00),
    CONSTRAINT [CK_OrderBookingTbl_PayStatus] CHECK ([PaymentStatus] IN ('Pending Verification', 'Advance Secured', 'Fully Paid', 'Refunded')),
    CONSTRAINT [CK_OrderBookingTbl_DelStatus] CHECK ([DeliveryStatus] IN ('Processing', 'Dispatched', 'In Transit', 'Delivered', 'GRN Approved'))
);
```

### 3.8 `[dbo].[MasterPurchaseOrders]` (Back-to-Back Production Orders)
Consortium master contract issued directly to the primary manufacturer.

```sql
CREATE TABLE [dbo].[MasterPurchaseOrders] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [MasterPoNumber] NVARCHAR(100) NOT NULL,
    [OfferReference] NVARCHAR(100) NOT NULL,
    [VendorName] NVARCHAR(255) NOT NULL,
    [TotalContractQty] DECIMAL(18, 2) NOT NULL,
    [ContractValue] DECIMAL(18, 2) NOT NULL,
    [AdvancePaidToVendor] DECIMAL(18, 2) NOT NULL,
    [PoFilePath] NVARCHAR(500) NOT NULL,
    [PoStatus] NVARCHAR(50) NOT NULL DEFAULT 'Issued',
    [IssuedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_MasterPurchaseOrders] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_MasterPurchaseOrders_PONumber] UNIQUE ([MasterPoNumber]),
    CONSTRAINT [FK_MasterPurchaseOrders_Offer] FOREIGN KEY ([OfferReference]) 
        REFERENCES [dbo].[SupplyOfffertbl] ([OfferReference]) ON DELETE NO ACTION,
    CONSTRAINT [CK_MasterPurchaseOrders_Status] CHECK ([PoStatus] IN ('Issued', 'Acknowledged', 'In Production', 'Fulfilled', 'Cancelled'))
);
```

### 3.9 `[dbo].[EmailDispatchHistory]` (Immutable Communications Audit Log)

```sql
CREATE TABLE [dbo].[EmailDispatchHistory] (
    [Id] INT IDENTITY(1,1) NOT NULL,
    [MessageType] NVARCHAR(50) NOT NULL,
    [RecipientEmail] NVARCHAR(255) NOT NULL,
    [SubjectLine] NVARCHAR(500) NOT NULL,
    [ReferenceNumber] NVARCHAR(100) NULL,
    [DeliveryStatus] NVARCHAR(50) NOT NULL DEFAULT 'Success',
    [ErrorDetails] NVARCHAR(MAX) NULL,
    [DispatchedAt] DATETIME NOT NULL DEFAULT GETDATE(),

    CONSTRAINT [PK_EmailDispatchHistory] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [CK_EmailDispatchHistory_Status] CHECK ([DeliveryStatus] IN ('Success', 'Failed', 'Queued'))
);
```

---

## 4. Query-Optimized Indexing Strategy

Indexes are created specifically to optimize high-frequency transactional and analytical queries.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              PRODUCTION INDEX SPECIFICATIONS                           │
├──────────────────────────┬────────────────────────────┬────────────────────────────────┤
│ INDEX NAME               │ TARGET TABLE & COLUMNS     │ OPTIMIZED QUERY WORKLOAD       │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_Products_Active       │ [CollectiveProducts]       │ Public catalog listing:        │
│                          │ (Status, ClosingDate)      │ WHERE Status='Open' ORDER BY   │
│                          │ INCLUDE (ProductName, Uom) │ EnquiryClosingDate ASC         │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_Enquiries_DemandPool  │ [CollectiveEnquiries]      │ Real-time demand sum:          │
│                          │ (ProductId, Status)        │ SELECT SUM(RequiredQuantity)   │
│                          │ INCLUDE (RequiredQuantity) │ WHERE ProductId=@P AND Status  │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_SentOffers_RFQRef     │ [SentSupplyOffers]         │ RFQ dispatch check & vendor    │
│                          │ (RfqReference, VendorEmail)│ link token validation          │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_SupplyOffer_EvalMatrix│ [SupplyOfffertbl]          │ Commercial evaluation grid:    │
│                          │ (RfqReference, Status)     │ WHERE RfqReference=@Ref        │
│                          │ INCLUDE (OfferedUnitPrice, │ ORDER BY OfferedUnitPrice ASC  │
│                          │ LandedUnitPrice, LeadTime) │                                │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_CollectiveOffers_Alloc│ [CollectiveOffers]         │ Proforma validation & expiry:  │
│                          │ (Id, Status)               │ WHERE Id=@AllocId AND          │
│                          │ INCLUDE (ProformaExpiresAt)│ ProformaExpiresAt > GETDATE()  │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_Orders_BookingRef     │ [OrderBookingTbl]          │ Order booking status queries & │
│                          │ (BookingReference)         │ delivery milestone tracking    │
├──────────────────────────┼────────────────────────────┼────────────────────────────────┤
│ IX_Email_DispatchedAt    │ [EmailDispatchHistory]     │ Admin email delivery audit log │
│                          │ (DispatchedAt DESC)        │ sorted by latest timestamp     │
└──────────────────────────┴────────────────────────────┴────────────────────────────────┘
```

### 4.1 SQL Index Creation Script
```sql
CREATE NONCLUSTERED INDEX [IX_CollectiveProducts_Status_ClosingDate]
ON [dbo].[CollectiveProducts] ([Status] ASC, [EnquiryClosingDate] ASC)
INCLUDE ([ProductName], [Category], [Uom], [MinEnquiryQuantity]);

CREATE NONCLUSTERED INDEX [IX_CollectiveEnquiries_ProductId_Status]
ON [dbo].[CollectiveEnquiries] ([ProductId] ASC, [Status] ASC)
INCLUDE ([RequiredQuantity], [DeliveryLocation], [CreatedAt]);

CREATE NONCLUSTERED INDEX [IX_SentSupplyOffers_RfqReference]
ON [dbo].[SentSupplyOffers] ([RfqReference] ASC)
INCLUDE ([VendorEmail], [Status], [SentAt]);

CREATE NONCLUSTERED INDEX [IX_SupplyOfffertbl_RfqReference_Status]
ON [dbo].[SupplyOfffertbl] ([RfqReference] ASC, [Status] ASC)
INCLUDE ([OfferedUnitPrice], [LandedUnitPrice], [DeliveryLeadTimeDays], [PaymentTerms], [EvaluationScore]);

CREATE NONCLUSTERED INDEX [IX_CollectiveOffers_Opportunity_Status]
ON [dbo].[CollectiveOffers] ([OpportunityId] ASC, [Status] ASC)
INCLUDE ([AllocatedQuantity], [UnitLandedPrice], [ProformaExpiresAt]);

CREATE NONCLUSTERED INDEX [IX_EmailDispatchHistory_DispatchedAt]
ON [dbo].[EmailDispatchHistory] ([DispatchedAt] DESC)
INCLUDE ([MessageType], [RecipientEmail], [DeliveryStatus]);
```

---

## 5. Security, Row-Level Security & Masking

### 5.1 Anti-Disintermediation Masking View
Suppliers must never query `[CollectiveEnquiries]` directly. The database exposes an anonymized view that masks buyer corporate entities:

```sql
CREATE VIEW [dbo].[vw_VendorSanitizedDemand]
AS
SELECT 
    e.[Id] AS [EnquiryId],
    e.[ProductId],
    p.[ProductName],
    CONCAT(N'Verified Buyer #', e.[Id], N' (', PARSENAME(REPLACE(e.[DeliveryLocation], N',', N'.'), 2), N')') AS [MaskedBuyerIdentifier],
    e.[RequiredQuantity],
    e.[Uom],
    e.[DeliveryLocation] AS [DestinationCluster],
    e.[TargetDeliveryDate]
FROM [dbo].[CollectiveEnquiries] e
INNER JOIN [dbo].[CollectiveProducts] p ON e.[ProductId] = p.[Id]
WHERE e.[Status] IN ('Submitted', 'Pooled');
```

### 5.2 Dynamic Data Masking (DDM)
To protect confidential customer contact info from unauthorized administrative reads:
```sql
ALTER TABLE [dbo].[CollectiveEnquiries]
ALTER COLUMN [Email] ADD MASKED WITH (FUNCTION = 'email()');

ALTER TABLE [dbo].[CollectiveEnquiries]
ALTER COLUMN [Phone] ADD MASKED WITH (FUNCTION = 'partial(2, "XXX-XXXX-", 2)');

ALTER TABLE [dbo].[OrderBookingTbl]
ALTER COLUMN [AdvanceUtrNumber] ADD MASKED WITH (FUNCTION = 'partial(0, "UTR-XXXX-XXXX", 4)');
```

---

## 6. Migration, Seeding & Lifecycle Strategy

### 6.1 Idempotent Migration Pattern
All table and schema modifications in application startups (`collectiveProductRoutes.js`) must adhere to strict idempotency checks using `OBJECT_ID`:

```sql
-- Pattern for table creation
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[TableName]') AND type in (N'U'))
BEGIN
    -- CREATE TABLE STATEMENT
END;

-- Pattern for non-breaking column additions
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID(N'[dbo].[CollectiveProducts]') AND name = 'DomesticSuccessFeePercent')
BEGIN
    ALTER TABLE [dbo].[CollectiveProducts] ADD [DomesticSuccessFeePercent] DECIMAL(5, 2) NOT NULL DEFAULT 1.50;
END;
```

### 6.2 Master Seed Data
Essential commodity categories seeded for immediate platform operation:
```sql
-- Seed Core Master Commodity Categories
IF NOT EXISTS (SELECT 1 FROM [dbo].[CollectiveProducts] WHERE [Id] = 'PROD-PVC-K67-SEED')
BEGIN
    INSERT INTO [dbo].[CollectiveProducts] (
        [Id], [ProductName], [Category], [GradeVariant], [Sku], [HsnCode], 
        [Status], [Uom], [MinEnquiryQuantity], [DomesticSuccessFeePercent], [ImportSuccessFeePercent],
        [EnquiryOpeningDate], [EnquiryClosingDate]
    ) VALUES (
        'PROD-PVC-K67-SEED', 'Polyvinyl Chloride (PVC Resin)', 'Polymers', 'K-67 Suspension Grade',
        'SKU-POL-PVC-001', '390410', 'Open for Enquiries', 'MT', 10.00, 1.50, 2.00,
        CAST(GETDATE() AS DATE), CAST(DATEADD(day, 30, GETDATE()) AS DATE)
    );
END;
```

---

## 7. Backup, Disaster Recovery & High Availability

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                               BACKUP & DISASTER RECOVERY                               │
├──────────────────────┬──────────────────────┬──────────────────────────────────────────┤
│ BACKUP TYPE          │ FREQUENCY            │ RETENTION & STORAGE SLA                  │
├──────────────────────┼──────────────────────┼──────────────────────────────────────────┤
│ Full Database Backup │ Weekly (Automated)   │ 35 Days (Azure Blob Geo-Redundant GRS)   │
│ Differential Backup  │ Every 12 Hours       │ 35 Days (Azure Blob Geo-Redundant GRS)   │
│ Transaction Log      │ Every 5 to 10 Minutes│ Point-In-Time Restore (PITR) to any sec  │
├──────────────────────┼──────────────────────┼──────────────────────────────────────────┤
│ Target RPO           │ < 5 Minutes          │ Maximum potential transaction data loss  │
│ Target RTO           │ < 30 Minutes         │ Time required to restore service in DR   │
└──────────────────────┴──────────────────────┴──────────────────────────────────────────┘
```

---
*End of Database Architecture Specification (DATABASE.md)*
