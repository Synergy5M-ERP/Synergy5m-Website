-- Synergy5M Multi-Admin Login & Per-User 2FA OTP Table (Azure SQL / SQL Server)
-- Create this table manually in SSMS / Azure Data Studio.
-- Always store bcrypt hashes ($2a$/$2b$) in PasswordHash — never plaintext passwords.

IF OBJECT_ID('dbo.AdminUsers', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.AdminUsers (
    AdminId           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AdminUsers PRIMARY KEY,
    Username          NVARCHAR(150)     NOT NULL, -- Accepts either a username (e.g. 'admin1') or an email address
    Email             NVARCHAR(200)     NOT NULL, -- Destination inbox for this admin's 6-digit 2FA OTP emails
    FullName          NVARCHAR(150)     NULL,
    PasswordHash      NVARCHAR(255)     NOT NULL, -- Bcrypt hash generated via bcryptjs (cost 12)
    Role              NVARCHAR(50)      NOT NULL CONSTRAINT DF_AdminUsers_Role DEFAULT ('admin'),
    IsActive          BIT               NOT NULL CONSTRAINT DF_AdminUsers_IsActive DEFAULT (1),
    TwoFactorEnabled  BIT               NOT NULL CONSTRAINT DF_AdminUsers_TwoFactorEnabled DEFAULT (1),
    FailedLoginCount  INT               NOT NULL CONSTRAINT DF_AdminUsers_FailedLoginCount DEFAULT (0),
    LockedUntil       DATETIME2         NULL,
    LastLoginAt       DATETIME2         NULL,
    LastLoginIp       NVARCHAR(64)      NULL,
    CreatedAt         DATETIME2         NOT NULL CONSTRAINT DF_AdminUsers_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt         DATETIME2         NOT NULL CONSTRAINT DF_AdminUsers_UpdatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_AdminUsers_Username UNIQUE (Username),
    CONSTRAINT UQ_AdminUsers_Email    UNIQUE (Email)
  );
END;
GO
