-- Synergy5M Global Trade Connect: HSN & FTA Preferential Tariff Master
-- Run this script manually in SSMS or Azure Data Studio.
-- Backend code in server.js intentionally checks OBJECT_ID / COL_LENGTH and does NOT auto-create tables.

IF OBJECT_ID('dbo.GlobalTradeFtaTariffs', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.GlobalTradeFtaTariffs (
    TariffId            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GlobalTradeFtaTariffs PRIMARY KEY,
    HsCode              NVARCHAR(20)      NOT NULL, -- 6-digit international HS or 8/10-digit national CN/TARIC/HTS code
    NationalTariffCode  NVARCHAR(30)      NULL,     -- Importing country national tariff code (e.g. UAE 8/12-digit GCC tariff code)
    HsDescription       NVARCHAR(400)     NULL,
    FtaAgreement        NVARCHAR(150)     NOT NULL, -- e.g. India-UAE CEPA, EU GSP - General arrangements
    AgreementStatus     NVARCHAR(120)     NULL,
    ExportCountry       NVARCHAR(120)     NOT NULL CONSTRAINT DF_GTC_FTA_Exp DEFAULT ('India'),
    CountryOfOrigin     NVARCHAR(120)     NULL,
    ImportCountry       NVARCHAR(120)     NOT NULL,
    NormalDutyPct       DECIMAL(8,2)      NULL, -- Standard / MFN import customs duty (%; NULL if Specific-only or Pending)
    PreferentialFtaPct  DECIMAL(8,2)      NULL, -- Preferential FTA duty (%; NULL if Specific-only or Pending)
    DutyCalculationType NVARCHAR(40)      NULL CONSTRAINT DF_GTC_FTA_CalcType DEFAULT ('Ad Valorem (%)'),
    SpecificDutyText    NVARCHAR(200)     NULL,
    AdditionalDutiesPct DECIMAL(8,2)      NULL,
    ImportVatPct        DECIMAL(8,2)      NULL,
    TariffCategory      NVARCHAR(80)      NULL,     -- Staging Category (Category A Immediate, Category C 5-Year, D, E, EXC)
    EffectiveFrom       DATE              NULL,
    EffectiveTo         DATE              NULL,
    OriginRule          NVARCHAR(300)     NULL,     -- e.g. CTH + 40% RVC, Certificate of Origin required
    CooRequirements     NVARCHAR(300)     NULL,
    SourceReference     NVARCHAR(300)     NULL,     -- Official Customs / DGFT / MOEC notification or schedule reference
    SourceAgency        NVARCHAR(150)     NULL,     -- Issuing authority (e.g. UAE Ministry of Economy, CBIC, EU TARIC)
    SourceName          NVARCHAR(120)     NULL,
    SourceURL           NVARCHAR(500)     NULL,
    TariffVersion       NVARCHAR(80)      NULL,
    NotificationRef     NVARCHAR(200)     NULL,
    RetrievedDate       DATETIME2         NULL,
    VerificationStatus  NVARCHAR(60)      NULL CONSTRAINT DF_GTC_FTA_Verif DEFAULT ('Pending Verification'),
    ApprovedBy          NVARCHAR(150)     NULL,
    ApprovedAt          DATETIME2         NULL,
    Currency            NVARCHAR(10)      NULL CONSTRAINT DF_GTC_FTA_Curr DEFAULT ('USD'),
    IsActive            BIT               NOT NULL CONSTRAINT DF_GTC_FTA_Active DEFAULT (1),
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_GTC_FTA_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NOT NULL CONSTRAINT DF_GTC_FTA_UpdatedAt DEFAULT (SYSUTCDATETIME())
  );

  CREATE INDEX IX_GlobalTradeFtaTariffs_HsCountry
    ON dbo.GlobalTradeFtaTariffs (HsCode, ImportCountry, IsActive);
END
ELSE
BEGIN
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'DutyCalculationType') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD DutyCalculationType NVARCHAR(40) NULL CONSTRAINT DF_GTC_FTA_CalcType DEFAULT ('Ad Valorem (%)');
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'AdditionalDutiesPct') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD AdditionalDutiesPct DECIMAL(8,2) NULL CONSTRAINT DF_GTC_FTA_Addl DEFAULT (0);
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'ImportVatPct') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD ImportVatPct DECIMAL(8,2) NULL CONSTRAINT DF_GTC_FTA_Vat DEFAULT (0);
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'TariffCategory') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD TariffCategory NVARCHAR(80) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'EffectiveFrom') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD EffectiveFrom DATE NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'EffectiveTo') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD EffectiveTo DATE NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'SourceName') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD SourceName NVARCHAR(120) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'SourceURL') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD SourceURL NVARCHAR(500) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'RetrievedDate') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD RetrievedDate DATETIME2 NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'VerificationStatus') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD VerificationStatus NVARCHAR(60) NULL CONSTRAINT DF_GTC_FTA_Verif DEFAULT ('Pending Verification');
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'CountryOfOrigin') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD CountryOfOrigin NVARCHAR(120) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'AgreementStatus') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD AgreementStatus NVARCHAR(120) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'SpecificDutyText') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD SpecificDutyText NVARCHAR(200) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'TariffVersion') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD TariffVersion NVARCHAR(80) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'NotificationRef') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD NotificationRef NVARCHAR(200) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'CooRequirements') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD CooRequirements NVARCHAR(300) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'ApprovedBy') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD ApprovedBy NVARCHAR(150) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'ApprovedAt') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD ApprovedAt DATETIME2 NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'NationalTariffCode') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD NationalTariffCode NVARCHAR(30) NULL;
  IF COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'SourceAgency') IS NULL
    ALTER TABLE dbo.GlobalTradeFtaTariffs ADD SourceAgency NVARCHAR(150) NULL;
END;
GO
