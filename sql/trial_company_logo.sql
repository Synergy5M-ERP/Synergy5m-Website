-- Synergy5M White-Label ERP Trial Branding Schema Update
-- Run manually in SSMS or Azure Data Studio to store uploaded company logos
-- from Request SYN ERP 10 Trial and propagate them to active ERP user accounts.

IF OBJECT_ID('dbo.TrialRequests', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.TrialRequests', 'CompanyLogo') IS NULL
BEGIN
  ALTER TABLE dbo.TrialRequests
  ADD CompanyLogo NVARCHAR(MAX) NULL;
END;
GO

IF OBJECT_ID('dbo.HRM_UserTbl', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.HRM_UserTbl', 'CompanyLogo') IS NULL
BEGIN
  ALTER TABLE dbo.HRM_UserTbl
  ADD CompanyLogo NVARCHAR(MAX) NULL;
END;
GO
