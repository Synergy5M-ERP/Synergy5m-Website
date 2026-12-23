-- Synergy5M 5th Vertical: Global Trade Connect Relational Schema (Azure SQL / SQL Server)
-- Run this script manually in SSMS or Azure Data Studio.
-- Backend code in server.js intentionally does NOT create these tables automatically.

IF OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.GlobalTradeRegistrations (
    RegistrationId           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GlobalTradeRegistrations PRIMARY KEY,
    ReferenceId              NVARCHAR(40)      NOT NULL,
    CompanyLegalName         NVARCHAR(250)     NOT NULL,
    BrandTradeName           NVARCHAR(200)     NULL,
    CountryOfRegistration    NVARCHAR(120)     NOT NULL,
    YearOfEstablishment      NVARCHAR(10)      NULL,
    CompanyRegNumber         NVARCHAR(120)     NULL,
    LegalConstitution        NVARCHAR(80)      NULL,
    RegisteredAddress        NVARCHAR(500)     NULL,
    FactoryAddresses         NVARCHAR(1000)    NULL,
    Website                  NVARCHAR(255)     NULL,
    CompanyEmail             NVARCHAR(255)     NOT NULL,
    ContactNumber            NVARCHAR(60)      NOT NULL,
    CompanyProfile           NVARCHAR(MAX)     NULL,
    AnnualTurnoverUsd        NVARCHAR(100)     NULL,
    EmployeeRange            NVARCHAR(80)      NULL,
    ManufacturingLocations   NVARCHAR(500)     NULL,
    KeyManagementContact     NVARCHAR(250)     NULL,
    AuthorizedRepresentative NVARCHAR(400)     NULL,
    IndianComplianceJson     NVARCHAR(MAX)     NULL, -- CIN/LLPIN, GSTIN, PAN, IEC, Udyam
    IntlComplianceJson       NVARCHAR(MAX)     NULL, -- National Tax ID, VAT/GST, Exporter/Importer Reg
    BusinessCategories       NVARCHAR(1000)    NOT NULL,
    InvolvedInIntlTrade      BIT               NOT NULL CONSTRAINT DF_GTC_IntlTrade DEFAULT (0),
    CurrentExportCountries   NVARCHAR(500)     NULL,
    CurrentImportCountries   NVARCHAR(500)     NULL,
    HasIntlDistribution      BIT               NOT NULL CONSTRAINT DF_GTC_IntlDist DEFAULT (0),
    WantsNewOverseasRelations BIT              NOT NULL CONSTRAINT DF_GTC_NewRel DEFAULT (1),
    CommercialTermsJson      NVARCHAR(MAX)     NULL, -- Pricing, Payment terms, Delivery & Incoterms
    BusinessDirectionsJson   NVARCHAR(MAX)     NULL, -- F1 export/import/distributor/OEM/JV
    PreferredCountriesJson   NVARCHAR(MAX)     NULL, -- F2 selected priority countries
    FtaReadinessJson         NVARCHAR(MAX)     NULL, -- F4 FTA & Origin documentation readiness
    CertificationsJson       NVARCHAR(MAX)     NULL, -- Section G quality/compliance certifications
    PartnershipsJson         NVARCHAR(MAX)     NULL, -- Section H partnership preferences
    VerificationDocsJson     NVARCHAR(MAX)     NULL, -- Uploaded document filenames/paths
    VerificationStatus       NVARCHAR(60)      NOT NULL CONSTRAINT DF_GTC_VerifStatus DEFAULT ('Registration Submitted'),
    EssentialConsent         BIT               NOT NULL CONSTRAINT DF_GTC_EssConsent DEFAULT (0),
    MarketingConsent         BIT               NOT NULL CONSTRAINT DF_GTC_MktConsent DEFAULT (0),
    SubmittedIp              NVARCHAR(64)      NULL,
    CreatedAt                DATETIME2         NOT NULL CONSTRAINT DF_GTC_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt                DATETIME2         NOT NULL CONSTRAINT DF_GTC_UpdatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_GlobalTradeRegistrations_Ref UNIQUE (ReferenceId)
  );
END;
GO

IF OBJECT_ID('dbo.GlobalTradeProducts', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.GlobalTradeProducts (
    ProductId                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GlobalTradeProducts PRIMARY KEY,
    RegistrationId           INT               NOT NULL,
    ProductName              NVARCHAR(250)     NOT NULL,
    ProductCategory          NVARCHAR(150)     NULL,
    ProductSubcategory       NVARCHAR(150)     NULL,
    ProductDescription       NVARCHAR(MAX)     NULL,
    BrandName                NVARCHAR(150)     NULL,
    ModelGrade               NVARCHAR(150)     NULL,
    HsCode                   NVARCHAR(20)      NULL, -- 6-digit international HS code
    NationalTariffCode       NVARCHAR(30)      NULL, -- 8-digit ITC-HS / national tariff
    CountryOfOrigin          NVARCHAR(120)     NULL,
    ManufacturingType        NVARCHAR(80)      NULL,
    SpecsJson                NVARCHAR(MAX)     NULL, -- Category-specific + custom specifications
    CapacityJson             NVARCHAR(MAX)     NULL, -- Monthly capacity, available qty, MOQ, packing, lead times
    VolumeFrequencyJson      NVARCHAR(MAX)     NULL, -- Product-specific Section D volume & frequency
    AttachmentsJson          NVARCHAR(MAX)     NULL, -- Uploaded images, datasheets, catalogues, MSDS
    CreatedAt                DATETIME2         NOT NULL CONSTRAINT DF_GTC_Prod_CreatedAt DEFAULT (SYSUTCDATETIME())
  );
  CREATE INDEX IX_GlobalTradeProducts_RegId ON dbo.GlobalTradeProducts (RegistrationId);
END;
GO

IF OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.GlobalTradeCountryPreferences (
    PreferenceId             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GlobalTradeCountryPreferences PRIMARY KEY,
    RegistrationId           INT               NOT NULL,
    PreferredCountry         NVARCHAR(120)     NOT NULL,
    TradeAgreementGroup      NVARCHAR(120)     NULL,
    BusinessDirection        NVARCHAR(80)      NULL,
    PriorityLevel            NVARCHAR(40)      NULL,
    TargetProduct            NVARCHAR(250)     NULL,
    ExpectedAnnualVolume     NVARCHAR(100)     NULL,
    ExpectedAnnualValueUsd   NVARCHAR(100)     NULL,
    PreferredBusinessType    NVARCHAR(150)     NULL,
    ExpectedCommencement     NVARCHAR(80)      NULL,
    FtaQualificationStatus   NVARCHAR(80)      NULL,
    CreatedAt                DATETIME2         NOT NULL CONSTRAINT DF_GTC_Pref_CreatedAt DEFAULT (SYSUTCDATETIME())
  );
  CREATE INDEX IX_GlobalTradeCountryPreferences_RegId ON dbo.GlobalTradeCountryPreferences (RegistrationId);
END;
GO
