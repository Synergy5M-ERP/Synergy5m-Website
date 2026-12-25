const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const axios = require("axios");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const { sql, poolPromise } = require("./db");
const {
  generateAdminToken,
  verifyAdminToken,
  isValidAdminRequest,
  createAdminOtpChallenge,
  verifyAdminOtpChallenge,
  reissueAdminOtpChallenge,
  createPasswordResetChallenge,
  verifyPasswordResetChallenge,
  reissuePasswordResetChallenge,
  maskEmailAddress,
  verifyRfqLinkParams,
  buildSignedSupplyOfferUrl,
  verifyOfferViewRef,
  buildSignedOfferViewUrl,
  signBuyerOfferRef,
  verifyBuyerOfferRef,
  buildSignedBuyerOfferUrl,
} = require("./auth");
const {
  validateHsCodeFormatAndChapter,
  searchWcoHsNomenclature,
  calculateFtaAmounts,
  assessRulesOfOrigin,
  calculateDetailedLandedCost,
  normalizeHsDigits,
} = require("./services/hsnFtaValidator");
const {
  getConnectorStatus,
  autoFetchOfficialTariff,
  resolveBilateralFtaAgreement,
  canonicalizeTradeCountry,
  calculateStagedPreferentialRate,
} = require("./services/tariffApiClient");

const app = express();
app.disable("x-powered-by");

app.set("trust proxy", 1);

// Security Headers via Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false, // Prevents blocking inline scripts/styles needed by React and Quill
  })
);

// CORS Whitelisting
const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:8080",
  "http://127.0.0.1:3000",
  "https://synergy5m-business-4-profit-platform.azurewebsites.net",
  "https://synergy5m.com",
  "https://www.synergy5m.com",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. same-origin or local tools)
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

// Rate Limiting Configurations
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // max 10 failed login attempts per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Please try again after 15 minutes." },
});

const publicFormLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // max 30 submissions per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please slow down and try again shortly." },
});

// Email Transporter configuration with connection pooling & timeouts
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: parseInt(process.env.SMTP_PORT, 10) || 587,
  secure: parseInt(process.env.SMTP_PORT, 10) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  pool: true,
  maxConnections: 5,
  maxMessages: 100,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
  tls: {
    rejectUnauthorized: process.env.NODE_ENV === "development" ? false : true,
  },
});

// Non-blocking parallel background email dispatcher with batching & polite spacing
function dispatchEmailTasksInBackground(tasks) {
  if (!tasks || tasks.length === 0) return;
  (async () => {
    const BATCH_SIZE = 4;
    for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
      const batch = tasks.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(batch.map(async (task) => {
        try {
          await transporter.sendMail(task.mailOptions);
        } catch (err) {
          // Suppress sensitive SMTP/PII details from logs
        }
      }));
      if (i + BATCH_SIZE < tasks.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }
  })().catch(() => { });
}

// Resilient filesystem handling
let uploadDir = path.join(__dirname, "uploads");
let dataDir = path.join(__dirname, "data");

function initDirectories() {
  try {
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  } catch (err) {
    const tempRoot = os.tmpdir();
    uploadDir = path.join(tempRoot, "uploads");
    dataDir = path.join(tempRoot, "data");
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  }
}
initDirectories();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    // Sanitize filename to prevent directory traversal or malformed names
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${uniqueSuffix}-${safeName}`);
  },
});

const allowedMimes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp", ".pdf", ".doc", ".docx", ".xls", ".xlsx"];

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.includes(ext) || !allowedMimes.includes(file.mimetype)) {
      return cb(new Error("Invalid file format. Only PDF, standard images (JPG, PNG), Word, and Excel files are allowed."));
    }
    cb(null, true);
  },
});

// Serve uploads strictly to authenticated admins with download/sandbox headers
app.use(
  "/uploads",
  verifyAdminToken,
  (req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'");
    res.setHeader("Content-Disposition", "attachment");
    next();
  },
  express.static(uploadDir)
);

function safeAppendJson(filename, payload) {
  try {
    const filePath = path.join(dataDir, filename);
    fs.appendFileSync(filePath, JSON.stringify(payload) + "\n", "utf8");
  } catch (err) {
    console.warn(`Local fallback write skipped (${filename}):`, err.message);
  }
}

// Helper: Generate Secure Random Password
const generatePassword = (length = 10) => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
  let pwd = "";
  for (let i = 0; i < length; i++) {
    pwd += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return pwd;
};

// -------------------------------------------------------------
// Email duplicate-check helpers
// -------------------------------------------------------------
const normalizeEmail = (e) => String(e || "").trim().toLowerCase();

// Returns true if the email already has a user login in dbo.HRM_UserTbl.
async function emailExistsInDb(pool, email) {
  const result = await pool
    .request()
    .input("Email", sql.NVarChar(150), email)
    .query(`
      SELECT TOP 1 1 AS Found
      FROM dbo.HRM_UserTbl
      WHERE LOWER(LTRIM(RTRIM(username))) = @Email
    `);
  return result.recordset.length > 0;
}

// -------------------------------------------------------------
// Diagnostics & Health Endpoints
// -------------------------------------------------------------

app.get("/api/health", async (req, res) => {
  try {
    const pool = await poolPromise;
    const dbStatus = pool ? "Connected" : "Disconnected";
    return res.status(200).json({
      status: "Healthy",
      environment: process.env.NODE_ENV || "production",
      database: dbStatus,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Health check error:", err.message);
    return res.status(500).json({ status: "Degraded" });
  }
});

// -------------------------------------------------------------
// Real-time email duplicate check  (used by the registration form)
// GET /api/check-email?email=abc@xyz.com  ->  { exists: true | false }
// -------------------------------------------------------------
app.get("/api/check-email", publicFormLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.query.email);
    if (!email) return res.json({ exists: false });

    const pool = await poolPromise;
    if (!pool) return res.json({ exists: false });

    const exists = await emailExistsInDb(pool, email);
    return res.json({ exists });
  } catch (err) {
    console.error("check-email error:", err.message);
    return res.status(500).json({ exists: false, error: "Check failed" });
  }
});

// -------------------------------------------------------------
// Dropdown Data Endpoints
// -------------------------------------------------------------

app.get("/api/categories", async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json([]);
    }

    const result = await pool.request().query(`
      SELECT DISTINCT LTRIM(RTRIM([Category])) AS Category
      FROM [CollectiveProducts]
      WHERE [Category] IS NOT NULL AND LTRIM(RTRIM([Category])) <> ''
      ORDER BY Category ASC
    `);

    const categories = result.recordset.map((row) => row.Category).filter(Boolean);
    return res.json(categories);
  } catch (err) {
    console.warn("Categories fetch fallback:", err.message);
    return res.json([]);
  }
});

app.get("/api/potential-vendors/count", async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(500).json({ error: "Database connection not available" });
    }

    const result = await pool.request().query(`
      SELECT 
        COUNT(*) AS TotalCount,
        SUM(CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(Source, '')))) = 'DOMESTIC' OR (ISNULL(Source, '') = '' AND (Country IS NULL OR UPPER(LTRIM(RTRIM(Country))) = 'INDIA')) THEN 1 ELSE 0 END) AS DomesticCount,
        SUM(CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(Source, '')))) = 'INTERNATIONAL' OR (ISNULL(Source, '') = '' AND Country IS NOT NULL AND UPPER(LTRIM(RTRIM(Country))) <> 'INDIA') THEN 1 ELSE 0 END) AS InternationalCount
      FROM [dbo].[Potential_Vendor]
    `);

    const row = result.recordset[0] || {};
    const count = row.TotalCount || 0;
    const domesticCount = row.DomesticCount || 0;
    const internationalCount = row.InternationalCount || 0;
    return res.json({ count, totalCount: count, domesticCount, internationalCount });
  } catch (err) {
    console.error("Potential vendors count fetch error:", err.message);
    return res.status(500).json({ error: "Failed to fetch count" });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const { category } = req.query;
    const pool = await poolPromise;
    if (!pool) {
      return res.json([]);
    }

    const request = pool.request();
    let query = `
      SELECT DISTINCT LTRIM(RTRIM([ProductName])) AS Item_Name
      FROM [CollectiveProducts]
      WHERE [ProductName] IS NOT NULL 
        AND LTRIM(RTRIM([ProductName])) <> ''
    `;

    if (category && category !== "Other / Add New" && category !== "All") {
      request.input("category", sql.NVarChar, category.trim());
      query += ` AND UPPER(LTRIM(RTRIM(ISNULL([Category], '')))) = UPPER(@category)`;
    }

    query += ` ORDER BY Item_Name ASC`;

    const result = await request.query(query);
    return res.json(result.recordset.map((row) => row.Item_Name));
  } catch (err) {
    console.warn("Products fetch error:", err.message);
    return res.json([]);
  }
});

app.get("/api/units", async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json(["Kg", "Meters", "MT", "Nos", "Pieces", "Bags", "Liters"]);
    }

    const result = await pool.request().query(`
      SELECT DISTINCT [Unit_Of_Measurement] 
      FROM [dbo].[UOMTbl] 
      WHERE [Unit_Of_Measurement] IS NOT NULL 
      ORDER BY [Unit_Of_Measurement] ASC
    `);

    return res.json(result.recordset.map((row) => row.Unit_Of_Measurement));
  } catch (err) {
    console.warn("Units fetch fallback:", err.message);
    return res.json(["Kg", "Meters", "MT", "Nos", "Pieces", "Bags"]);
  }
});

app.get("/api/currencies", async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json(["INR", "USD", "EUR", "AED", "GBP"]);
    }

    const result = await pool.request().query(`
      SELECT DISTINCT [Currency_Code] 
      FROM [dbo].[Currencytbl] 
      WHERE [Currency_Code] IS NOT NULL 
      ORDER BY [Currency_Code] ASC
    `);

    return res.json(result.recordset.map((row) => row.Currency_Code));
  } catch (err) {
    console.warn("Currencies fetch fallback:", err.message);
    return res.json(["INR", "USD", "EUR", "AED"]);
  }
});

app.get("/api/industries", async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json([
        "Automotive",
        "Chemicals",
        "Engineering",
        "Manufacturing",
        "Packaging",
        "Pharmaceuticals",
        "Plastics & Polymers",
        "Textiles",
      ]);
    }

    const result = await pool.request().query(`
      SELECT DISTINCT [IndustryName] 
      FROM [dbo].[Industry] 
      WHERE [IndustryName] IS NOT NULL 
      ORDER BY [IndustryName] ASC
    `);

    return res.json(result.recordset.map((row) => row.IndustryName));
  } catch (err) {
    console.warn("Industries fetch fallback:", err.message);
    return res.json(["Manufacturing", "Automotive", "Chemicals", "Engineering", "Packaging"]);
  }
});

// -------------------------------------------------------------
// Form Handlers & DPDP Act 2023 Consent Audit Helper
// -------------------------------------------------------------

async function recordDpdpConsentAudit({ formType, email, companyName, consentGiven, consentTimestamp, req }) {
  if (!consentGiven) return;
  const cleanEmail = String(email || "").trim().toLowerCase().slice(0, 150);
  const cleanCompany = String(companyName || "").trim().slice(0, 200);
  const cleanType = String(formType || "public_form").trim().slice(0, 80);
  const consentedAt = consentTimestamp ? new Date(consentTimestamp) : new Date();
  const safeConsentedAt = Number.isNaN(consentedAt.getTime()) ? new Date() : consentedAt;
  const ipHash = req?.ip ? crypto.createHash("sha256").update(String(req.ip)).digest("hex").slice(0, 32) : "";

  try {
    const pool = await poolPromise;
    if (pool) {
      await pool.request()
        .input("FormType", sql.NVarChar(80), cleanType)
        .input("Email", sql.NVarChar(150), cleanEmail)
        .input("CompanyName", sql.NVarChar(200), cleanCompany)
        .input("ConsentGiven", sql.Bit, 1)
        .input("ConsentedAt", sql.DateTime2, safeConsentedAt)
        .input("PolicyVersion", sql.NVarChar(40), "DPDP-2023-v1")
        .input("IpHash", sql.NVarChar(64), ipHash)
        .query(`
          IF OBJECT_ID('dbo.DpdpConsentLogs', 'U') IS NULL
          BEGIN
            CREATE TABLE dbo.DpdpConsentLogs (
              Id INT IDENTITY(1,1) PRIMARY KEY,
              FormType NVARCHAR(80) NOT NULL,
              Email NVARCHAR(150) NULL,
              CompanyName NVARCHAR(200) NULL,
              ConsentGiven BIT NOT NULL DEFAULT 1,
              ConsentedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
              PolicyVersion NVARCHAR(40) NOT NULL DEFAULT 'DPDP-2023-v1',
              IpHash NVARCHAR(64) NULL,
              CreatedAt DATETIME2 NOT NULL DEFAULT GETDATE()
            );
          END;
          INSERT INTO dbo.DpdpConsentLogs (FormType, Email, CompanyName, ConsentGiven, ConsentedAt, PolicyVersion, IpHash)
          VALUES (@FormType, @Email, @CompanyName, @ConsentGiven, @ConsentedAt, @PolicyVersion, @IpHash);
        `);
      return;
    }
  } catch (err) {
    console.warn("DPDP consent audit fallback:", err.message);
  }

  safeAppendJson("dpdp_consent_logs.jsonl", {
    formType: cleanType,
    email: cleanEmail,
    companyName: cleanCompany,
    consentGiven: true,
    consentedAt: safeConsentedAt.toISOString(),
    policyVersion: "DPDP-2023-v1",
    ipHash,
  });
}

app.post("/api/inquiries", publicFormLimiter, async (req, res) => {
  try {
    const {
      fullName,
      businessEmail,
      companyName,
      officialMobile,
      interestedIn,
      requirement,
    } = req.body;

    const pool = await poolPromise;

    if (pool) {
      await pool
        .request()
        .input("FullName", sql.NVarChar(150), String(fullName || "").trim())
        .input("BusinessEmail", sql.NVarChar(150), String(businessEmail || "").trim())
        .input("CompanyName", sql.NVarChar(200), String(companyName || "").trim())
        .input("OfficialMobile", sql.NVarChar(50), String(officialMobile || "").trim())
        .input("InterestedIn", sql.NVarChar(100), String(interestedIn || "General Inquiry").trim())
        .input("Requirement", sql.NVarChar(sql.MAX), requirement ? String(requirement).trim() : null)
        .query(`
          INSERT INTO dbo.Inquiries (FullName, BusinessEmail, CompanyName, OfficialMobile, InterestedIn, Requirement)
          VALUES (@FullName, @BusinessEmail, @CompanyName, @OfficialMobile, @InterestedIn, @Requirement)
        `);
    } else {
      safeAppendJson("inquiries.jsonl", { ...req.body, submittedAt: new Date().toISOString() });
    }

    await recordDpdpConsentAudit({
      formType: interestedIn || "General Inquiry",
      email: businessEmail,
      companyName,
      consentGiven: Boolean(req.body.dpdpConsent),
      consentTimestamp: req.body.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      message: "Your inquiry has been submitted successfully.",
    });
  } catch (error) {
    console.error("Error saving inquiry:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

const uploadFields = upload.fields([
  { name: "attachment", maxCount: 1 },
  { name: "documents", maxCount: 10 },
]);

app.post("/api/business-connect", publicFormLimiter, uploadFields, async (req, res) => {
  try {
    const d = req.body;

    // Normalize category to "Seller", "Both", or default to "Buyer"
    const rawCategory = (d.category || "").trim().toLowerCase();
    let category = "Buyer";
    let prefix = "B";

    if (rawCategory === "seller") {
      category = "Seller";
      prefix = "S";
    } else if (rawCategory === "both") {
      category = "Both";
      prefix = "BS"; // Code will generate as BS00001, BS00002...
    }

    let attachmentPaths = [];
    if (req.files) {
      if (req.files.attachment) {
        attachmentPaths.push(...req.files.attachment.map((f) => `/uploads/${f.filename}`));
      }
      if (req.files.documents) {
        attachmentPaths.push(...req.files.documents.map((f) => `/uploads/${f.filename}`));
      }
    }
    const finalAttachment = attachmentPaths.length > 0 ? attachmentPaths.join(";") : null;
    const priceOrRange = d.expectedPriceRange || d.targetPrice || d.indicativePrice || null;
    const paymentTerms = d.paymentTermsExpected || d.paymentTerms || null;

    const pool = await poolPromise;

    if (pool) {
      // ---------------- Duplicate email guard (do NOT save if exists) ----------------
      const companyEmailNorm = normalizeEmail(d.companyEmail);
      const repEmailNorm = normalizeEmail(d.representativeEmail);

      if (companyEmailNorm && (await emailExistsInDb(pool, companyEmailNorm))) {
        return res.status(409).json({
          success: false,
          message: "Company Email already exists. Please use a different email.",
        });
      }
      if (repEmailNorm && (await emailExistsInDb(pool, repEmailNorm))) {
        return res.status(409).json({
          success: false,
          message: "Representative Email already exists. Please use a different email.",
        });
      }
      // -------------------------------------------------------------------------------

      const prefixLen = prefix.length;
      const query = `
        DECLARE @NextId INT;
        DECLARE @NextNum INT;
        DECLARE @PrefixPattern NVARCHAR(20) = @Prefix + '%';

        -- Generate Next Integer ID
        SELECT @NextId = ISNULL(MAX(Id), 0) + 1
        FROM dbo.BusinessEnquiries WITH (TABLOCKX, HOLDLOCK);

        -- Generate Next Prefix Number dynamically using prefix length
        SELECT @NextNum = ISNULL(MAX(CAST(SUBSTRING(Code, @PrefixLen + 1, LEN(Code)) AS INT)), 0) + 1
        FROM dbo.BusinessEnquiries WITH (TABLOCKX, HOLDLOCK)
        WHERE Code LIKE @PrefixPattern
          AND ISNUMERIC(SUBSTRING(Code, @PrefixLen + 1, LEN(Code))) = 1;

        DECLARE @GeneratedCode NVARCHAR(50) = @Prefix + RIGHT('00000' + CAST(@NextNum AS NVARCHAR(10)), 5);

        INSERT INTO dbo.BusinessEnquiries (
          Id, Code, Category,
          CompanyName, GSTIN, CIN, Address, Website, CompanyEmail, Mobile, Industry, CompanyType, YearsInBusiness,
          RepresentativeName, Role, RepresentativeEmail, RepresentativeMobile,
          ProductName, ProductCategory, GradeModel, Application, TechnicalSpecification, HSNCode,
          RequiredQuantity, Unit, RequirementFrequency, DeliveryLocation, RequiredDeliveryDate,
          ManufacturerSupplier, ProductionCapacity, MOQ, LeadTime,
          PriceOrRange, Currency, PaymentTerms,
          CommissionType, ProposedCommission, CommissionApplicableOn,
          AttachmentPath, CreatedAt
        ) 
        OUTPUT INSERTED.Id, INSERTED.Code
        VALUES (
          @NextId, @GeneratedCode, @Category,
          @CompanyName, @GSTIN, @CIN, @Address, @Website, @CompanyEmail, @Mobile, @Industry, @CompanyType, @YearsInBusiness,
          @RepresentativeName, @Role, @RepresentativeEmail, @RepresentativeMobile,
          @ProductName, @ProductCategory, @GradeModel, @Application, @TechnicalSpecification, @HSNCode,
          @RequiredQuantity, @Unit, @RequirementFrequency, @DeliveryLocation, @RequiredDeliveryDate,
          @ManufacturerSupplier, @ProductionCapacity, @MOQ, @LeadTime,
          @PriceOrRange, @Currency, @PaymentTerms,
          @CommissionType, @ProposedCommission, @CommissionApplicableOn,
          @AttachmentPath, GETDATE()
        );
      `;

      const result = await pool
        .request()
        .input("Prefix", sql.NVarChar(10), prefix)
        .input("PrefixLen", sql.Int, prefixLen)
        .input("Category", sql.NVarChar(20), category)
        .input("CompanyName", sql.NVarChar(250), (d.companyName || "").trim())
        .input("GSTIN", sql.NVarChar(15), (d.gstin || "").trim())
        .input("CIN", sql.NVarChar(50), (d.cin || "").trim())
        .input("Address", sql.NVarChar(sql.MAX), (d.address || "").trim())
        .input("Website", sql.NVarChar(255), d.website ? d.website.trim() : null)
        .input("CompanyEmail", sql.NVarChar(150), (d.companyEmail || "").trim())
        .input("Mobile", sql.NVarChar(20), (d.mobile || "").trim())
        .input("Industry", sql.NVarChar(150), (d.industry || "").trim())
        .input("CompanyType", sql.NVarChar(100), (d.companyType || "").trim())
        .input("YearsInBusiness", sql.NVarChar(50), d.years || d.sellerYearsInBusiness || null)
        .input("RepresentativeName", sql.NVarChar(150), (d.representativeName || "").trim())
        .input("Role", sql.NVarChar(100), (d.role || "").trim())
        .input("RepresentativeEmail", sql.NVarChar(150), (d.representativeEmail || "").trim())
        .input("RepresentativeMobile", sql.NVarChar(20), (d.representativeMobile || "").trim())
        .input("ProductName", sql.NVarChar(250), (d.productName || "").trim())
        .input("ProductCategory", sql.NVarChar(150), (d.productCategory || "").trim())
        .input("GradeModel", sql.NVarChar(150), d.gradeModel || null)
        .input("Application", sql.NVarChar(sql.MAX), d.application || null)
        .input("TechnicalSpecification", sql.NVarChar(sql.MAX), d.technicalSpecification || null)
        .input("HSNCode", sql.NVarChar(50), d.hsnCode || null)
        .input("RequiredQuantity", sql.NVarChar(100), d.requiredQuantity || null)
        .input("Unit", sql.NVarChar(50), d.unit || null)
        .input("RequirementFrequency", sql.NVarChar(100), d.requirementFrequency || null)
        .input("DeliveryLocation", sql.NVarChar(255), d.deliveryLocation || null)
        .input("RequiredDeliveryDate", sql.DateTime, d.requiredDeliveryDate ? new Date(d.requiredDeliveryDate) : null)
        .input("ManufacturerSupplier", sql.NVarChar(250), d.manufacturerSupplier || null)
        .input("ProductionCapacity", sql.NVarChar(100), d.productionCapacity || d.capacity || d.monthlyCapacity || null)
        .input("MOQ", sql.NVarChar(100), d.moq || null)
        .input("LeadTime", sql.NVarChar(100), d.leadTime || null)
        .input("PriceOrRange", sql.NVarChar(100), priceOrRange)
        .input("Currency", sql.NVarChar(20), d.currency || null)
        .input("PaymentTerms", sql.NVarChar(200), paymentTerms)
        .input("CommissionType", sql.NVarChar(100), d.commissionType || null)
        .input("ProposedCommission", sql.NVarChar(100), d.proposedCommission || null)
        .input("CommissionApplicableOn", sql.NVarChar(150), d.commissionApplicableOn || null)
        .input("AttachmentPath", sql.NVarChar(sql.MAX), finalAttachment)
        .query(query);

      const record = result.recordset[0];
      await recordDpdpConsentAudit({
        formType: `business_connect_${category}`,
        email: d.companyEmail || d.representativeEmail,
        companyName: d.companyName,
        consentGiven: d.dpdpConsent === true || d.dpdpConsent === "true" || d.dpdpConsent === "on",
        consentTimestamp: d.dpdpConsentAt,
        req,
      });
      return res.status(201).json({
        success: true,
        id: record.Id,
        code: record.Code,
        message: `Submitted successfully under Reference Code: ${record.Code}`,
      });
    }

    const generatedCode = `${prefix}-${Date.now().toString().slice(-5)}`;
    safeAppendJson("business_enquiries.jsonl", { ...d, category, code: generatedCode, submittedAt: new Date().toISOString() });
    await recordDpdpConsentAudit({
      formType: `business_connect_${category}`,
      email: d.companyEmail || d.representativeEmail,
      companyName: d.companyName,
      consentGiven: d.dpdpConsent === true || d.dpdpConsent === "true" || d.dpdpConsent === "on",
      consentTimestamp: d.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      id: Date.now(),
      code: generatedCode,
      message: `Submitted successfully (Ref: ${generatedCode})`,
    });
  } catch (error) {
    // 2601 / 2627 = unique index / unique constraint violation in SQL Server
    if (error && (error.number === 2601 || error.number === 2627)) {
      return res.status(409).json({
        success: false,
        message: "This email already exists. Please use a different email.",
      });
    }
    console.error("Error saving BusinessEnquiry:", error);
    return res.status(500).json({ success: false, message: "Failed to save enquiry. Please try again." });
  }
});

app.post("/api/demo-request", publicFormLimiter, async (req, res) => {
  try {
    const {
      fullName,
      businessEmail,
      companyName,
      officialMobile,
      preferredDate,
      timeSlot,
      meetingPlatform,
      requirement,
    } = req.body;

    if (
      !fullName ||
      !businessEmail ||
      !companyName ||
      !officialMobile ||
      !preferredDate ||
      !timeSlot ||
      !meetingPlatform
    ) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all mandatory scheduling fields.",
      });
    }

    const pool = await poolPromise;
    let insertedId = null;
    let dbSaved = false;

    if (pool) {
      try {
        const query = `
          DECLARE @NextId INT;
          SELECT @NextId = ISNULL(MAX(Id), 0) + 1 
          FROM dbo.DemoRequests WITH (TABLOCKX, HOLDLOCK);

          INSERT INTO dbo.DemoRequests (
            Id, FullName, BusinessEmail, CompanyName, OfficialMobile,
            PreferredDate, TimeSlot, MeetingPlatform, Requirement,
            DemoStatus, CreatedAt
          )
          OUTPUT INSERTED.Id
          VALUES (
            @NextId, @FullName, @BusinessEmail, @CompanyName, @OfficialMobile,
            @PreferredDate, @TimeSlot, @MeetingPlatform, @Requirement,
            'Pending', GETUTCDATE()
          );
        `;

        const result = await pool
          .request()
          .input("FullName", sql.NVarChar(150), String(fullName).trim())
          .input("BusinessEmail", sql.NVarChar(255), String(businessEmail).trim().toLowerCase())
          .input("CompanyName", sql.NVarChar(200), String(companyName).trim())
          .input("OfficialMobile", sql.NVarChar(20), String(officialMobile).trim())
          .input("PreferredDate", sql.Date, new Date(preferredDate))
          .input("TimeSlot", sql.NVarChar(50), String(timeSlot).trim())
          .input("MeetingPlatform", sql.NVarChar(50), String(meetingPlatform).trim())
          .input("Requirement", sql.NVarChar(sql.MAX), requirement ? String(requirement).trim() : null)
          .query(query);

        insertedId = result.recordset[0]?.Id;
        dbSaved = true;
      } catch (dbErr) {
        console.warn("DB insert failed for DemoRequest, saving to local fallback:", dbErr.message);
      }
    }

    if (!dbSaved) {
      safeAppendJson("demo_requests.jsonl", { ...req.body, submittedAt: new Date().toISOString() });
    }

    const mailHtml = `
      <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
        <h2 style="color: #0b5ed7;">New SYN ERP 10 Demo Request</h2>
        <table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse; width: 100%; max-width: 600px; border-color: #ddd;">
          <tr><td><strong>Client Name</strong></td><td>${fullName}</td></tr>
          <tr><td><strong>Company Name</strong></td><td>${companyName}</td></tr>
          <tr><td><strong>Business Email</strong></td><td>${businessEmail}</td></tr>
          <tr><td><strong>Official Mobile</strong></td><td>${officialMobile}</td></tr>
          <tr><td><strong>Preferred Date</strong></td><td>${new Date(preferredDate).toLocaleDateString()}</td></tr>
          <tr><td><strong>Time Slot</strong></td><td><strong>${timeSlot}</strong></td></tr>
          <tr><td><strong>Meeting Platform</strong></td><td><strong>${meetingPlatform}</strong></td></tr>
          <tr><td><strong>Requirements / Notes</strong></td><td>${requirement || "None specified"}</td></tr>
        </table>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"Synergy5M ERP System" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: ["sales@synergy5m.com", "accounts@synergy5m.com"],
        subject: `SYN ERP 10 Demo Request: ${companyName}`,
        html: mailHtml,
      });
    } catch (mailErr) {
      console.warn("Mail sending bypassed:", mailErr.message);
    }

    await recordDpdpConsentAudit({
      formType: "demo_request",
      email: businessEmail,
      companyName,
      consentGiven: Boolean(req.body.dpdpConsent),
      consentTimestamp: req.body.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      id: insertedId,
      message: "Your demo request has been submitted successfully!",
    });
  } catch (error) {
    console.error("Error processing DemoRequest:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

const ALLOWED_LOGO_MIMES = ["image/png", "image/jpeg", "image/webp"];

const trialLogoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 }, // 1 MB max for white-label company logos
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const okExt = [".png", ".jpg", ".jpeg", ".webp"].includes(ext);
    const okMime = ALLOWED_LOGO_MIMES.includes(file.mimetype);
    if (!okExt || !okMime) {
      return cb(new Error("Company logo must be a PNG, JPG, or WEBP image (max 1 MB)."));
    }
    cb(null, true);
  },
});

function hasValidImageMagicBytes(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mimetype === "image/png") {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimetype === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimetype === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

function parseTrialLogoMultipart(req, res, next) {
  const ct = String(req.headers["content-type"] || "").toLowerCase();
  if (!ct.includes("multipart/form-data")) {
    return next();
  }
  return trialLogoUpload.single("companyLogo")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Invalid company logo file.",
      });
    }
    return next();
  });
}

app.post("/api/trial-request", publicFormLimiter, parseTrialLogoMultipart, async (req, res) => {
  try {
    const {
      companyName,
      contactPerson,
      mobileNo,
      email,
      address,
      gstNo,
      numberOfUsers,
      subscriptionPlan,
      trialStartDate,
      trialEndDate,
      trialStatus,
      remarks,
    } = req.body || {};

    if (!companyName || !contactPerson || !mobileNo || !email || !subscriptionPlan || !trialStartDate) {
      return res.status(400).json({
        success: false,
        message: "Please fill all mandatory fields marked with *",
      });
    }

    let companyLogoDataUrl = null;
    if (req.file && req.file.buffer) {
      if (!hasValidImageMagicBytes(req.file.buffer, req.file.mimetype)) {
        return res.status(400).json({
          success: false,
          message: "Uploaded logo file is invalid or corrupted. Please use a valid PNG, JPG, or WEBP image.",
        });
      }
      companyLogoDataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
    } else if (typeof req.body?.companyLogo === "string" && req.body.companyLogo.trim()) {
      const candidate = req.body.companyLogo.trim();
      if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(candidate) && candidate.length <= 1500000) {
        companyLogoDataUrl = candidate;
      } else {
        return res.status(400).json({
          success: false,
          message: "Company logo format is not supported.",
        });
      }
    }

    const calculatedStatus = trialStatus || "Pending";
    let dbSaved = false;

    const pool = await poolPromise;

    // ---------------- Duplicate email guard (do NOT save if exists) ----------------
    // Kept outside the try/catch below so a duplicate is never silently
    // written to the local fallback file.
    if (pool) {
      const trialEmailNorm = normalizeEmail(email);
      if (trialEmailNorm && (await emailExistsInDb(pool, trialEmailNorm))) {
        return res.status(409).json({
          success: false,
          message: "This email already exists. Please use a different email.",
        });
      }
    }
    // -------------------------------------------------------------------------------

    if (pool) {
      try {
        const logoColRes = await pool
          .request()
          .query("SELECT COL_LENGTH('dbo.TrialRequests', 'CompanyLogo') AS LogoColLen");
        const hasLogoCol = Boolean(logoColRes.recordset?.[0]?.LogoColLen);

        const query = hasLogoCol
          ? `
            DECLARE @NextId INT;
            SELECT @NextId = ISNULL(MAX(Id), 0) + 1 
            FROM dbo.TrialRequests WITH (TABLOCKX, HOLDLOCK);

            INSERT INTO dbo.TrialRequests (
              Id, CompanyName, ContactPerson, MobileNo, Email,
              Address, GstNo, NumberOfUsers, SubscriptionPlan,
              TrialStartDate, TrialEndDate, TrialStatus, Remarks,
              CompanyLogo, CreatedAt
            )
            VALUES (
              @NextId, @CompanyName, @ContactPerson, @MobileNo, @Email,
              @Address, @GstNo, @NumberOfUsers, @SubscriptionPlan,
              @TrialStartDate, @TrialEndDate, @TrialStatus, @Remarks,
              @CompanyLogo, GETDATE()
            );
          `
          : `
            DECLARE @NextId INT;
            SELECT @NextId = ISNULL(MAX(Id), 0) + 1 
            FROM dbo.TrialRequests WITH (TABLOCKX, HOLDLOCK);

            INSERT INTO dbo.TrialRequests (
              Id, CompanyName, ContactPerson, MobileNo, Email,
              Address, GstNo, NumberOfUsers, SubscriptionPlan,
              TrialStartDate, TrialEndDate, TrialStatus, Remarks,
              CreatedAt
            )
            VALUES (
              @NextId, @CompanyName, @ContactPerson, @MobileNo, @Email,
              @Address, @GstNo, @NumberOfUsers, @SubscriptionPlan,
              @TrialStartDate, @TrialEndDate, @TrialStatus, @Remarks,
              GETDATE()
            );
          `;

        const dbReq = pool
          .request()
          .input("CompanyName", sql.NVarChar(250), companyName.trim())
          .input("ContactPerson", sql.NVarChar(150), contactPerson.trim())
          .input("MobileNo", sql.NVarChar(20), mobileNo.trim())
          .input("Email", sql.NVarChar(150), email.trim().toLowerCase())
          .input("Address", sql.NVarChar(sql.MAX), address ? address.trim() : null)
          .input("GstNo", sql.NVarChar(20), gstNo ? gstNo.trim() : null)
          .input("NumberOfUsers", sql.Int, numberOfUsers ? parseInt(numberOfUsers, 10) : null)
          .input("SubscriptionPlan", sql.NVarChar(50), subscriptionPlan)
          .input("TrialStartDate", sql.Date, new Date(trialStartDate))
          .input("TrialEndDate", sql.Date, trialEndDate ? new Date(trialEndDate) : null)
          .input("TrialStatus", sql.NVarChar(50), calculatedStatus)
          .input("Remarks", sql.NVarChar(sql.MAX), remarks ? remarks.trim() : null);

        if (hasLogoCol) {
          dbReq.input("CompanyLogo", sql.NVarChar(sql.MAX), companyLogoDataUrl);
        }
        await dbReq.query(query);

        dbSaved = true;
      } catch (dbErr) {
        console.warn("DB insert failed, writing to fallback storage:", dbErr.message);
      }
    }

    if (!dbSaved) {
      safeAppendJson("trial_requests.jsonl", {
        ...req.body,
        hasCompanyLogo: Boolean(companyLogoDataUrl),
        companyLogo: companyLogoDataUrl,
        submittedAt: new Date().toISOString(),
      });
    }

    const mailHtml = `
      <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
        <h2 style="color: #0b5ed7;">New SYN ERP 10 Trial Request</h2>
        <table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse; width: 100%; max-width: 600px; border-color: #ddd;">
          <tr><td><strong>Company Name</strong></td><td>${escapeHtml(companyName)}</td></tr>
          <tr><td><strong>Contact Person</strong></td><td>${escapeHtml(contactPerson)}</td></tr>
          <tr><td><strong>Mobile No.</strong></td><td>${escapeHtml(mobileNo)}</td></tr>
          <tr><td><strong>Email</strong></td><td>${escapeHtml(email)}</td></tr>
          <tr><td><strong>Subscription Plan</strong></td><td><strong>${escapeHtml(subscriptionPlan)}</strong></td></tr>
          <tr><td><strong>Trial Dates</strong></td><td>${escapeHtml(trialStartDate)} to ${escapeHtml(trialEndDate || "Open")}</td></tr>
          <tr><td><strong>Status</strong></td><td>${escapeHtml(calculatedStatus)}</td></tr>
          <tr><td><strong>White-Label Logo</strong></td><td>${companyLogoDataUrl ? "Uploaded (will apply after login upon approval)" : "Not uploaded"}</td></tr>
        </table>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"Synergy5M ERP System" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: ["sales@synergy5m.com", "accounts@synergy5m.com"],
        cc: ["sales@synergy5m.com", "accounts@synergy5m.com"],
        subject: `New SYN ERP Trial Request: ${companyName}`,
        html: mailHtml,
      });
    } catch (mailErr) {
      console.warn("Mail sending bypassed:", mailErr.message);
    }

    await recordDpdpConsentAudit({
      formType: "trial_request",
      email,
      companyName,
      consentGiven: Boolean(req.body.dpdpConsent),
      consentTimestamp: req.body.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      message: "Trial request submitted successfully!",
    });
  } catch (error) {
    console.error("Submission processing error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error processing trial request.",
    });
  }
});

const SUBSCRIPTION_PLAN_DETAILS = {
  "One-Time Development ": {
    optionLabel: "OPTION 1",
    tagLine: "Maximum flexibility",
    customisationLevel: "Extensive / High Customisation",
    bestSuitedFor: "Businesses seeking a highly customised ERP solution.",
    summary: "Dedicated customer-specific ERP tailored around your workflows with one-time development and implementation charges.",
    highlights: [
      "One-time development & implementation charges",
      "Extensive workflow & business process customisation",
      "Custom feature additions as per mutually agreed requirements",
      "Dedicated customer-specific ERP solution",
    ],
    proposalTerms: [
      "Software ownership & IP rights defined per proposal",
      "Dedicated hosting, technical support & upgrades scoped",
      "Complete data ownership & exit terms documented",
    ],
  },
  "Partial Investment + AMC": {
    optionLabel: "OPTION 2",
    tagLine: "Balanced + AMC",
    customisationLevel: "Moderate / Selective Customisation",
    bestSuitedFor: "Businesses looking for a balanced investment with flexibility.",
    summary: "Shared upfront development charges paired with ongoing technical support, maintenance, and agreed system updates via AMC.",
    highlights: [
      "Partial upfront development charges",
      "Reasonable customisation aligned to business workflows",
      "Ongoing AMC technical support & agreed system updates",
      "Additional customisation undertaken on mutual commercial terms",
    ],
    proposalTerms: [
      "Shared investment & software terms defined per proposal",
      "Structured AMC coverage for maintenance & updates",
      "Hosting, data ownership & exit terms clearly outlined",
    ],
  },
  "User-Based Monthly Subscription": {
    optionLabel: "OPTION 3",
    tagLine: "Monthly Subscription",
    customisationLevel: "Branding & Profile Only",
    bestSuitedFor: "Businesses looking for a standard ERP solution with lower initial investment.",
    summary: "Predictable monthly per-user ERP subscription on standard predefined modules with company profile & statutory branding.",
    highlights: [
      "Monthly subscription based on number of ERP users",
      "Standard ERP functionalities & predefined modules",
      "Company-specific branding: Company Name, Registered Office Address, GST / Tax Details & Company Logo",
      "No functional or workflow-level customisation under standard plan",
    ],
    proposalTerms: [
      "Predictable monthly SaaS subscription & managed hosting",
      "Standard support, updates & company profile setup included",
      "Data ownership & clean exit terms stated in proposal",
    ],
  },
};

app.post("/api/subscription-inquiry", publicFormLimiter, async (req, res) => {
  try {
    const {
      fullName,
      businessEmail,
      companyName,
      officialMobile,
      selectedPlan,
      userCount,
      requirement,
    } = req.body;

    const cleanName = String(fullName || "").trim();
    const cleanEmail = String(businessEmail || "").trim().toLowerCase();
    const cleanCompany = String(companyName || "").trim();
    const cleanMobile = String(officialMobile || "").trim();
    const cleanPlan = String(selectedPlan || "").trim();
    const cleanUsers = String(userCount || "Not specified").trim();
    const cleanReq = String(requirement || "None specified").trim();

    if (!cleanName || !cleanEmail || !cleanCompany || !cleanMobile || !cleanPlan) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all mandatory subscription inquiry fields.",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid business email address.",
      });
    }

    const planMeta = SUBSCRIPTION_PLAN_DETAILS[cleanPlan] || {
      optionLabel: "SYN ERP 10",
      tagLine: "Custom Plan",
      customisationLevel: "As discussed in commercial proposal",
      bestSuitedFor: "Enterprises looking for a tailored SYN ERP 10 deployment.",
      summary: "SYN ERP 10 commercial engagement inquiry.",
      highlights: ["Master-driven modules", "Real-time MIS & dashboards", "Mobile-friendly secure access"],
      proposalTerms: [
        "Software ownership & commercial scope defined in proposal",
        "Hosting, support & upgrades outlined transparently",
        "Data ownership & exit terms documented clearly",
      ],
    };

    const referenceId = `SUB-${Date.now().toString().slice(-6)}`;
    const pool = await poolPromise;
    let savedToDb = false;

    if (pool) {
      try {
        await pool
          .request()
          .input("ReferenceId", sql.NVarChar(40), referenceId)
          .input("FullName", sql.NVarChar(150), cleanName)
          .input("BusinessEmail", sql.NVarChar(255), cleanEmail)
          .input("CompanyName", sql.NVarChar(200), cleanCompany)
          .input("OfficialMobile", sql.NVarChar(40), cleanMobile)
          .input("SelectedPlan", sql.NVarChar(150), cleanPlan)
          .input("CustomisationLevel", sql.NVarChar(150), planMeta.customisationLevel)
          .input("UserCount", sql.NVarChar(60), cleanUsers)
          .input("Requirement", sql.NVarChar(sql.MAX), cleanReq)
          .query(`
            INSERT INTO dbo.SubscriptionInquiries (
              ReferenceId, FullName, BusinessEmail, CompanyName, OfficialMobile,
              SelectedPlan, CustomisationLevel, UserCount, Requirement
            )
            VALUES (
              @ReferenceId, @FullName, @BusinessEmail, @CompanyName, @OfficialMobile,
              @SelectedPlan, @CustomisationLevel, @UserCount, @Requirement
            );
          `);
        savedToDb = true;
      } catch (dbErr) {
        console.warn("DB insert failed for SubscriptionInquiry, saving to JSONL fallback:", dbErr.message);
      }
    }

    if (!savedToDb) {
      safeAppendJson("subscription_inquiries.jsonl", {
        referenceId,
        fullName: cleanName,
        businessEmail: cleanEmail,
        companyName: cleanCompany,
        officialMobile: cleanMobile,
        selectedPlan: cleanPlan,
        customisationLevel: planMeta.customisationLevel,
        userCount: cleanUsers,
        requirement: cleanReq,
        submittedAt: new Date().toISOString(),
      });
    }

    const highlightsListHtml = planMeta.highlights
      .map(
        (item) =>
          `<tr>
            <td width="22" valign="top" style="padding: 4px 0; color: #ea580c; font-weight: 700; font-size: 14px;">&#10003;</td>
            <td style="padding: 4px 0; color: #334155; font-size: 13.5px; line-height: 1.5;">${escapeHtml(item)}</td>
          </tr>`
      )
      .join("");

    const proposalTermsHtml = (planMeta.proposalTerms || [])
      .map(
        (term) =>
          `<li style="margin-bottom: 5px; color: #475569; font-size: 13px; line-height: 1.45;">${escapeHtml(term)}</li>`
      )
      .join("");

    const submittedDate = new Date().toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const customerMailHtml = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 28px 12px;">
          <tr>
            <td align="center">
              <table width="640" border="0" cellspacing="0" cellpadding="0" style="max-width: 640px; width: 100%; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                <!-- Hero Header -->
                <tr>
                  <td style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 26px 28px; border-bottom: 4px solid #f97316;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top">
                          <span style="display: inline-block; background-color: #f97316; color: #ffffff; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; letter-spacing: 0.06em; text-transform: uppercase;">
                            SYN ERP 10 &bull; Commercial Plan Details
                          </span>
                          <h1 style="margin: 10px 0 4px 0; color: #ffffff; font-size: 22px; font-weight: 700; line-height: 1.25;">
                            Thank You for Your Interest, ${escapeHtml(cleanName)}
                          </h1>
                          <p style="margin: 0; color: #cbd5e1; font-size: 13px;">
                            Prepared exclusively for <strong>${escapeHtml(cleanCompany)}</strong>
                          </p>
                        </td>
                        <td align="right" valign="top" style="padding-left: 12px;">
                          <div style="background-color: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18); border-radius: 8px; padding: 8px 12px; text-align: right;">
                            <div style="color: #fdba74; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;">Inquiry Ref</div>
                            <div style="color: #ffffff; font-size: 14px; font-weight: 700; font-family: monospace;">${escapeHtml(referenceId)}</div>
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Quick Meta Strip -->
                <tr>
                  <td style="background-color: #fff7ed; padding: 12px 28px; border-bottom: 1px solid #fed7aa;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 12px; color: #7c2d12;">
                      <tr>
                        <td><strong>Date:</strong> ${escapeHtml(submittedDate)}</td>
                        <td align="center"><strong>Est. Users:</strong> ${escapeHtml(cleanUsers)}</td>
                        <td align="right"><strong>Model:</strong> ${escapeHtml(planMeta.optionLabel)}</td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Body Content -->
                <tr>
                  <td style="padding: 26px 28px;">
                    <p style="margin: 0 0 18px 0; font-size: 14.5px; line-height: 1.6; color: #334155;">
                      We appreciate you exploring <strong>SYN ERP 10</strong> for your organisation. Below is a complete overview of your selected commercial &amp; engagement model along with what happens next.
                    </p>

                    <!-- Selected Plan Card -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fffaf5; border: 1px solid #fed7aa; border-left: 4px solid #ea580c; border-radius: 8px; margin-bottom: 20px;">
                      <tr>
                        <td style="padding: 18px 20px;">
                          <table width="100%" border="0" cellspacing="0" cellpadding="0">
                            <tr>
                              <td>
                                <span style="display: inline-block; background-color: #ffedd5; color: #c2410c; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 4px; text-transform: uppercase; letter-spacing: 0.05em;">
                                  ${escapeHtml(planMeta.optionLabel)} &bull; ${escapeHtml(planMeta.tagLine)}
                                </span>
                                <h2 style="margin: 8px 0 6px 0; color: #0f172a; font-size: 18px; font-weight: 700;">
                                  ${escapeHtml(cleanPlan)}
                                </h2>
                              </td>
                            </tr>
                          </table>
                          <p style="margin: 0 0 12px 0; font-size: 13.5px; color: #475569; line-height: 1.55;">
                            ${escapeHtml(planMeta.summary)}
                          </p>

                          <div style="background-color: #ffffff; border: 1px solid #fed7aa; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px;">
                            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #c2410c;">Customisation Level</div>
                            <div style="font-size: 14px; font-weight: 700; color: #0f172a; margin-top: 2px;">${escapeHtml(planMeta.customisationLevel)}</div>
                          </div>

                          <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin-bottom: 6px;">
                            Included Scope &amp; Highlights
                          </div>
                          <table width="100%" border="0" cellspacing="0" cellpadding="0">
                            ${highlightsListHtml}
                          </table>

                          <p style="margin: 12px 0 0 0; font-size: 13px; color: #475569;">
                            <strong>Best Suited For:</strong> ${escapeHtml(planMeta.bestSuitedFor)}
                          </p>
                        </td>
                      </tr>
                    </table>

                    <!-- Proposal Commitments -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 20px;">
                      <tr>
                        <td style="padding: 16px 20px;">
                          <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #0f172a; margin-bottom: 8px;">
                            Commercial Proposal Clarity
                          </div>
                          <ul style="margin: 0; padding-left: 18px;">
                            ${proposalTermsHtml}
                          </ul>
                        </td>
                      </tr>
                    </table>

                    <!-- Submitted Requirements Recap -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 22px; font-size: 13px;">
                      <tr>
                        <td colspan="2" style="background-color: #f1f5f9; padding: 10px 14px; font-weight: 700; color: #0f172a; border-bottom: 1px solid #e2e8f0;">
                          Your Submitted Inquiry Details
                        </td>
                      </tr>
                      <tr>
                        <td width="38%" style="padding: 9px 14px; color: #64748b; border-bottom: 1px solid #f1f5f9;"><strong>Company</strong></td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #f1f5f9;">${escapeHtml(cleanCompany)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 9px 14px; color: #64748b; border-bottom: 1px solid #f1f5f9;"><strong>Contact Number</strong></td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #f1f5f9;">${escapeHtml(cleanMobile)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 9px 14px; color: #64748b; border-bottom: 1px solid #f1f5f9;"><strong>Estimated Users</strong></td>
                        <td style="padding: 9px 14px; color: #0f172a; border-bottom: 1px solid #f1f5f9;">${escapeHtml(cleanUsers)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 9px 14px; color: #64748b;"><strong>Requirements</strong></td>
                        <td style="padding: 9px 14px; color: #0f172a;">${escapeHtml(cleanReq)}</td>
                      </tr>
                    </table>

                    <!-- What Happens Next CTA -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 18px;">
                      <tr>
                        <td style="padding: 16px 20px; background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); border-radius: 8px; color: #ffffff;">
                          <div style="font-size: 14px; font-weight: 700; margin-bottom: 4px;">What Happens Next?</div>
                          <div style="font-size: 13px; line-height: 1.5; color: #fff7ed;">
                            1. Our ERP specialist reviews your workflow &amp; user count (${escapeHtml(cleanUsers)}).<br/>
                            2. We reach out to schedule a tailored walkthrough &amp; share a formal commercial proposal.
                          </div>
                          <div style="margin-top: 12px;">
                            <a href="mailto:sales@synergy5m.com?subject=${encodeURIComponent(`Re: SYN ERP 10 Plan Inquiry [${referenceId}]`)}" style="display: inline-block; background-color: #ffffff; color: #c2410c; text-decoration: none; font-size: 12.5px; font-weight: 700; padding: 8px 16px; border-radius: 6px;">
                              Reply to Our ERP Team &rarr;
                            </a>
                          </div>
                        </td>
                      </tr>
                    </table>

                    <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
                      Warm regards,<br/>
                      <strong style="color: #0f172a;">Synergy5M ERP Advisory Team</strong><br/>
                      <a href="mailto:sales@synergy5m.com" style="color: #ea580c; text-decoration: none;">sales@synergy5m.com</a>
                    </p>
                  </td>
                </tr>

                <!-- Footer -->
                <tr>
                  <td style="background-color: #f1f5f9; padding: 14px 28px; text-align: center; font-size: 11.5px; color: #64748b; border-top: 1px solid #e2e8f0;">
                    Synergy5M LLP &bull; SYN ERP 10 Enterprise Platform &bull; Automated confirmation for reference <strong>${escapeHtml(referenceId)}</strong>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    const teamMailHtml = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
          <tr>
            <td align="center">
              <table width="620" border="0" cellspacing="0" cellpadding="0" style="max-width: 620px; width: 100%; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 20px 24px; border-bottom: 4px solid #f97316;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <span style="display: inline-block; background-color: #f97316; color: #ffffff; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 4px; text-transform: uppercase;">
                            New ERP Plan Lead
                          </span>
                          <h2 style="margin: 8px 0 2px 0; color: #ffffff; font-size: 19px;">
                            ${escapeHtml(cleanCompany)} &mdash; ${escapeHtml(cleanPlan)}
                          </h2>
                          <p style="margin: 0; color: #cbd5e1; font-size: 12.5px;">
                            Submitted on ${escapeHtml(submittedDate)} &bull; Automatic customer confirmation email dispatched
                          </p>
                        </td>
                        <td align="right" valign="top">
                          <div style="background-color: rgba(255,255,255,0.1); border-radius: 6px; padding: 6px 10px; color: #ffffff; font-family: monospace; font-size: 13px; font-weight: 700;">
                            ${escapeHtml(referenceId)}
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td style="padding: 22px 24px;">
                    <div style="background-color: #fff7ed; border-left: 4px solid #ea580c; padding: 12px 14px; border-radius: 4px; margin-bottom: 18px;">
                      <div style="font-size: 12px; font-weight: 700; color: #c2410c; text-transform: uppercase;">Selected Plan &amp; Scope</div>
                      <div style="font-size: 15px; font-weight: 700; color: #0f172a; margin-top: 2px;">
                        ${escapeHtml(planMeta.optionLabel)}: ${escapeHtml(cleanPlan)}
                      </div>
                      <div style="font-size: 13px; color: #475569; margin-top: 2px;">
                        Customisation: <strong>${escapeHtml(planMeta.customisationLevel)}</strong> &bull; Est. Users: <strong>${escapeHtml(cleanUsers)}</strong>
                      </div>
                    </div>

                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #e2e8f0; border-radius: 8px; font-size: 13.5px; margin-bottom: 18px;">
                      <tr>
                        <td width="34%" style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Reference ID</strong></td>
                        <td style="padding: 10px 14px; font-family: monospace; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(referenceId)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Client Name</strong></td>
                        <td style="padding: 10px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(cleanName)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Company Name</strong></td>
                        <td style="padding: 10px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;"><strong>${escapeHtml(cleanCompany)}</strong></td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Business Email</strong></td>
                        <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;"><a href="mailto:${escapeHtml(cleanEmail)}" style="color: #ea580c; text-decoration: none;">${escapeHtml(cleanEmail)}</a></td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Mobile Number</strong></td>
                        <td style="padding: 10px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(cleanMobile)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; background-color: #f8fafc; color: #475569; border-bottom: 1px solid #e2e8f0;"><strong>Estimated Users</strong></td>
                        <td style="padding: 10px 14px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(cleanUsers)}</td>
                      </tr>
                      <tr>
                        <td valign="top" style="padding: 10px 14px; background-color: #f8fafc; color: #475569;"><strong>Requirements</strong></td>
                        <td style="padding: 10px 14px; color: #0f172a; line-height: 1.5;">${escapeHtml(cleanReq)}</td>
                      </tr>
                    </table>

                    <a href="mailto:${escapeHtml(cleanEmail)}?subject=${encodeURIComponent(`SYN ERP 10 Commercial Proposal – ${cleanCompany} [${referenceId}]`)}" style="display: inline-block; background-color: #ea580c; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 10px 18px; border-radius: 6px;">
                      Reply to ${escapeHtml(cleanName)} &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    dispatchEmailTasksInBackground([
      {
        mailOptions: {
          from: `"Synergy5M ERP System" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
          to: cleanEmail,
          replyTo: "sales@synergy5m.com",
          subject: `SYN ERP 10 – Your Selected Plan Details (${cleanPlan}) [${referenceId}]`,
          html: customerMailHtml,
        },
      },
      {
        mailOptions: {
          from: `"Synergy5M ERP System" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
          to: ["sales@synergy5m.com", "accounts@synergy5m.com"],
          replyTo: cleanEmail,
          subject: `New SYN ERP 10 Plan Inquiry: ${cleanCompany} — ${cleanPlan}`,
          html: teamMailHtml,
        },
      },
    ]);

    await recordDpdpConsentAudit({
      formType: "subscription_inquiry",
      email: cleanEmail,
      companyName: cleanCompany,
      consentGiven: Boolean(req.body.dpdpConsent),
      consentTimestamp: req.body.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      referenceId,
      message: `Thank you! Full details for ${cleanPlan} have been sent to ${cleanEmail} and our team will contact you shortly.`,
    });
  } catch (error) {
    console.error("Error processing SubscriptionInquiry:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit plan inquiry. Please try again.",
    });
  }
});

// -------------------------------------------------------------
// 5th Business Vertical: Global Trade Connect Vendor Registration
// Note: Does NOT auto-create SQL tables; uses sql/global_trade_connect.sql schema.
// -------------------------------------------------------------
function parseGlobalTradeMultipart(req, res, next) {
  const ct = String(req.headers["content-type"] || "").toLowerCase();
  if (!ct.includes("multipart/form-data")) {
    return next();
  }
  const uploader = upload.any();
  return uploader(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Invalid file upload.",
      });
    }
    return next();
  });
}

function safeJsonParse(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

app.post("/api/global-trade-connect/register", publicFormLimiter, parseGlobalTradeMultipart, async (req, res) => {
  try {
    const bodyData = safeJsonParse(req.body?.payload, req.body || {});
    const company = bodyData.company || {};
    const business = bodyData.business || {};
    const products = Array.isArray(bodyData.products) ? bodyData.products : [];
    const commercial = bodyData.commercial || {};
    const countries = bodyData.countries || {};
    const certifications = bodyData.certifications || {};
    const partnerships = bodyData.partnerships || {};
    const consent = bodyData.consent || {};

    const cleanCompany = String(company.legalName || bodyData.companyLegalName || "").trim();
    const cleanCountry = String(company.countryOfRegistration || bodyData.countryOfRegistration || "").trim();
    const cleanEmail = String(company.email || bodyData.companyEmail || "").trim().toLowerCase();
    const cleanPhone = String(company.contactNumber || bodyData.contactNumber || "").trim();
    const businessCategories = Array.isArray(business.categories) ? business.categories.filter(Boolean) : [];
    const priorityRankings = Array.isArray(countries.priorityRankings) ? countries.priorityRankings : [];

    const phoneLocalDigits = cleanPhone
      .replace(/^\+\d{1,4}[\s-]*/, "")
      .replace(/\s+/g, "");
    if (!cleanCompany || !cleanCountry || !cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !cleanPhone) {
      return res.status(400).json({
        success: false,
        message: "Please complete required company legal name, country, official email, and contact number.",
      });
    }
    if (!/^\d{10}$/.test(phoneLocalDigits)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 10-digit mobile number.",
      });
    }
    if (businessCategories.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one business category.",
      });
    }
    const validProducts = products.filter((p) => String(p?.productName || "").trim());
    if (validProducts.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please add at least one product with a product name.",
      });
    }
    for (let i = 0; i < validProducts.length; i += 1) {
      const hs = String(validProducts[i]?.hsCode || "").trim();
      if (!/^(?:\d{6}|\d{8})$/.test(hs)) {
        return res.status(400).json({
          success: false,
          message: `Please enter a valid 6-digit or 8-digit numeric HS Code for Product #${i + 1}.`,
        });
      }
    }
    if (!consent.essentialConsent && !bodyData.dpdpConsent) {
      return res.status(400).json({
        success: false,
        message: "Please accept the platform declaration and DPDP privacy consent to submit.",
      });
    }

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const docAttachments = {};
    const productAttachmentsByIdx = {};

    uploadedFiles.forEach((f) => {
      const fileMeta = {
        originalName: f.originalname,
        filename: f.filename,
        mimetype: f.mimetype,
        size: f.size,
      };
      const prodMatch = /^productFiles_(\d+)_(.+)$/.exec(f.fieldname || "");
      if (prodMatch) {
        const idx = prodMatch[1];
        const kind = prodMatch[2];
        if (!productAttachmentsByIdx[idx]) productAttachmentsByIdx[idx] = [];
        productAttachmentsByIdx[idx].push({ kind, ...fileMeta });
      } else {
        const key = f.fieldname || "document";
        if (!docAttachments[key]) docAttachments[key] = [];
        docAttachments[key].push(fileMeta);
      }
    });

    const referenceId = `GTC-${Date.now().toString().slice(-6)}`;
    const pool = await poolPromise;
    let savedToDb = false;

    if (pool) {
      try {
        const tblCheck = await pool
          .request()
          .query("SELECT OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS Tid");
        const hasMainTable = Boolean(tblCheck.recordset && tblCheck.recordset[0] && tblCheck.recordset[0].Tid);

        if (hasMainTable) {
          const transaction = new sql.Transaction(pool);
          await transaction.begin();
          try {
            const regRes = await new sql.Request(transaction)
              .input("ReferenceId", sql.NVarChar(40), referenceId)
              .input("CompanyLegalName", sql.NVarChar(250), cleanCompany)
              .input("BrandTradeName", sql.NVarChar(200), String(company.brandName || "").trim() || null)
              .input("CountryOfRegistration", sql.NVarChar(120), cleanCountry)
              .input("YearOfEstablishment", sql.NVarChar(10), String(company.yearEstablished || "").trim() || null)
              .input("CompanyRegNumber", sql.NVarChar(120), String(company.registrationNumber || "").trim() || null)
              .input("LegalConstitution", sql.NVarChar(80), String(company.legalConstitution || "").trim() || null)
              .input("RegisteredAddress", sql.NVarChar(500), String(company.registeredAddress || "").trim() || null)
              .input("FactoryAddresses", sql.NVarChar(1000), String(company.factoryAddresses || "").trim() || null)
              .input("Website", sql.NVarChar(255), String(company.website || "").trim() || null)
              .input("CompanyEmail", sql.NVarChar(255), cleanEmail)
              .input("ContactNumber", sql.NVarChar(60), cleanPhone)
              .input("CompanyProfile", sql.NVarChar(sql.MAX), String(company.companyProfile || "").trim() || null)
              .input("AnnualTurnoverUsd", sql.NVarChar(100), String(company.annualTurnoverUsd || "").trim() || null)
              .input("EmployeeRange", sql.NVarChar(80), String(company.employeeRange || "").trim() || null)
              .input("ManufacturingLocations", sql.NVarChar(500), String(company.manufacturingLocations || "").trim() || null)
              .input("KeyManagementContact", sql.NVarChar(250), String(company.keyManagementContact || "").trim() || null)
              .input("AuthorizedRepresentative", sql.NVarChar(400), String(company.authorizedRep || "").trim() || null)
              .input("IndianComplianceJson", sql.NVarChar(sql.MAX), JSON.stringify(company.indianFields || {}))
              .input("IntlComplianceJson", sql.NVarChar(sql.MAX), JSON.stringify(company.internationalFields || {}))
              .input("BusinessCategories", sql.NVarChar(1000), businessCategories.join(", "))
              .input("InvolvedInIntlTrade", sql.Bit, (business.involvedInIntlTrade === true || business.involvedInIntlTrade === "Yes") ? 1 : 0)
              .input("CurrentExportCountries", sql.NVarChar(500), String(business.currentExportCountries || "").trim() || null)
              .input("CurrentImportCountries", sql.NVarChar(500), String(business.currentImportCountries || "").trim() || null)
              .input("HasIntlDistribution", sql.Bit, business.hasIntlDistribution === "Yes" ? 1 : 0)
              .input("WantsNewOverseasRelations", sql.Bit, business.wantsNewOverseasRelations === "No" ? 0 : 1)
              .input("CommercialTermsJson", sql.NVarChar(sql.MAX), JSON.stringify(commercial))
              .input("BusinessDirectionsJson", sql.NVarChar(sql.MAX), JSON.stringify(countries.directions || []))
              .input("PreferredCountriesJson", sql.NVarChar(sql.MAX), JSON.stringify(countries.selectedCountries || []))
              .input("FtaReadinessJson", sql.NVarChar(sql.MAX), JSON.stringify(countries.ftaReadiness || {}))
              .input("CertificationsJson", sql.NVarChar(sql.MAX), JSON.stringify(certifications))
              .input("PartnershipsJson", sql.NVarChar(sql.MAX), JSON.stringify(partnerships))
              .input("VerificationDocsJson", sql.NVarChar(sql.MAX), JSON.stringify(docAttachments))
              .input("EssentialConsent", sql.Bit, 1)
              .input("MarketingConsent", sql.Bit, consent.marketingConsent ? 1 : 0)
              .input("SubmittedIp", sql.NVarChar(64), String(req.ip || "").slice(0, 64))
              .query(`
                INSERT INTO dbo.GlobalTradeRegistrations (
                  ReferenceId, CompanyLegalName, BrandTradeName, CountryOfRegistration, YearOfEstablishment,
                  CompanyRegNumber, LegalConstitution, RegisteredAddress, FactoryAddresses, Website,
                  CompanyEmail, ContactNumber, CompanyProfile, AnnualTurnoverUsd, EmployeeRange,
                  ManufacturingLocations, KeyManagementContact, AuthorizedRepresentative,
                  IndianComplianceJson, IntlComplianceJson, BusinessCategories, InvolvedInIntlTrade,
                  CurrentExportCountries, CurrentImportCountries, HasIntlDistribution, WantsNewOverseasRelations,
                  CommercialTermsJson, BusinessDirectionsJson, PreferredCountriesJson, FtaReadinessJson,
                  CertificationsJson, PartnershipsJson, VerificationDocsJson, EssentialConsent,
                  MarketingConsent, SubmittedIp
                )
                OUTPUT INSERTED.RegistrationId
                VALUES (
                  @ReferenceId, @CompanyLegalName, @BrandTradeName, @CountryOfRegistration, @YearOfEstablishment,
                  @CompanyRegNumber, @LegalConstitution, @RegisteredAddress, @FactoryAddresses, @Website,
                  @CompanyEmail, @ContactNumber, @CompanyProfile, @AnnualTurnoverUsd, @EmployeeRange,
                  @ManufacturingLocations, @KeyManagementContact, @AuthorizedRepresentative,
                  @IndianComplianceJson, @IntlComplianceJson, @BusinessCategories, @InvolvedInIntlTrade,
                  @CurrentExportCountries, @CurrentImportCountries, @HasIntlDistribution, @WantsNewOverseasRelations,
                  @CommercialTermsJson, @BusinessDirectionsJson, @PreferredCountriesJson, @FtaReadinessJson,
                  @CertificationsJson, @PartnershipsJson, @VerificationDocsJson, @EssentialConsent,
                  @MarketingConsent, @SubmittedIp
                );
              `);

            const registrationId = regRes.recordset[0].RegistrationId;

            const prodTblCheck = await new sql.Request(transaction).query(
              "SELECT OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS Tid"
            );
            if (prodTblCheck.recordset?.[0]?.Tid) {
              for (let idx = 0; idx < products.length; idx += 1) {
                const p = products[idx] || {};
                const pName = String(p.productName || "").trim();
                if (!pName) continue;
                await new sql.Request(transaction)
                  .input("RegistrationId", sql.Int, registrationId)
                  .input("ProductName", sql.NVarChar(250), pName)
                  .input("ProductCategory", sql.NVarChar(150), String(p.category || "").trim() || null)
                  .input("ProductSubcategory", sql.NVarChar(150), String(p.subcategory || "").trim() || null)
                  .input("ProductDescription", sql.NVarChar(sql.MAX), String(p.description || "").trim() || null)
                  .input("BrandName", sql.NVarChar(150), String(p.brandName || "").trim() || null)
                  .input("ModelGrade", sql.NVarChar(150), String(p.modelGrade || "").trim() || null)
                  .input("HsCode", sql.NVarChar(20), String(p.hsCode || "").trim() || null)
                  .input("NationalTariffCode", sql.NVarChar(30), String(p.nationalTariffCode || "").trim() || null)
                  .input("CountryOfOrigin", sql.NVarChar(120), String(p.countryOfOrigin || "").trim() || null)
                  .input("ManufacturingType", sql.NVarChar(80), String(p.manufacturingType || "").trim() || null)
                  .input("SpecsJson", sql.NVarChar(sql.MAX), JSON.stringify(p.specs || {}))
                  .input("CapacityJson", sql.NVarChar(sql.MAX), JSON.stringify(p.capacity || {}))
                  .input("VolumeFrequencyJson", sql.NVarChar(sql.MAX), JSON.stringify(p.volume || {}))
                  .input("AttachmentsJson", sql.NVarChar(sql.MAX), JSON.stringify(productAttachmentsByIdx[String(idx)] || []))
                  .query(`
                    INSERT INTO dbo.GlobalTradeProducts (
                      RegistrationId, ProductName, ProductCategory, ProductSubcategory, ProductDescription,
                      BrandName, ModelGrade, HsCode, NationalTariffCode, CountryOfOrigin,
                      ManufacturingType, SpecsJson, CapacityJson, VolumeFrequencyJson, AttachmentsJson
                    )
                    VALUES (
                      @RegistrationId, @ProductName, @ProductCategory, @ProductSubcategory, @ProductDescription,
                      @BrandName, @ModelGrade, @HsCode, @NationalTariffCode, @CountryOfOrigin,
                      @ManufacturingType, @SpecsJson, @CapacityJson, @VolumeFrequencyJson, @AttachmentsJson
                    );
                  `);
              }
            }

            const prefTblCheck = await new sql.Request(transaction).query(
              "SELECT OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS Tid"
            );
            if (prefTblCheck.recordset?.[0]?.Tid) {
              for (let idx = 0; idx < priorityRankings.length; idx += 1) {
                const pref = priorityRankings[idx] || {};
                const prefCountry = String(pref.country || "").trim();
                if (!prefCountry) continue;
                await new sql.Request(transaction)
                  .input("RegistrationId", sql.Int, registrationId)
                  .input("PreferredCountry", sql.NVarChar(120), prefCountry)
                  .input("TradeAgreementGroup", sql.NVarChar(120), String(pref.agreementGroup || "").trim() || null)
                  .input("BusinessDirection", sql.NVarChar(80), String(pref.direction || "").trim() || null)
                  .input("PriorityLevel", sql.NVarChar(40), String(pref.priority || "Medium").trim())
                  .input("TargetProduct", sql.NVarChar(250), String(pref.targetProduct || "").trim() || null)
                  .input("ExpectedAnnualVolume", sql.NVarChar(100), String(pref.expectedVolume || "").trim() || null)
                  .input("ExpectedAnnualValueUsd", sql.NVarChar(100), String(pref.expectedValueUsd || "").trim() || null)
                  .input("PreferredBusinessType", sql.NVarChar(150), String(pref.businessType || "").trim() || null)
                  .input("ExpectedCommencement", sql.NVarChar(80), String(pref.commencement || "").trim() || null)
                  .input("FtaQualificationStatus", sql.NVarChar(80), String(countries.ftaReadiness?.qualifiesPreferential || "").trim() || null)
                  .query(`
                    INSERT INTO dbo.GlobalTradeCountryPreferences (
                      RegistrationId, PreferredCountry, TradeAgreementGroup, BusinessDirection, PriorityLevel,
                      TargetProduct, ExpectedAnnualVolume, ExpectedAnnualValueUsd, PreferredBusinessType,
                      ExpectedCommencement, FtaQualificationStatus
                    )
                    VALUES (
                      @RegistrationId, @PreferredCountry, @TradeAgreementGroup, @BusinessDirection, @PriorityLevel,
                      @TargetProduct, @ExpectedAnnualVolume, @ExpectedAnnualValueUsd, @PreferredBusinessType,
                      @ExpectedCommencement, @FtaQualificationStatus
                    );
                  `);
              }
            }

            await transaction.commit();
            savedToDb = true;
          } catch (txErr) {
            await transaction.rollback();
            throw txErr;
          }
        }
      } catch (dbErr) {
        console.warn("GlobalTradeConnect DB insert skipped/failed, using JSONL fallback:", dbErr.message);
      }
    }

    if (!savedToDb) {
      safeAppendJson("global_trade_registrations.jsonl", {
        referenceId,
        company,
        business,
        products,
        commercial,
        countries,
        certifications,
        partnerships,
        docAttachments,
        productAttachmentsByIdx,
        consent,
        submittedAt: new Date().toISOString(),
      });
    }

    const repName = String(company.authorizedRep || company.keyManagementContact || cleanCompany).trim();
    const productsHtml = products
      .filter((p) => String(p?.productName || "").trim())
      .map(
        (p) =>
          `<tr>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f2a47;">${escapeHtml(p.productName)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;">${escapeHtml(p.category || "-")}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#0f2a47;">${escapeHtml(p.hsCode || "Pending")}</td>
          </tr>`
      )
      .join("");

    const selectedMarketList = [
      ...(Array.isArray(countries.selectedCountries) ? countries.selectedCountries : []),
      ...priorityRankings.map((r) => r.country).filter(Boolean),
    ]
      .filter((v, i, arr) => v && arr.indexOf(v) === i)
      .slice(0, 12);

    const vendorThankYouHtml = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #dbe3ec;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#062f63;padding:24px 28px;border-bottom:4px solid #f45b18;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#fdba74;font-weight:700;">Synergy5M LLP &bull; Global Trade Connect</div>
        <h1 style="margin:8px 0 4px;font-size:21px;font-weight:700;color:#ffffff;">Thank You for Registering, ${escapeHtml(repName)}</h1>
        <p style="margin:0;font-size:13px;color:#cbd5e1;">Early Vendor Registration Confirmed &bull; Reference <strong>${escapeHtml(referenceId)}</strong></p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
          Thank you for submitting your company and product registration for <strong>Synergy5M Global Trade Connect</strong> — connecting Indian manufacturers with global buyers and international manufacturers with Indian buyers.
        </p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
          Our international trade facilitation team is currently building and onboarding early partners for this new vertical. We have recorded your company credentials and will contact you back shortly to verify your documents and match relevant trade opportunities.
        </p>
        <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;font-size:13px;margin-bottom:18px;">
          <tr>
            <td width="38%" style="padding:9px 12px;background:#f8fafc;color:#475569;border-bottom:1px solid #e2e8f0;"><strong>Reference ID</strong></td>
            <td style="padding:9px 12px;font-family:monospace;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(referenceId)}</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#475569;border-bottom:1px solid #e2e8f0;"><strong>Company Name</strong></td>
            <td style="padding:9px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(cleanCompany)}</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#475569;border-bottom:1px solid #e2e8f0;"><strong>Country</strong></td>
            <td style="padding:9px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(cleanCountry)}</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#475569;border-bottom:1px solid #e2e8f0;"><strong>Business Roles</strong></td>
            <td style="padding:9px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(businessCategories.join(", "))}</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#475569;"><strong>Target Markets</strong></td>
            <td style="padding:9px 12px;color:#0f172a;">${escapeHtml(selectedMarketList.join(", ") || "Global")}</td>
          </tr>
        </table>
        ${productsHtml ? `
        <div style="font-size:13px;font-weight:700;color:#062f63;margin-bottom:8px;">Registered Products (${products.length})</div>
        <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;font-size:12.5px;margin-bottom:18px;">
          <tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Product</th>
            <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Category</th>
            <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">HS Code</th>
          </tr>
          ${productsHtml}
        </table>` : ""}
        <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px 14px;font-size:12.5px;color:#9a3412;line-height:1.5;">
          <strong>Next Steps:</strong> Registration Submitted &rarr; Document &amp; HS Verification &rarr; Country &amp; Trade Opportunity Activation. Our desk will reach out to <strong>${escapeHtml(cleanEmail)}</strong>.
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const internalMailHtml = `<!DOCTYPE html>
<html>
<body style="font-family:Arial,sans-serif;color:#1e293b;padding:20px;">
  <h2 style="color:#062f63;">New Global Trade Connect Registration [${escapeHtml(referenceId)}]</h2>
  <p><strong>Company:</strong> ${escapeHtml(cleanCompany)} (${escapeHtml(cleanCountry)})</p>
  <p><strong>Email:</strong> ${escapeHtml(cleanEmail)} | <strong>Phone:</strong> ${escapeHtml(cleanPhone)}</p>
  <p><strong>Categories:</strong> ${escapeHtml(businessCategories.join(", "))}</p>
  <p><strong>Products Registered:</strong> ${products.length} | <strong>Target Markets:</strong> ${escapeHtml(selectedMarketList.join(", ") || "None specified")}</p>
  <p><strong>Storage:</strong> ${savedToDb ? "Saved to dbo.GlobalTradeRegistrations" : "Saved to local JSONL fallback (run sql/global_trade_connect.sql to enable SQL table)"}</p>
</body>
</html>`;

    let emailSent = false;
    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      try {
        await transporter.sendMail({
          from: `"Synergy5M Global Trade Connect" <${process.env.SMTP_USER}>`,
          to: cleanEmail,
          replyTo: process.env.SALES_EMAIL || process.env.SMTP_USER,
          subject: `Thank You for Registering – Global Trade Connect [${referenceId}]`,
          text: `Thank you for registering ${cleanCompany} on Synergy5M Global Trade Connect (Reference: ${referenceId}). Our team will review your submission and contact you back shortly.`,
          html: vendorThankYouHtml,
        });
        emailSent = true;
      } catch (mailErr) {
        console.warn("GlobalTradeConnect vendor confirmation email failed:", mailErr.message);
      }

      dispatchEmailTasksInBackground([
        {
          mailOptions: {
            from: `"Synergy5M Global Trade Connect" <${process.env.SMTP_USER}>`,
            to: process.env.SALES_EMAIL || process.env.SMTP_USER,
            replyTo: cleanEmail,
            subject: `New Global Trade Connect Registration: ${cleanCompany} [${referenceId}]`,
            html: internalMailHtml,
          },
        },
      ]);
    }

    await recordDpdpConsentAudit({
      formType: "global_trade_connect",
      email: cleanEmail,
      companyName: cleanCompany,
      consentGiven: Boolean(consent.essentialConsent || bodyData.dpdpConsent),
      consentTimestamp: bodyData.dpdpConsentAt,
      req,
    });

    return res.status(201).json({
      success: true,
      referenceId,
      savedToDb,
      emailSent,
      message: `Thank you for registering for Global Trade Connect! We have sent a confirmation email to ${cleanEmail} and our team will contact you back shortly.`,
    });
  } catch (error) {
    console.error("Error processing GlobalTradeConnect registration:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit Global Trade Connect registration. Please try again.",
    });
  }
});

function parseJsonSafe(val, fallback) {
  if (!val) return fallback;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

const GTC_ALLOWED_STATUSES = [
  "Registration Submitted",
  "Documents Under Review",
  "Company Verified",
  "Rejected",
];

app.get("/api/admin/global-trade-registrations", verifyAdminToken, async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
  const search = String(req.query.search || "").trim();
  const statusFilter = String(req.query.status || "").trim();
  const offset = (page - 1) * limit;

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }
    const tblCheck = await pool.request().query(`
      SELECT
        OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS MainTid,
        OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS ProdTid,
        OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS PrefTid
    `);
    const meta = tblCheck.recordset?.[0] || {};
    if (!meta.MainTid) {
      return res.json({
        success: true,
        data: [],
        tableMissing: true,
        pagination: { totalRecords: 0, totalPages: 1, currentPage: 1, limit },
      });
    }

    const request = pool.request();
    request.input("Offset", sql.Int, offset);
    request.input("Limit", sql.Int, limit);

    const whereClauses = ["1=1"];
    if (search) {
      request.input("SearchTerm", sql.NVarChar(255), `%${search}%`);
      whereClauses.push(
        "(r.ReferenceId LIKE @SearchTerm OR r.CompanyLegalName LIKE @SearchTerm OR r.CountryOfRegistration LIKE @SearchTerm OR r.CompanyEmail LIKE @SearchTerm OR r.ContactNumber LIKE @SearchTerm)"
      );
    }
    if (statusFilter && statusFilter !== "All") {
      request.input("StatusFilter", sql.NVarChar(60), statusFilter);
      whereClauses.push("r.VerificationStatus = @StatusFilter");
    }

    const prodCountExpr = meta.ProdTid
      ? "(SELECT COUNT(*) FROM dbo.GlobalTradeProducts p WHERE p.RegistrationId = r.RegistrationId)"
      : "0";
    const prefCountExpr = meta.PrefTid
      ? "(SELECT COUNT(*) FROM dbo.GlobalTradeCountryPreferences c WHERE c.RegistrationId = r.RegistrationId)"
      : "0";

    const result = await request.query(`
      SELECT
        r.RegistrationId, r.ReferenceId, r.CompanyLegalName, r.CountryOfRegistration,
        r.CompanyEmail, r.ContactNumber, r.BusinessCategories, r.VerificationStatus,
        r.CreatedAt, r.UpdatedAt,
        ${prodCountExpr} AS ProductCount,
        ${prefCountExpr} AS CountryCount,
        COUNT(*) OVER() AS TotalCount
      FROM dbo.GlobalTradeRegistrations r
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY r.RegistrationId DESC
      OFFSET @Offset ROWS
      FETCH NEXT @Limit ROWS ONLY
    `);

    const rows = result.recordset || [];
    const totalRecords = rows.length > 0 ? Number(rows[0].TotalCount) || 0 : 0;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));

    return res.json({
      success: true,
      data: rows,
      pagination: { totalRecords, totalPages, currentPage: page, limit },
    });
  } catch (err) {
    console.error("Error fetching GlobalTradeRegistrations:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load registrations." });
  }
});

app.get("/api/admin/global-trade-registrations/:id", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }

    const tblCheck = await pool.request().query(`
      SELECT
        OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS MainTid,
        OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS ProdTid,
        OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS PrefTid
    `);
    const meta = tblCheck.recordset?.[0] || {};
    if (!meta.MainTid) {
      return res.status(404).json({ success: false, message: "GlobalTradeRegistrations table not found." });
    }

    const regRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query("SELECT TOP 1 * FROM dbo.GlobalTradeRegistrations WHERE RegistrationId = @Id");

    const reg = regRes.recordset?.[0];
    if (!reg) {
      return res.status(404).json({ success: false, message: "Global Trade registration not found." });
    }

    let productRows = [];
    if (meta.ProdTid) {
      const prodRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query("SELECT * FROM dbo.GlobalTradeProducts WHERE RegistrationId = @Id ORDER BY ProductId ASC");
      productRows = prodRes.recordset || [];
    }

    let prefRows = [];
    if (meta.PrefTid) {
      const prefRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query("SELECT * FROM dbo.GlobalTradeCountryPreferences WHERE RegistrationId = @Id ORDER BY PreferenceId ASC");
      prefRows = prefRes.recordset || [];
    }

    const registration = {
      ...reg,
      indianCompliance: parseJsonSafe(reg.IndianComplianceJson, {}),
      intlCompliance: parseJsonSafe(reg.IntlComplianceJson, {}),
      commercialTerms: parseJsonSafe(reg.CommercialTermsJson, {}),
      businessDirections: parseJsonSafe(reg.BusinessDirectionsJson, []),
      preferredCountries: parseJsonSafe(reg.PreferredCountriesJson, []),
      certifications: parseJsonSafe(reg.CertificationsJson, {}),
      verificationDocs: parseJsonSafe(reg.VerificationDocsJson, {}),
    };

    const products = productRows.map((p) => ({
      ...p,
      specs: parseJsonSafe(p.SpecsJson, {}),
      capacity: parseJsonSafe(p.CapacityJson, {}),
      volumeFrequency: parseJsonSafe(p.VolumeFrequencyJson, {}),
      attachments: parseJsonSafe(p.AttachmentsJson, []),
    }));

    return res.json({
      success: true,
      data: {
        registration,
        products,
        countryPreferences: prefRows,
      },
    });
  } catch (err) {
    console.error("Error fetching GlobalTradeRegistration detail:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load registration details." });
  }
});

app.patch("/api/admin/global-trade-registrations/:id/status", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  const nextStatus = String(req.body?.status || "").trim();
  const remarks = String(req.body?.remarks || "").trim();
  const notifyVendor = req.body?.notifyVendor !== false;

  if (!GTC_ALLOWED_STATUSES.includes(nextStatus)) {
    return res.status(400).json({
      success: false,
      message: `Invalid status. Allowed values: ${GTC_ALLOWED_STATUSES.join(", ")}`,
    });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }

    const existingRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query(`
        IF OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') IS NOT NULL
          SELECT TOP 1 RegistrationId, ReferenceId, CompanyLegalName, CompanyEmail
          FROM dbo.GlobalTradeRegistrations
          WHERE RegistrationId = @Id
      `);
    const record = existingRes.recordset?.[0];
    if (!record) {
      return res.status(404).json({ success: false, message: "Global Trade registration not found." });
    }

    await pool
      .request()
      .input("Id", sql.Int, id)
      .input("Status", sql.NVarChar(60), nextStatus)
      .query(`
        UPDATE dbo.GlobalTradeRegistrations
        SET VerificationStatus = @Status,
            UpdatedAt = SYSUTCDATETIME()
        WHERE RegistrationId = @Id
      `);

    let emailSent = false;
    const recipientEmail = String(record.CompanyEmail || "").trim().toLowerCase();
    if (
      notifyVendor &&
      recipientEmail &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail) &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
    ) {
      const badgeColor =
        nextStatus === "Company Verified"
          ? "#059669"
          : nextStatus === "Documents Under Review"
            ? "#d97706"
            : nextStatus === "Rejected"
              ? "#dc2626"
              : "#062f63";
      const safeRemarks = remarks ? escapeHtml(remarks).replace(/\r?\n/g, "<br/>") : "";

      const statusHtml = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;">
  <table width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;background:#f8fafc;">
    <tr>
      <td align="center">
        <table width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#062f63 0%,#0e7c86 100%);padding:20px 26px;border-bottom:4px solid #f45b18;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;color:#99f6e4;letter-spacing:0.08em;text-transform:uppercase;">
                Synergy5M Global Trade Connect &bull; Ref ${escapeHtml(record.ReferenceId)}
              </div>
              <h2 style="margin:6px 0 0;font-size:19px;">Verification Status Update</h2>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              <p style="margin:0 0 14px;font-size:14.5px;color:#0f172a;">
                Dear Team at <strong>${escapeHtml(record.CompanyLegalName)}</strong>,
              </p>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
                Your Global Trade Connect registration status has been updated to:
              </p>
              <div style="display:inline-block;padding:8px 16px;border-radius:999px;background:${badgeColor};color:#ffffff;font-weight:700;font-size:13px;margin-bottom:16px;">
                ${escapeHtml(nextStatus)}
              </div>
              ${safeRemarks
          ? `<div style="background:#f8fafc;border-left:4px solid #0e7c86;border-radius:6px;padding:12px 14px;font-size:13.5px;line-height:1.6;color:#334155;margin-bottom:16px;"><strong>Review Notes:</strong><br/>${safeRemarks}</div>`
          : ""
        }
              <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">
                Best regards,<br/>
                <strong style="color:#062f63;">Synergy5M Global Trade Desk</strong><br/>
                <a href="mailto:${escapeHtml(process.env.SALES_EMAIL || "sales@synergy5m.com")}" style="color:#0e7c86;text-decoration:none;">${escapeHtml(process.env.SALES_EMAIL || "sales@synergy5m.com")}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

      try {
        await transporter.sendMail({
          from: `"Synergy5M Global Trade Connect" <${process.env.SMTP_USER}>`,
          to: recipientEmail,
          replyTo: process.env.SALES_EMAIL || process.env.SMTP_USER,
          subject: `Global Trade Connect Status: ${nextStatus} [${record.ReferenceId}]`,
          html: statusHtml,
        });
        emailSent = true;
      } catch (mailErr) {
        console.warn("GlobalTradeConnect status email failed:", mailErr.message);
      }
    }

    return res.json({
      success: true,
      status: nextStatus,
      emailSent,
      message: `Status updated to "${nextStatus}"${emailSent ? ` and vendor notified at ${recipientEmail}.` : "."}`,
    });
  } catch (err) {
    console.error("Error updating GlobalTradeRegistration status:", err.message);
    return res.status(500).json({ success: false, message: "Failed to update verification status." });
  }
});

app.post("/api/admin/global-trade-registrations/:id/reply", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  const cleanSubject = String(req.body?.subject || "").trim();
  const cleanMessage = String(req.body?.message || "").trim();
  const markVerified = req.body?.markVerified === true;

  if (!cleanSubject || !cleanMessage) {
    return res.status(400).json({ success: false, message: "Email subject and message body are required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }

    const dbRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query(`
        IF OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') IS NOT NULL
          SELECT TOP 1 RegistrationId, ReferenceId, CompanyLegalName, CountryOfRegistration, CompanyEmail, VerificationStatus
          FROM dbo.GlobalTradeRegistrations
          WHERE RegistrationId = @Id
      `);
    const record = dbRes.recordset?.[0];
    if (!record) {
      return res.status(404).json({ success: false, message: "Global Trade registration not found." });
    }

    const recipientEmail = String(record.CompanyEmail || "").trim().toLowerCase();
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(400).json({ success: false, message: "Valid vendor email address not found." });
    }

    if (markVerified) {
      await pool
        .request()
        .input("Id", sql.Int, id)
        .query(`
          UPDATE dbo.GlobalTradeRegistrations
          SET VerificationStatus = 'Company Verified', UpdatedAt = SYSUTCDATETIME()
          WHERE RegistrationId = @Id
        `);
    }

    const safeParagraphs = escapeHtml(cleanMessage).replace(/\r?\n/g, "<br/>");
    const replyHtml = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;">
  <table width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;background:#f8fafc;">
    <tr>
      <td align="center">
        <table width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#062f63 0%,#0e7c86 100%);padding:20px 26px;border-bottom:4px solid #f45b18;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;color:#99f6e4;text-transform:uppercase;letter-spacing:0.08em;">
                Synergy5M Global Trade Connect &bull; Ref ${escapeHtml(record.ReferenceId)}
              </div>
              <h2 style="margin:6px 0 0;font-size:19px;">${escapeHtml(cleanSubject)}</h2>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              <p style="margin:0 0 12px;font-size:14.5px;color:#0f172a;">
                Dear Team at <strong>${escapeHtml(record.CompanyLegalName)}</strong> (${escapeHtml(record.CountryOfRegistration || "")}),
              </p>
              <div style="background:#f8fafc;border-left:4px solid #0e7c86;border-radius:6px;padding:14px 16px;font-size:14px;line-height:1.65;color:#334155;margin-bottom:18px;">
                ${safeParagraphs}
              </div>
              <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">
                Best regards,<br/>
                <strong style="color:#062f63;">Synergy5M Global Trade Desk</strong><br/>
                <a href="mailto:${escapeHtml(process.env.SALES_EMAIL || "sales@synergy5m.com")}" style="color:#0e7c86;text-decoration:none;">${escapeHtml(process.env.SALES_EMAIL || "sales@synergy5m.com")}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await transporter.sendMail({
      from: `"Synergy5M Global Trade Connect" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
      to: recipientEmail,
      replyTo: process.env.SALES_EMAIL || "sales@synergy5m.com",
      subject: cleanSubject,
      html: replyHtml,
    });

    return res.json({
      success: true,
      verificationStatus: markVerified ? "Company Verified" : record.VerificationStatus,
      message: `Email sent successfully to ${recipientEmail}${markVerified ? " and company marked Verified." : "."}`,
    });
  } catch (err) {
    console.error("Error replying to GlobalTradeRegistration:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to send reply email. Please verify SMTP configuration.",
    });
  }
});

app.delete("/api/admin/global-trade-registrations/:id", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }

    const tblCheck = await pool.request().query(`
      SELECT
        OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS MainTid,
        OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS ProdTid,
        OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS PrefTid
    `);
    const meta = tblCheck.recordset?.[0] || {};
    if (!meta.MainTid) {
      return res.status(404).json({ success: false, message: "GlobalTradeRegistrations table not found." });
    }

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      if (meta.ProdTid) {
        await new sql.Request(transaction)
          .input("Id", sql.Int, id)
          .query("DELETE FROM dbo.GlobalTradeProducts WHERE RegistrationId = @Id");
      }
      if (meta.PrefTid) {
        await new sql.Request(transaction)
          .input("Id", sql.Int, id)
          .query("DELETE FROM dbo.GlobalTradeCountryPreferences WHERE RegistrationId = @Id");
      }
      const delRes = await new sql.Request(transaction)
        .input("Id", sql.Int, id)
        .query("DELETE FROM dbo.GlobalTradeRegistrations WHERE RegistrationId = @Id; SELECT @@ROWCOUNT AS Affected;");
      await transaction.commit();

      const affected = delRes.recordset?.[0]?.Affected || 0;
      if (!affected) {
        return res.status(404).json({ success: false, message: "Global Trade registration not found." });
      }
      return res.json({ success: true, message: "Global Trade registration deleted successfully." });
    } catch (txErr) {
      await transaction.rollback().catch(() => { });
      throw txErr;
    }
  } catch (err) {
    console.error("Error deleting GlobalTradeRegistration:", err.message);
    return res.status(500).json({ success: false, message: "Failed to delete registration." });
  }
});

const COUNTRY_SYNONYMS = {
  uae: ["uae", "united arab emirates"],
  "united arab emirates": ["uae", "united arab emirates"],
  uk: ["uk", "united kingdom"],
  "united kingdom": ["uk", "united kingdom"],
  usa: ["usa", "united states", "united states of america"],
  "united states": ["usa", "united states", "united states of america"],
  "germany / eu": ["germany", "european union", "eu"],
  "singapore (asean)": ["singapore"],
  "switzerland (efta)": ["switzerland"],
};

function expandCountryAliasSet(countryList = []) {
  const expanded = new Set();
  for (const raw of countryList) {
    const clean = String(raw || "").trim().toLowerCase();
    if (!clean) continue;
    expanded.add(clean);
    const aliases = COUNTRY_SYNONYMS[clean] || [];
    for (const a of aliases) expanded.add(a);
  }
  return expanded;
}

function matchesAnyTargetCountry(countryVal, aliasSet) {
  if (!aliasSet || aliasSet.size === 0) return true;
  const clean = String(countryVal || "").trim().toLowerCase();
  if (!clean) return false;
  for (const target of aliasSet) {
    if (clean === target || clean.includes(target) || target.includes(clean)) {
      return true;
    }
  }
  return false;
}

app.get("/api/admin/global-trade-registrations/:id/matching-sellers", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  const countryOverride = String(req.query.country || "").trim();

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const tblCheck = await pool.request().query(`
      SELECT
        OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS MainTid,
        OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS PrefTid,
        OBJECT_ID('dbo.Potential_Vendor', 'U') AS PvTid
    `);
    const meta = tblCheck.recordset?.[0] || {};
    if (!meta.MainTid) {
      return res.json({ success: true, enteredCountries: [], recipients: [] });
    }

    const regRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query("SELECT TOP 1 RegistrationId, CountryOfRegistration, PreferredCountriesJson FROM dbo.GlobalTradeRegistrations WHERE RegistrationId = @Id");
    const reg = regRes.recordset?.[0];
    if (!reg) {
      return res.status(404).json({ success: false, message: "Global Trade registration not found." });
    }

    let prefRows = [];
    if (meta.PrefTid) {
      const pRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query("SELECT PreferredCountry, TradeAgreementGroup FROM dbo.GlobalTradeCountryPreferences WHERE RegistrationId = @Id");
      prefRows = pRes.recordset || [];
    }

    const preferredJson = parseJsonSafe(reg.PreferredCountriesJson, []);
    const enteredCountries = Array.from(
      new Set([
        ...(Array.isArray(preferredJson) ? preferredJson : []),
        ...prefRows.map((p) => p.PreferredCountry),
      ].map((c) => String(c || "").trim()).filter(Boolean))
    );

    const searchCountries = countryOverride
      ? countryOverride.split(",").map((c) => c.trim()).filter(Boolean)
      : enteredCountries.length > 0
        ? enteredCountries
        : String(reg.CountryOfRegistration || "").trim().toLowerCase() !== "india"
          ? ["India"]
          : [];

    const aliasSet = expandCountryAliasSet(searchCountries);

    const [otherGtcRes, pvRes] = await Promise.all([
      pool
        .request()
        .input("SelfId", sql.Int, id)
        .query(`
          SELECT RegistrationId, ReferenceId, CompanyLegalName, CountryOfRegistration, CompanyEmail, BusinessCategories, VerificationStatus
          FROM dbo.GlobalTradeRegistrations
          WHERE RegistrationId <> @SelfId
            AND ISNULL(VerificationStatus, '') <> 'Rejected'
          ORDER BY RegistrationId DESC
        `),
      meta.PvTid
        ? pool
          .request()
          .query("SELECT * FROM [dbo].[Potential_Vendor] WHERE Email IS NOT NULL AND LTRIM(RTRIM(Email)) <> '' AND (IsActive = 1 OR IsActive IS NULL) ORDER BY Id DESC")
        : Promise.resolve({ recordset: [] }),
    ]);

    const recipients = [];
    const indianRecipients = [];
    const internationalRecipients = [];
    const seenEmails = new Set();
    const enteredAliasSet = expandCountryAliasSet(enteredCountries);

    const isIndiaCountry = (countryStr, sourceStr) => {
      const c = String(countryStr || "").trim().toLowerCase();
      const s = String(sourceStr || "").trim().toUpperCase();
      if (c === "india" || c === "in") return true;
      if (!c && s !== "INTERNATIONAL") return true;
      return false;
    };

    for (const r of otherGtcRes.recordset || []) {
      const cleanEmail = String(r.CompanyEmail || "").trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) continue;
      seenEmails.add(cleanEmail);
      const item = {
        targetKey: `gtc:${r.RegistrationId}`,
        sourceTable: "GlobalTrade",
        referenceId: r.ReferenceId,
        companyName: r.CompanyLegalName,
        email: cleanEmail,
        country: r.CountryOfRegistration || "",
        category: r.BusinessCategories || "",
        status: r.VerificationStatus || "Registration Submitted",
        matchesEnteredCountry:
          enteredAliasSet.size > 0 && matchesAnyTargetCountry(r.CountryOfRegistration, enteredAliasSet),
      };
      if (isIndiaCountry(r.CountryOfRegistration, "")) {
        indianRecipients.push(item);
      } else {
        internationalRecipients.push(item);
      }
      if (matchesAnyTargetCountry(r.CountryOfRegistration, aliasSet)) {
        recipients.push(item);
      }
    }

    for (const pv of pvRes.recordset || []) {
      const cleanEmail = String(pv.Email || "").trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) continue;
      if (seenEmails.has(cleanEmail)) continue;
      const pvCountry =
        String(pv.Country || "").trim() ||
        (String(pv.Source || "").trim().toUpperCase() === "INTERNATIONAL" ? "International" : "India");
      seenEmails.add(cleanEmail);
      const item = {
        targetKey: `pv:${pv.Id}`,
        sourceTable: "VendorDirectory",
        referenceId: `PV-${pv.Id}`,
        companyName: pv.Company_Name || pv.Contact_Person || cleanEmail,
        email: cleanEmail,
        country: pvCountry,
        category: String(pv.Category || "").trim(),
        status: pv.Source || "Directory",
        matchesEnteredCountry:
          enteredAliasSet.size > 0 && matchesAnyTargetCountry(pvCountry, enteredAliasSet),
      };
      if (isIndiaCountry(pvCountry, pv.Source)) {
        indianRecipients.push(item);
      } else {
        internationalRecipients.push(item);
      }
      if (matchesAnyTargetCountry(pvCountry, aliasSet)) {
        recipients.push(item);
      }
    }

    internationalRecipients.sort((a, b) => Number(b.matchesEnteredCountry) - Number(a.matchesEnteredCountry));

    return res.json({
      success: true,
      enteredCountries,
      recipients,
      indianRecipients,
      internationalRecipients,
    });
  } catch (err) {
    console.error("Error loading matching sellers for registration:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load matching counterparties." });
  }
});

app.post("/api/admin/global-trade-registrations/:id/send-product-details", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid registration ID is required." });
  }

  const b = req.body || {};
  const productIds = (Array.isArray(b.productIds) ? b.productIds : [])
    .map((n) => parseInt(n, 10))
    .filter((n) => n > 0);
  const recipientKeys = Array.from(
    new Set((Array.isArray(b.recipientKeys) ? b.recipientKeys : []).map((k) => String(k || "").trim()).filter(Boolean))
  );
  const extraEmails = (Array.isArray(b.additionalEmails) ? b.additionalEmails : String(b.additionalEmails || "").split(/[,;\n]+/))
    .map((e) => String(e || "").trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const customNote = String(b.customNote || "").trim();
  const shareContactDetails = Boolean(b.shareContactDetails);

  if (recipientKeys.length === 0 && extraEmails.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Please select at least one seller/company or enter a recipient email address.",
    });
  }

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const tblCheck = await pool.request().query(`
      SELECT
        OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') AS MainTid,
        OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS ProdTid,
        OBJECT_ID('dbo.GlobalTradeCountryPreferences', 'U') AS PrefTid,
        OBJECT_ID('dbo.Potential_Vendor', 'U') AS PvTid
    `);
    const meta = tblCheck.recordset?.[0] || {};
    if (!meta.MainTid) {
      return res.status(404).json({ success: false, message: "GlobalTradeRegistrations table not found." });
    }

    const regRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query("SELECT TOP 1 * FROM dbo.GlobalTradeRegistrations WHERE RegistrationId = @Id");
    const reg = regRes.recordset?.[0];
    if (!reg) {
      return res.status(404).json({ success: false, message: "Global Trade registration not found." });
    }

    let prodRows = [];
    if (meta.ProdTid) {
      const pRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query("SELECT * FROM dbo.GlobalTradeProducts WHERE RegistrationId = @Id ORDER BY ProductId ASC");
      prodRows = (pRes.recordset || []).map((p) => ({
        ...p,
        capacity: parseJsonSafe(p.CapacityJson, {}),
        volumeFrequency: parseJsonSafe(p.VolumeFrequencyJson, {}),
      }));
      if (productIds.length > 0) {
        prodRows = prodRows.filter((p) => productIds.includes(p.ProductId));
      }
    }

    if (prodRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one product to send.",
      });
    }

    let prefRows = [];
    if (meta.PrefTid) {
      const cRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query("SELECT PreferredCountry, TradeAgreementGroup FROM dbo.GlobalTradeCountryPreferences WHERE RegistrationId = @Id");
      prefRows = cRes.recordset || [];
    }

    const preferredJson = parseJsonSafe(reg.PreferredCountriesJson, []);
    const enteredCountries = Array.from(
      new Set([
        ...(Array.isArray(b.targetCountries) && b.targetCountries.length > 0 ? b.targetCountries : []),
        ...(Array.isArray(preferredJson) ? preferredJson : []),
        ...prefRows.map((p) => p.PreferredCountry),
      ].map((c) => String(c || "").trim()).filter(Boolean))
    );

    const gtcTargetIds = recipientKeys
      .filter((k) => k.startsWith("gtc:"))
      .map((k) => parseInt(k.slice(4), 10))
      .filter((n) => n > 0);
    const pvTargetIds = recipientKeys
      .filter((k) => k.startsWith("pv:"))
      .map((k) => parseInt(k.slice(3), 10))
      .filter((n) => n > 0);

    const recipients = [];
    const seen = new Set();

    if (gtcTargetIds.length > 0) {
      const gReq = pool.request();
      const ph = gtcTargetIds.map((v, idx) => {
        gReq.input(`GId${idx}`, sql.Int, v);
        return `@GId${idx}`;
      });
      const gRes = await gReq.query(
        `SELECT RegistrationId, CompanyLegalName, CompanyEmail, CountryOfRegistration FROM dbo.GlobalTradeRegistrations WHERE RegistrationId IN (${ph.join(", ")})`
      );
      for (const r of gRes.recordset || []) {
        const em = String(r.CompanyEmail || "").trim().toLowerCase();
        if (em && !seen.has(em)) {
          seen.add(em);
          recipients.push({
            email: em,
            companyName: r.CompanyLegalName || "Partner",
            country: r.CountryOfRegistration || "",
          });
        }
      }
    }

    if (pvTargetIds.length > 0 && meta.PvTid) {
      const pvReq = pool.request();
      const ph = pvTargetIds.map((v, idx) => {
        pvReq.input(`PId${idx}`, sql.Int, v);
        return `@PId${idx}`;
      });
      const pvRes = await pvReq.query(
        `SELECT * FROM [dbo].[Potential_Vendor] WHERE Id IN (${ph.join(", ")})`
      );
      for (const pv of pvRes.recordset || []) {
        const em = String(pv.Email || "").trim().toLowerCase();
        if (em && !seen.has(em)) {
          seen.add(em);
          recipients.push({
            email: em,
            companyName: pv.Company_Name || pv.Contact_Person || "Partner",
            country: pv.Country || "",
          });
        }
      }
    }

    for (const em of extraEmails) {
      if (!seen.has(em)) {
        seen.add(em);
        recipients.push({
          email: em,
          companyName: "Valued Trade Partner",
          country: enteredCountries[0] || "",
        });
      }
    }

    if (recipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid recipient email addresses found.",
      });
    }

    const commercial = parseJsonSafe(reg.CommercialTermsJson, {});
    const productRowsHtml = prodRows
      .map((p) => {
        const uom = p.volumeFrequency?.uom || "";
        const cap = p.capacity?.monthlyCapacity ? `${p.capacity.monthlyCapacity} ${uom}` : "-";
        const moq = p.capacity?.moq ? `${p.capacity.moq} ${uom}` : "-";
        return `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;"><strong>${escapeHtml(p.ProductName)}</strong>${p.ModelGrade ? `<br/><span style="font-size:11.5px;color:#64748b;">${escapeHtml(p.ModelGrade)}</span>` : ""}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.ProductCategory || "-")}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${escapeHtml(p.HsCode || "-")}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Cap: ${escapeHtml(cap)}<br/>MOQ: ${escapeHtml(moq)}</td>
        </tr>`;
      })
      .join("");

    const contactBannerHtml = shareContactDetails
      ? `<div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:8px;padding:10px 14px;font-size:12.5px;color:#0f2a47;margin-bottom:16px;">
          <strong>Partner Contact:</strong> ${escapeHtml(reg.CompanyLegalName)} &bull; ${escapeHtml(reg.CompanyEmail)} &bull; ${escapeHtml(reg.ContactNumber)}
        </div>`
      : `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:10px 14px;font-size:12.5px;color:#9a3412;margin-bottom:16px;">
          <strong>Synergy5M Trade Coordination:</strong> Partner contact details remain protected under intermediary confidentiality. Reply to <strong>${escapeHtml(process.env.SALES_EMAIL || "sales@synergy5m.com")}</strong> referencing <strong>${escapeHtml(reg.ReferenceId)}</strong> with your offer or interest.
        </div>`;

    const agreementTags = Array.from(
      new Set(prefRows.map((p) => p.TradeAgreementGroup).filter(Boolean))
    );

    const ftaDetailsInput = Array.isArray(b.ftaDetails) ? b.ftaDetails : [];
    const ftaByProductId = new Map();
    for (const fd of ftaDetailsInput) {
      if (fd && fd.productId !== undefined && fd.productId !== null) {
        ftaByProductId.set(Number(fd.productId), fd);
      }
    }

    let dbTariffRows = [];
    const ftaTblRes = await pool.request().query(`SELECT OBJECT_ID('dbo.GlobalTradeFtaTariffs', 'U') AS FtaTid`);
    if (ftaTblRes.recordset?.[0]?.FtaTid) {
      const hsPrefixes = Array.from(
        new Set(
          prodRows
            .map((p) => normalizeHsDigits(p.HsCode).slice(0, 6))
            .filter((code) => code.length >= 4)
        )
      );
      if (hsPrefixes.length > 0) {
        const tReq = pool.request();
        const hsConds = hsPrefixes.map((code, idx) => {
          tReq.input(`Hs${idx}`, sql.NVarChar(20), `${code}%`);
          return `HsCode LIKE @Hs${idx}`;
        });
        const tRes = await tReq.query(`
          SELECT * FROM dbo.GlobalTradeFtaTariffs
          WHERE IsActive = 1 AND (${hsConds.join(" OR ")})
          ORDER BY TariffId DESC
        `);
        dbTariffRows = tRes.recordset || [];
      }
    }

    const findMatchingDbTariff = (product, recCountry) => {
      const pHs8 = normalizeHsDigits(product.NationalTariffCode);
      const pHs6 = normalizeHsDigits(product.HsCode).slice(0, 6);
      const ctrySet = expandCountryAliasSet(
        recCountry ? [recCountry] : enteredCountries.length > 0 ? enteredCountries : []
      );
      return dbTariffRows.find((tr) => {
        const trHs = normalizeHsDigits(tr.HsCode);
        const hsMatch = (pHs8 && trHs === pHs8) || (pHs6 && trHs.slice(0, 6) === pHs6);
        if (!hsMatch) return false;
        if (ctrySet.size === 0) return true;
        return matchesAnyTargetCountry(tr.ImportCountry, ctrySet);
      }) || null;
    };

    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";
    const emailTasks = [];

    for (const rec of recipients) {
      const ftaRowsHtml = prodRows
        .map((p) => {
          const override = ftaByProductId.get(Number(p.ProductId)) || {};
          const hsCheck = validateHsCodeFormatAndChapter(
            override.hsCode || p.HsCode,
            override.nationalTariffCode || p.NationalTariffCode
          );
          const dbTariff = findMatchingDbTariff(p, rec.country);
          const agreementName = String(
            override.ftaAgreement || (dbTariff && dbTariff.FtaAgreement) || agreementTags.join(", ") || ""
          ).trim();
          const normalPct =
            override.normalDutyPct !== undefined && override.normalDutyPct !== ""
              ? Number(override.normalDutyPct)
              : dbTariff
                ? Number(dbTariff.NormalDutyPct)
                : NaN;
          const ftaPct =
            override.preferentialFtaPct !== undefined && override.preferentialFtaPct !== ""
              ? Number(override.preferentialFtaPct)
              : dbTariff
                ? Number(dbTariff.PreferentialFtaPct)
                : NaN;
          const customsVal = Number(override.customsValue);
          const curr = String(override.currency || commercial.currency || (dbTariff && dbTariff.Currency) || "USD").trim();
          const originRule = String(override.originRule || (dbTariff && dbTariff.OriginRule) || "").trim();
          const hsDesc = String(
            override.hsDescription ||
            (dbTariff && dbTariff.HsDescription) ||
            hsCheck.hsDescription ||
            hsCheck.headingDescription ||
            hsCheck.chapterTitle ||
            ""
          ).trim();

          const calc = calculateFtaAmounts({
            customsValue: customsVal,
            normalDutyPct: Number.isFinite(normalPct) ? normalPct : "",
            preferentialFtaPct: Number.isFinite(ftaPct) ? ftaPct : "",
          });

          const hasRates = Number.isFinite(normalPct) && Number.isFinite(ftaPct);
          if (!hsCheck.chapterTitle && !hasRates && !agreementName && !calc.hasCalculatedAmounts) {
            return "";
          }

          return `<tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">
              <strong>${escapeHtml(p.ProductName)}</strong><br/>
              <span style="font-family:monospace;font-size:11.5px;color:#0f2a47;">HS ${escapeHtml(hsCheck.normalizedHs6 || p.HsCode || "-")}</span>
              <span style="display:inline-block;margin-left:4px;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:${hsCheck.isValid ? "#ecfdf5;color:#065f46" : "#fef2f2;color:#991b1b"};">
                ${hsCheck.isValid ? `Valid Ch.${escapeHtml(hsCheck.chapter)}` : "Check HS"}
              </span>
              ${hsDesc ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(hsDesc)}</div>` : ""}
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">
              ${escapeHtml(agreementName || "Standard / To Verify")}
              ${originRule ? `<div style="font-size:11px;color:#475569;margin-top:2px;">Rule: ${escapeHtml(originRule)}</div>` : ""}
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">
              ${hasRates ? `Normal: <strong>${normalPct}%</strong><br/>FTA: <strong style="color:#0e7c86;">${ftaPct}%</strong>` : "On Schedule / Verifiable"}
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">
              ${calc.hasCalculatedAmounts
              ? `Value: ${escapeHtml(curr)} ${customsVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}<br/>
                     Normal Duty: ${escapeHtml(curr)} ${calc.normalDutyAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}<br/>
                     FTA Duty: ${escapeHtml(curr)} ${calc.ftaDutyAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}<br/>
                     <strong style="color:#065f46;">FTA Benefit / Savings: ${escapeHtml(curr)} ${calc.ftaSavingsAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong>`
              : hasRates
                ? `Reduction: <strong>${Number((normalPct - ftaPct).toFixed(2))}% pts</strong>`
                : "-"
            }
            </td>
          </tr>`;
        })
        .filter(Boolean)
        .join("");

      const ftaSectionHtml = ftaRowsHtml
        ? `<div style="margin-bottom:14px;">
            <div style="font-size:12.5px;font-weight:700;color:#062f63;margin-bottom:6px;text-transform:uppercase;">
              HSN Verification &amp; FTA Customs Duty Benefit Estimate
            </div>
            <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #bfdbfe;font-size:12px;text-align:left;background:#f8fbff;">
              <thead>
                <tr style="background:#eff6ff;color:#062f63;">
                  <th style="padding:7px 10px;border-bottom:1px solid #bfdbfe;">Product &amp; Verified HS</th>
                  <th style="padding:7px 10px;border-bottom:1px solid #bfdbfe;">FTA Agreement &amp; Origin</th>
                  <th style="padding:7px 10px;border-bottom:1px solid #bfdbfe;">Duty Rates</th>
                  <th style="padding:7px 10px;border-bottom:1px solid #bfdbfe;">Described FTA Amount</th>
                </tr>
              </thead>
              <tbody>${ftaRowsHtml}</tbody>
            </table>
            <div style="font-size:11px;color:#64748b;margin-top:4px;">
              Note: FTA preferential rates and estimated duty savings are indicative and subject to product Rules of Origin, valid Certificate of Origin, and importing Customs assessment.
            </div>
          </div>`
        : "";
      const mailHtml = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;">
  <table width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;background:#f8fafc;">
    <tr>
      <td align="center">
        <table width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#062f63 0%,#0e7c86 100%);padding:20px 26px;border-bottom:4px solid #f45b18;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;color:#99f6e4;text-transform:uppercase;letter-spacing:0.08em;">
                Synergy5M Global Trade Connect &bull; Ref ${escapeHtml(reg.ReferenceId)}
              </div>
              <h2 style="margin:6px 0 0;font-size:19px;">International Product Opportunity (${escapeHtml(reg.CountryOfRegistration)} &rarr; ${escapeHtml(rec.country || enteredCountries.join(", ") || "Target Market")})</h2>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 26px;">
              <p style="margin:0 0 12px;font-size:14.5px;color:#0f172a;">
                Dear Team at <strong>${escapeHtml(rec.companyName)}</strong>,
              </p>
              <p style="margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#334155;">
                We are sharing verified product details from a registered <strong>${escapeHtml(reg.CountryOfRegistration)}</strong> trade partner (${escapeHtml(reg.BusinessCategories)}) targeting your country / FTA corridor (${escapeHtml(enteredCountries.join(", ") || rec.country || "International")}):
              </p>
              ${customNote
          ? `<div style="background:#f0fdfa;border-left:4px solid #0e7c86;border-radius:6px;padding:10px 14px;font-size:13.5px;color:#0f2a47;margin-bottom:14px;">${escapeHtml(customNote).replace(/\r?\n/g, "<br/>")}</div>`
          : ""
        }
              <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;font-size:12.5px;text-align:left;margin-bottom:14px;">
                <thead>
                  <tr style="background:#f8fafc;color:#475569;">
                    <th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Product / Grade</th>
                    <th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Category</th>
                    <th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">HS Code</th>
                    <th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Capacity / MOQ</th>
                  </tr>
                </thead>
                <tbody>${productRowsHtml}</tbody>
              </table>
              <p style="margin:0 0 14px;font-size:12.5px;color:#334155;">
                <strong>Commercial Preferences:</strong> Currency ${escapeHtml(commercial.currency || "USD")} &bull;
                Incoterms: ${escapeHtml((commercial.incoterms || []).join(", ") || "Negotiable")} &bull;
                Payment Terms: ${escapeHtml((commercial.paymentTerms || []).join(", ") || "Negotiable")}
                ${agreementTags.length > 0 ? `<br/><strong>FTA Groups:</strong> ${escapeHtml(agreementTags.join(", "))}` : ""}
              </p>
              ${ftaSectionHtml}
              ${contactBannerHtml}
              <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">
                Best regards,<br/>
                <strong style="color:#062f63;">Synergy5M Global Trade Desk</strong><br/>
                <a href="mailto:${escapeHtml(salesEmail)}" style="color:#0e7c86;text-decoration:none;">${escapeHtml(salesEmail)}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        emailTasks.push({
          mailOptions: {
            from: `"Synergy5M Global Trade Connect" <${process.env.SMTP_USER}>`,
            to: rec.email,
            cc: salesEmail,
            replyTo: salesEmail,
            subject: `Global Trade Connect Product Opportunity [${reg.ReferenceId}]: ${prodRows.map((p) => p.ProductName).join(", ").slice(0, 80)}`,
            html: mailHtml,
          },
        });
      }
    }

    if (emailTasks.length > 0) {
      dispatchEmailTasksInBackground(emailTasks);
    }

    return res.json({
      success: true,
      sentCount: recipients.length,
      emailDispatched: emailTasks.length > 0,
      message: `Product details ${emailTasks.length > 0 ? "dispatched" : "prepared (SMTP not configured)"} to ${recipients.length} seller/counterparty email(s).`,
    });
  } catch (err) {
    console.error("Error sending Global Trade product details:", err.message);
    return res.status(500).json({ success: false, message: "Failed to send product details." });
  }
});

// Live WCO HS Code / Name Search Endpoint for Dropdown Autocomplete
app.get("/api/admin/global-trade-connect/search-hs", verifyAdminToken, (req, res) => {
  const q = String(req.query.q || "").trim();
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 50);
  const results = searchWcoHsNomenclature(q, limit);
  return res.json({
    success: true,
    results,
  });
});

// Validate Product HSN Codes + Look up Official FTA Tariff Schedule Rows
app.post("/api/admin/global-trade-connect/validate-hsn-fta", verifyAdminToken, async (req, res) => {
  try {
    const b = req.body || {};
    const productsInput = Array.isArray(b.products) ? b.products : [];
    const targetCountries = Array.isArray(b.targetCountries)
      ? b.targetCountries.map((c) => String(c || "").trim()).filter(Boolean)
      : [];
    const exportCountry = String(b.exportCountry || "India").trim();

    const pool = await poolPromise;
    let tariffTableExists = false;
    let tariffRows = [];

    if (pool) {
      const tblRes = await pool
        .request()
        .query("SELECT OBJECT_ID('dbo.GlobalTradeFtaTariffs', 'U') AS FtaTid");
      tariffTableExists = Boolean(tblRes.recordset?.[0]?.FtaTid);

      if (tariffTableExists) {
        const hsPrefixes = Array.from(
          new Set(
            productsInput
              .map((p) => normalizeHsDigits(p.hsCode || p.HsCode).slice(0, 6))
              .filter((code) => code.length >= 4)
          )
        );
        if (hsPrefixes.length > 0) {
          const tReq = pool.request();
          const hsConds = hsPrefixes.map((code, idx) => {
            tReq.input(`Hs${idx}`, sql.NVarChar(20), `${code}%`);
            return `HsCode LIKE @Hs${idx}`;
          });
          const tRes = await tReq.query(`
            SELECT * FROM dbo.GlobalTradeFtaTariffs
            WHERE IsActive = 1 AND (${hsConds.join(" OR ")})
            ORDER BY TariffId DESC
          `);
          tariffRows = tRes.recordset || [];
        }
      }
    }

    const ctrySet = expandCountryAliasSet(targetCountries);
    const expSet = expandCountryAliasSet(exportCountry ? [exportCountry] : []);

    const results = productsInput.map((p) => {
      const validation = validateHsCodeFormatAndChapter(
        p.hsCode || p.HsCode,
        p.nationalTariffCode || p.NationalTariffCode,
        {
          productName: p.productName || p.ProductName || "",
          productCategory: p.productCategory || p.ProductCategory || "",
        }
      );
      const pHs6 = validation.normalizedHs6;
      const pHs8 = validation.normalizedHs8;

      const matchedTariffs = tariffRows.filter((tr) => {
        const trHs = normalizeHsDigits(tr.HsCode);
        const hsMatch = (pHs8 && trHs === pHs8) || (pHs6 && trHs.slice(0, 6) === pHs6);
        if (!hsMatch) return false;
        const expMatch = expSet.size === 0 || matchesAnyTargetCountry(tr.ExportCountry, expSet);
        const impMatch = ctrySet.size === 0 || matchesAnyTargetCountry(tr.ImportCountry, ctrySet);
        return expMatch && impMatch;
      });

      const suggestedCorridor =
        targetCountries
          .map((tc) => resolveBilateralFtaAgreement(exportCountry, tc))
          .find((c) => c.ftaAgreement) || null;

      return {
        productId: p.productId || p.ProductId || null,
        productName: p.productName || p.ProductName || "",
        validation,
        matchedTariffs,
        suggestedCorridor,
      };
    });

    return res.json({
      success: true,
      tariffTableExists,
      results,
    });
  } catch (err) {
    console.error("Error validating HSN & FTA tariffs:", err.message);
    return res.status(500).json({ success: false, message: "Failed to validate HSN codes." });
  }
});

// Correct / Save Updated HSN Code on a Registered Global Trade Product
app.patch("/api/admin/global-trade-products/:productId/hsn", verifyAdminToken, async (req, res) => {
  const productId = parseInt(req.params.productId, 10);
  if (!productId || Number.isNaN(productId) || productId <= 0) {
    return res.status(400).json({ success: false, message: "Valid ProductId is required." });
  }

  const hsDigits = normalizeHsDigits(req.body?.hsCode);
  const natDigits = normalizeHsDigits(req.body?.nationalTariffCode);

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const tblRes = await pool
      .request()
      .query("SELECT OBJECT_ID('dbo.GlobalTradeProducts', 'U') AS ProdTid");
    if (!tblRes.recordset?.[0]?.ProdTid) {
      return res.status(404).json({ success: false, message: "GlobalTradeProducts table not found." });
    }

    const existingRes = await pool
      .request()
      .input("ProductId", sql.Int, productId)
      .query("SELECT TOP 1 ProductId, ProductName, ProductCategory FROM dbo.GlobalTradeProducts WHERE ProductId = @ProductId");
    const existingProd = existingRes.recordset?.[0];
    if (!existingProd) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    const validation = validateHsCodeFormatAndChapter(hsDigits, natDigits, {
      productName: existingProd.ProductName,
      productCategory: existingProd.ProductCategory,
    });

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: validation.issues[0] || "Invalid HS Code.",
        validation,
      });
    }

    await pool
      .request()
      .input("ProductId", sql.Int, productId)
      .input("HsCode", sql.NVarChar(20), validation.normalizedHs6)
      .input("NationalTariffCode", sql.NVarChar(30), validation.normalizedHs8 || null)
      .query(`
        UPDATE dbo.GlobalTradeProducts
        SET HsCode = @HsCode,
            NationalTariffCode = COALESCE(@NationalTariffCode, NationalTariffCode)
        WHERE ProductId = @ProductId
      `);

    return res.json({
      success: true,
      hsCode: validation.normalizedHs6,
      nationalTariffCode: validation.normalizedHs8,
      validation,
      message: `HS Code updated to ${validation.normalizedHs6} (${validation.hsDescription || validation.chapterTitle}).`,
    });
  } catch (err) {
    console.error("Error updating GlobalTradeProducts HS code:", err.message);
    return res.status(500).json({ success: false, message: "Failed to update HS Code." });
  }
});

// Connector Status & Live Official API Auto-Fetch for GlobalTradeFtaTariffs
app.get("/api/admin/global-trade-fta-tariffs/connectors", verifyAdminToken, (req, res) => {
  return res.json({
    success: true,
    connectors: getConnectorStatus(),
  });
});

async function getFtaTariffSchemaFlags(pool) {
  const res = await pool.request().query(`
    SELECT
      OBJECT_ID('dbo.GlobalTradeFtaTariffs', 'U') AS FtaTid,
      COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'EffectiveFrom') AS HasExtendedCols,
      COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'VerificationStatus') AS HasVerificationCols,
      COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'CountryOfOrigin') AS HasAuditCols,
      COL_LENGTH('dbo.GlobalTradeFtaTariffs', 'NationalTariffCode') AS HasAnnexCols,
      COLUMNPROPERTY(OBJECT_ID('dbo.GlobalTradeFtaTariffs'), 'NormalDutyPct', 'AllowsNull') AS DutyColsNullable
  `);
  const row = res.recordset?.[0] || {};
  return {
    tableExists: Boolean(row.FtaTid),
    hasExtendedCols: Boolean(row.HasExtendedCols),
    hasVerificationCols: Boolean(row.HasVerificationCols),
    hasAuditCols: Boolean(row.HasAuditCols),
    hasAnnexCols: Boolean(row.HasAnnexCols),
    dutyColsNullable: Number(row.DutyColsNullable) === 1,
  };
}

function toIsoDateOnly(val) {
  if (!val) return "";
  const str = val instanceof Date ? val.toISOString() : String(val);
  const m = str.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : "";
}

app.get("/api/admin/global-trade-fta-tariffs/auto-fetch", verifyAdminToken, async (req, res) => {
  const hsCode = String(req.query.hsCode || "").trim();
  const importCountry = String(req.query.importCountry || "").trim();
  const exportCountry = String(req.query.exportCountry || "India").trim();
  const countryOfOrigin = String(req.query.countryOfOrigin || exportCountry || "India").trim();
  const asOfDate = toIsoDateOnly(req.query.asOfDate) || new Date().toISOString().slice(0, 10);

  if (!hsCode) {
    return res.status(400).json({ success: false, message: "HS Code is required for auto-fetch." });
  }

  try {
    // 1. Check if already stored in dbo.GlobalTradeFtaTariffs for this HS + Export/Origin/Import corridor & effective date
    const pool = await poolPromise;
    const normHs = normalizeHsDigits(hsCode);
    const expCanon = canonicalizeTradeCountry(exportCountry);
    const originCanon = canonicalizeTradeCountry(countryOfOrigin);
    const impCanon = canonicalizeTradeCountry(importCountry);

    if (pool && normHs.length >= 6 && impCanon) {
      const schemaFlags = await getFtaTariffSchemaFlags(pool);
      if (schemaFlags.tableExists) {
        const dbRes = await pool
          .request()
          .input("HsPrefix", sql.NVarChar(20), `${normHs.slice(0, 6)}%`)
          .query(`
            SELECT * FROM dbo.GlobalTradeFtaTariffs
            WHERE IsActive = 1 AND HsCode LIKE @HsPrefix
            ORDER BY CASE WHEN LEN(HsCode) >= 8 THEN 0 ELSE 1 END, TariffId DESC
          `);
        const expSet = expandCountryAliasSet(expCanon ? [expCanon] : []);
        const originSet = expandCountryAliasSet(originCanon ? [originCanon] : []);
        const impSet = expandCountryAliasSet([impCanon]);
        const dbMatch = (dbRes.recordset || []).find((row) => {
          const corridorOk =
            matchesAnyTargetCountry(row.ImportCountry, impSet) &&
            (expSet.size === 0 || matchesAnyTargetCountry(row.ExportCountry, expSet));
          if (!corridorOk) return false;
          if (row.CountryOfOrigin && originSet.size > 0 && !matchesAnyTargetCountry(row.CountryOfOrigin, originSet)) {
            return false;
          }
          const effFrom = toIsoDateOnly(row.EffectiveFrom);
          const effTo = toIsoDateOnly(row.EffectiveTo);
          if (effFrom && asOfDate < effFrom) return false;
          if (effTo && asOfDate > effTo) return false;
          return true;
        });
        if (dbMatch) {
          const hsVal = validateHsCodeFormatAndChapter(hsCode);
          const dbNormal =
            dbMatch.NormalDutyPct !== null && dbMatch.NormalDutyPct !== undefined
              ? Number(dbMatch.NormalDutyPct)
              : null;
          const dbPrefExplicit =
            dbMatch.PreferentialFtaPct !== null && dbMatch.PreferentialFtaPct !== undefined
              ? Number(dbMatch.PreferentialFtaPct)
              : null;
          const corridorMeta = resolveBilateralFtaAgreement(dbMatch.ExportCountry, dbMatch.ImportCountry);
          const stagingCalc = calculateStagedPreferentialRate({
            baseMfnRate: dbNormal,
            stagingCategory: dbMatch.TariffCategory,
            agreementEifDate: corridorMeta.agreementEifDate || toIsoDateOnly(dbMatch.EffectiveFrom) || "2022-05-01",
            expectedImportDate: asOfDate,
            explicitPreferentialRate: dbPrefExplicit,
          });
          const resolvedPref = dbPrefExplicit !== null ? dbPrefExplicit : stagingCalc.preferentialRate;
          const resolvedStatus =
            dbNormal === null && !dbMatch.SpecificDutyText
              ? "Pending Verification"
              : dbMatch.VerificationStatus || "Pending Verification";

          return res.json({
            success: true,
            validation: hsVal,
            data: {
              hsCode: dbMatch.HsCode,
              nationalTariffCode: dbMatch.NationalTariffCode || (normalizeHsDigits(dbMatch.HsCode).length >= 8 ? dbMatch.HsCode : ""),
              hsDescription: dbMatch.HsDescription || hsVal.hsDescription || hsVal.chapterTitle || "",
              hsClassificationSource: "WCO HS 2022 Nomenclature (Classification Only)",
              exportCountry: dbMatch.ExportCountry,
              countryOfOrigin: dbMatch.CountryOfOrigin || countryOfOrigin || dbMatch.ExportCountry,
              importCountry: dbMatch.ImportCountry,
              ftaAgreement: dbMatch.FtaAgreement,
              agreementStatus: dbMatch.AgreementStatus || corridorMeta.agreementStatus || "Database Schedule",
              normalDutyPct: dbNormal,
              preferentialFtaPct: resolvedPref,
              dutyCalculationType: dbMatch.DutyCalculationType || "Ad Valorem (%)",
              specificDutyText: dbMatch.SpecificDutyText || "",
              additionalDutiesPct:
                dbMatch.AdditionalDutiesPct !== null && dbMatch.AdditionalDutiesPct !== undefined
                  ? Number(dbMatch.AdditionalDutiesPct)
                  : null,
              importVatPct:
                dbMatch.ImportVatPct !== null && dbMatch.ImportVatPct !== undefined
                  ? Number(dbMatch.ImportVatPct)
                  : null,
              tariffCategory: dbMatch.TariffCategory || "",
              stagingCalculation: stagingCalc,
              effectiveFrom: toIsoDateOnly(dbMatch.EffectiveFrom),
              effectiveTo: toIsoDateOnly(dbMatch.EffectiveTo),
              originRule: dbMatch.OriginRule || corridorMeta.originRule || "",
              cooRequirements: dbMatch.CooRequirements || corridorMeta.cooRequirements || "",
              sourceReference: dbMatch.SourceReference || corridorMeta.sourceReference || "Saved dbo.GlobalTradeFtaTariffs",
              sourceAgency: dbMatch.SourceAgency || corridorMeta.sourceAgency || dbMatch.SourceName || "Saved Database Schedule",
              sourceName: dbMatch.SourceName || "Saved Database Schedule",
              sourceUrl: dbMatch.SourceURL || corridorMeta.sourceUrl || "",
              tariffVersion: dbMatch.TariffVersion || "Database Schedule",
              notificationRef: dbMatch.NotificationRef || "",
              retrievedDate: dbMatch.RetrievedDate || new Date().toISOString(),
              verificationStatus: resolvedStatus,
              approvedBy: dbMatch.ApprovedBy || "",
              approvedAt: dbMatch.ApprovedAt || null,
              matchedCommodities: [],
              stageDiagnostics: {
                hsClassification: { status: "ok", agency: "WCO HS 2022", detail: `HS ${dbMatch.HsCode}` },
                agreementMatching: { status: "ok", agreement: dbMatch.FtaAgreement, detail: dbMatch.AgreementStatus || "Matched in DB" },
                tariffCodeMapping: { status: dbMatch.NationalTariffCode ? "ok" : "pending", hsCode: dbMatch.HsCode, nationalTariffCode: dbMatch.NationalTariffCode || "" },
                tariffLookup: { status: dbNormal !== null ? "ok" : "unavailable", sourceAgency: dbMatch.SourceAgency || dbMatch.SourceName || "Database", sourceUrl: dbMatch.SourceURL || "" },
                rulesOfOriginLookup: { status: dbMatch.OriginRule ? "ok" : "pending", detail: dbMatch.OriginRule || "" },
              },
              apiUsed: "Saved Database Schedule",
              note: `Loaded active tariff rate as of ${asOfDate} (${dbMatch.FtaAgreement}: Normal ${dbNormal !== null ? `${dbNormal}%` : dbMatch.SpecificDutyText || "Pending"
                } vs FTA ${resolvedPref !== null ? `${resolvedPref}%` : "Pending"}${stagingCalc.stagingApplied ? ` — ${stagingCalc.reason}` : ""}).`,
            },
          });
        }
      }
    }

    // 2. Resolve bilateral India FTA corridor + WCO HS + USITC / GOV.UK / EU TARIC / optional WTO API
    const result = await autoFetchOfficialTariff({
      hsCode,
      importCountry,
      exportCountry,
      countryOfOrigin,
      asOfDate,
    });
    // console.info("[FTA_LOOKUP]", {
    //   hsCode,
    //   exportCountry,
    //   importCountry,
    //   asOfDate,
    //   ok: result.ok,
    //   sourceName: result.data?.sourceName || "none",
    //   verificationStatus: result.data?.verificationStatus || "Not Available",
    // });
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        message: result.message || "Invalid HS Code.",
        validation: result.validation,
      });
    }
    return res.json({
      success: true,
      validation: result.validation,
      data: result.data,
    });
  } catch (err) {
    console.error("Error auto-fetching official tariff:", err.message);
    return res.status(500).json({ success: false, message: "Failed to auto-fetch tariff data." });
  }
});

// Evaluate Rules of Origin Eligibility + Detailed FTA Duty & Landed Cost Calculator
app.post("/api/admin/global-trade-fta-tariffs/evaluate", verifyAdminToken, (req, res) => {
  const b = req.body || {};
  const originResult = assessRulesOfOrigin(b.origin || {});
  const calcResult = calculateDetailedLandedCost(b.calculator || {});
  return res.json({
    success: true,
    originAssessment: originResult,
    dutyCalculation: calcResult,
  });
});

// Bulk Import Excel / CSV FTA Tariff Rows into dbo.GlobalTradeFtaTariffs
app.post("/api/admin/global-trade-fta-tariffs/bulk-import", verifyAdminToken, async (req, res) => {
  const rowsInput = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rowsInput.length === 0) {
    return res.status(400).json({ success: false, message: "No rows provided for import." });
  }
  if (rowsInput.length > 500) {
    return res.status(400).json({ success: false, message: "Please import up to 500 rows per batch." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const schemaFlags = await getFtaTariffSchemaFlags(pool);
    if (!schemaFlags.tableExists) {
      return res.status(400).json({
        success: false,
        tableMissing: true,
        message: "Table dbo.GlobalTradeFtaTariffs does not exist yet. Run sql/global_trade_fta_tariffs.sql manually.",
      });
    }

    const validRows = [];
    const errors = [];

    rowsInput.forEach((raw, idx) => {
      const rowNum = idx + 1;
      const hsRaw = normalizeHsDigits(raw.hsCode);
      const natRaw = normalizeHsDigits(raw.nationalTariffCode);
      const hsVal = validateHsCodeFormatAndChapter(hsRaw || natRaw);
      const agreement = String(raw.ftaAgreement || "").trim();
      const exportCountry = String(raw.exportCountry || "India").trim() || "India";
      const importCountry = String(raw.importCountry || "").trim();

      const hasNormal = raw.normalDutyPct !== "" && raw.normalDutyPct !== null && raw.normalDutyPct !== undefined;
      const hasFta = raw.preferentialFtaPct !== "" && raw.preferentialFtaPct !== null && raw.preferentialFtaPct !== undefined;
      const normalPct = hasNormal ? Number(raw.normalDutyPct) : null;
      let ftaPct = hasFta ? Number(raw.preferentialFtaPct) : null;

      if (!hsVal.isValid) {
        errors.push({ row: rowNum, hsCode: hsRaw, reason: hsVal.issues[0] || "Invalid HS Code" });
        return;
      }
      if (!agreement || !importCountry) {
        errors.push({ row: rowNum, hsCode: hsRaw, reason: "Missing FTA Agreement or Import Country" });
        return;
      }
      if (hasNormal && (!Number.isFinite(normalPct) || normalPct < 0)) {
        errors.push({ row: rowNum, hsCode: hsRaw, reason: "Normal Duty % must be a valid number >= 0 (or leave empty for Pending Verification)" });
        return;
      }
      if (hasFta && (!Number.isFinite(ftaPct) || ftaPct < 0)) {
        errors.push({ row: rowNum, hsCode: hsRaw, reason: "Preferential FTA % must be a valid number >= 0 (or leave empty to stage/pend)" });
        return;
      }

      const stagingCategory = String(raw.tariffCategory || raw.stagingCategory || "").trim() || null;
      const corridorMeta = resolveBilateralFtaAgreement(exportCountry, importCountry);
      if (normalPct !== null && ftaPct === null && stagingCategory) {
        const staged = calculateStagedPreferentialRate({
          baseMfnRate: normalPct,
          stagingCategory,
          agreementEifDate: corridorMeta.agreementEifDate || toIsoDateOnly(raw.effectiveFrom) || "2022-05-01",
          expectedImportDate: toIsoDateOnly(raw.asOfDate) || new Date().toISOString().slice(0, 10),
        });
        ftaPct = staged.preferentialRate;
      }

      if ((normalPct === null || ftaPct === null) && !schemaFlags.dutyColsNullable) {
        errors.push({
          row: rowNum,
          hsCode: hsRaw,
          reason: "Missing Normal/Preferential Duty % (apply nullable sql/global_trade_fta_tariffs.sql update or supply numeric rates)",
        });
        return;
      }

      const hasVerifiedRates = normalPct !== null && ftaPct !== null && Boolean(String(raw.sourceUrl || corridorMeta.sourceUrl || raw.sourceReference || "").trim());
      const rowVerifStatus =
        normalPct === null || ftaPct === null
          ? "Pending Verification"
          : String(raw.verificationStatus || (hasVerifiedRates ? "Verified" : "Pending Verification")).trim();

      validRows.push({
        hsCode: hsRaw || natRaw,
        nationalTariffCode: natRaw || (hsRaw.length >= 8 ? hsRaw : null),
        hsDescription:
          String(raw.hsDescription || hsVal.hsDescription || hsVal.chapterTitle || "").trim() || null,
        ftaAgreement: agreement,
        agreementStatus: String(raw.agreementStatus || corridorMeta.agreementStatus || "").trim() || null,
        exportCountry,
        countryOfOrigin: String(raw.countryOfOrigin || exportCountry).trim() || exportCountry,
        importCountry,
        normalDutyPct: normalPct,
        preferentialFtaPct: ftaPct,
        dutyCalculationType: String(raw.dutyCalculationType || "Ad Valorem (%)").trim() || "Ad Valorem (%)",
        additionalDutiesPct:
          raw.additionalDutiesPct !== "" && raw.additionalDutiesPct !== null && raw.additionalDutiesPct !== undefined && Number.isFinite(Number(raw.additionalDutiesPct))
            ? Number(raw.additionalDutiesPct)
            : null,
        importVatPct:
          raw.importVatPct !== "" && raw.importVatPct !== null && raw.importVatPct !== undefined && Number.isFinite(Number(raw.importVatPct))
            ? Number(raw.importVatPct)
            : null,
        tariffCategory: stagingCategory,
        effectiveFrom: toIsoDateOnly(raw.effectiveFrom) || null,
        effectiveTo: toIsoDateOnly(raw.effectiveTo) || null,
        originRule: String(raw.originRule || corridorMeta.originRule || "").trim() || null,
        cooRequirements: String(raw.cooRequirements || corridorMeta.cooRequirements || "").trim() || null,
        sourceReference: String(raw.sourceReference || corridorMeta.sourceReference || "Excel/CSV Official Schedule Import").trim(),
        sourceAgency: String(raw.sourceAgency || corridorMeta.sourceAgency || "").trim() || null,
        sourceName: String(raw.sourceName || raw.sourceAgency || corridorMeta.sourceAgency || "Excel/CSV Bulk Import").trim(),
        sourceUrl: String(raw.sourceUrl || corridorMeta.sourceUrl || "").trim() || null,
        verificationStatus: rowVerifStatus,
        currency: String(raw.currency || "USD").trim() || "USD",
      });
    });

    if (validRows.length === 0) {
      return res.status(400).json({
        success: false,
        importedCount: 0,
        skippedCount: errors.length,
        errors,
        message: "No valid rows to import. Please fix the reported row errors.",
      });
    }

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      for (const vr of validRows) {
        const reqTx = new sql.Request(tx)
          .input("HsCode", sql.NVarChar(20), vr.hsCode)
          .input("HsDescription", sql.NVarChar(400), vr.hsDescription)
          .input("FtaAgreement", sql.NVarChar(150), vr.ftaAgreement)
          .input("ExportCountry", sql.NVarChar(120), vr.exportCountry)
          .input("ImportCountry", sql.NVarChar(120), vr.importCountry)
          .input("NormalDutyPct", sql.Decimal(8, 2), vr.normalDutyPct)
          .input("PreferentialFtaPct", sql.Decimal(8, 2), vr.preferentialFtaPct)
          .input("OriginRule", sql.NVarChar(300), vr.originRule)
          .input("SourceReference", sql.NVarChar(300), vr.sourceReference)
          .input("Currency", sql.NVarChar(10), vr.currency);

        if (schemaFlags.hasAnnexCols && schemaFlags.hasAuditCols) {
          reqTx
            .input("NationalTariffCode", sql.NVarChar(30), vr.nationalTariffCode)
            .input("AgreementStatus", sql.NVarChar(120), vr.agreementStatus)
            .input("CountryOfOrigin", sql.NVarChar(120), vr.countryOfOrigin)
            .input("DutyCalculationType", sql.NVarChar(40), vr.dutyCalculationType)
            .input("AdditionalDutiesPct", sql.Decimal(8, 2), vr.additionalDutiesPct)
            .input("ImportVatPct", sql.Decimal(8, 2), vr.importVatPct)
            .input("TariffCategory", sql.NVarChar(80), vr.tariffCategory)
            .input("EffectiveFrom", sql.Date, vr.effectiveFrom)
            .input("EffectiveTo", sql.Date, vr.effectiveTo)
            .input("CooRequirements", sql.NVarChar(300), vr.cooRequirements)
            .input("SourceAgency", sql.NVarChar(150), vr.sourceAgency)
            .input("SourceName", sql.NVarChar(120), vr.sourceName)
            .input("SourceURL", sql.NVarChar(500), vr.sourceUrl)
            .input("RetrievedDate", sql.DateTime2, new Date())
            .input("VerificationStatus", sql.NVarChar(60), vr.verificationStatus);
          await reqTx.query(`
            INSERT INTO dbo.GlobalTradeFtaTariffs
              (HsCode, NationalTariffCode, HsDescription, FtaAgreement, AgreementStatus, ExportCountry, CountryOfOrigin, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, CooRequirements, SourceReference, SourceAgency, SourceName, SourceURL, RetrievedDate, VerificationStatus, Currency)
            VALUES
              (@HsCode, @NationalTariffCode, @HsDescription, @FtaAgreement, @AgreementStatus, @ExportCountry, @CountryOfOrigin, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @CooRequirements, @SourceReference, @SourceAgency, @SourceName, @SourceURL, @RetrievedDate, @VerificationStatus, @Currency)
          `);
        } else if (schemaFlags.hasExtendedCols) {
          reqTx
            .input("DutyCalculationType", sql.NVarChar(40), vr.dutyCalculationType)
            .input("AdditionalDutiesPct", sql.Decimal(8, 2), vr.additionalDutiesPct)
            .input("ImportVatPct", sql.Decimal(8, 2), vr.importVatPct)
            .input("TariffCategory", sql.NVarChar(80), vr.tariffCategory)
            .input("EffectiveFrom", sql.Date, vr.effectiveFrom)
            .input("EffectiveTo", sql.Date, vr.effectiveTo);
          await reqTx.query(`
            INSERT INTO dbo.GlobalTradeFtaTariffs
              (HsCode, HsDescription, FtaAgreement, ExportCountry, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, SourceReference, Currency)
            VALUES
              (@HsCode, @HsDescription, @FtaAgreement, @ExportCountry, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @SourceReference, @Currency)
          `);
        } else {
          await reqTx.query(`
            INSERT INTO dbo.GlobalTradeFtaTariffs
              (HsCode, HsDescription, FtaAgreement, ExportCountry, ImportCountry, NormalDutyPct, PreferentialFtaPct, OriginRule, SourceReference, Currency)
            VALUES
              (@HsCode, @HsDescription, @FtaAgreement, @ExportCountry, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @OriginRule, @SourceReference, @Currency)
          `);
        }
      }
      await tx.commit();
    } catch (txErr) {
      await tx.rollback().catch(() => { });
      throw txErr;
    }

    return res.status(201).json({
      success: true,
      importedCount: validRows.length,
      skippedCount: errors.length,
      errors,
      message: `Imported ${validRows.length} FTA tariff schedule row(s)${errors.length > 0 ? ` (${errors.length} invalid row(s) skipped)` : ""}.`,
    });
  } catch (err) {
    console.error("Error bulk importing GlobalTradeFtaTariffs:", err.message);
    return res.status(500).json({ success: false, message: "Failed to bulk import FTA tariff rows." });
  }
});

// Admin CRUD for dbo.GlobalTradeFtaTariffs (HSN & FTA Tariff Schedule Master)
app.get("/api/admin/global-trade-fta-tariffs", verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const tblRes = await pool
      .request()
      .query("SELECT OBJECT_ID('dbo.GlobalTradeFtaTariffs', 'U') AS FtaTid");
    if (!tblRes.recordset?.[0]?.FtaTid) {
      return res.json({ success: true, tableMissing: true, data: [] });
    }

    const search = String(req.query.search || "").trim();
    const request = pool.request();
    let whereSql = "WHERE IsActive = 1";
    if (search) {
      request.input("Search", sql.NVarChar(150), `%${search}%`);
      whereSql += ` AND (HsCode LIKE @Search OR HsDescription LIKE @Search OR FtaAgreement LIKE @Search OR ImportCountry LIKE @Search OR ExportCountry LIKE @Search)`;
    }

    const rowsRes = await request.query(`
      SELECT * FROM dbo.GlobalTradeFtaTariffs
      ${whereSql}
      ORDER BY UpdatedAt DESC, TariffId DESC
    `);

    return res.json({
      success: true,
      tableMissing: false,
      data: rowsRes.recordset || [],
    });
  } catch (err) {
    console.error("Error listing GlobalTradeFtaTariffs:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load FTA tariff records." });
  }
});

app.post("/api/admin/global-trade-fta-tariffs", verifyAdminToken, async (req, res) => {
  const b = req.body || {};
  const hsValidation = validateHsCodeFormatAndChapter(b.hsCode);
  if (!hsValidation.isValid) {
    return res.status(400).json({
      success: false,
      message: hsValidation.issues[0] || "Invalid HS Code.",
      validation: hsValidation,
    });
  }

  const agreement = String(b.ftaAgreement || "").trim();
  const exportCountry = String(b.exportCountry || "India").trim();
  const countryOfOrigin = String(b.countryOfOrigin || exportCountry).trim();
  const importCountry = String(b.importCountry || "").trim();
  const dutyCalcType = String(b.dutyCalculationType || "Ad Valorem (%)").trim() || "Ad Valorem (%)";
  const specificDutyText = String(b.specificDutyText || "").trim();
  const verifStatus = String(b.verificationStatus || "Pending Verification").trim() || "Pending Verification";

  const hasNormalRaw = b.normalDutyPct !== "" && b.normalDutyPct !== null && b.normalDutyPct !== undefined;
  const hasPrefRaw = b.preferentialFtaPct !== "" && b.preferentialFtaPct !== null && b.preferentialFtaPct !== undefined;
  const normalDutyPct = hasNormalRaw ? Number(b.normalDutyPct) : null;
  const preferentialFtaPct = hasPrefRaw ? Number(b.preferentialFtaPct) : null;

  if (!agreement || !importCountry) {
    return res.status(400).json({
      success: false,
      message: "FTA Agreement and Import Country are required.",
    });
  }
  if (hasNormalRaw && !Number.isFinite(normalDutyPct)) {
    return res.status(400).json({ success: false, message: "Normal MFN Duty % must be a valid number." });
  }
  if (hasPrefRaw && !Number.isFinite(preferentialFtaPct)) {
    return res.status(400).json({ success: false, message: "Preferential FTA Duty % must be a valid number." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const schemaFlags = await getFtaTariffSchemaFlags(pool);
    if (!schemaFlags.tableExists) {
      return res.status(400).json({
        success: false,
        tableMissing: true,
        message: "Table dbo.GlobalTradeFtaTariffs does not exist yet. Run sql/global_trade_fta_tariffs.sql manually.",
      });
    }

    if ((normalDutyPct === null || preferentialFtaPct === null) && !schemaFlags.dutyColsNullable) {
      return res.status(400).json({
        success: false,
        message:
          "Normal Duty % and Preferential FTA % cannot be empty until sql/global_trade_fta_tariffs.sql nullable update is applied, or enter numeric duty rates.",
      });
    }

    const reqIns = pool
      .request()
      .input("HsCode", sql.NVarChar(20), normalizeHsDigits(b.hsCode))
      .input("HsDescription", sql.NVarChar(400), String(b.hsDescription || hsValidation.hsDescription || hsValidation.chapterTitle || "").trim() || null)
      .input("FtaAgreement", sql.NVarChar(150), agreement)
      .input("ExportCountry", sql.NVarChar(120), exportCountry)
      .input("ImportCountry", sql.NVarChar(120), importCountry)
      .input("NormalDutyPct", sql.Decimal(8, 2), normalDutyPct)
      .input("PreferentialFtaPct", sql.Decimal(8, 2), preferentialFtaPct)
      .input("OriginRule", sql.NVarChar(300), String(b.originRule || "").trim() || null)
      .input("SourceReference", sql.NVarChar(300), String(b.sourceReference || "").trim() || null)
      .input("Currency", sql.NVarChar(10), String(b.currency || "USD").trim() || "USD");

    const addlNum =
      b.additionalDutiesPct !== "" && b.additionalDutiesPct !== null && b.additionalDutiesPct !== undefined && Number.isFinite(Number(b.additionalDutiesPct))
        ? Number(b.additionalDutiesPct)
        : null;
    const vatNum =
      b.importVatPct !== "" && b.importVatPct !== null && b.importVatPct !== undefined && Number.isFinite(Number(b.importVatPct))
        ? Number(b.importVatPct)
        : null;

    let ins;
    if (schemaFlags.hasAnnexCols && schemaFlags.hasAuditCols) {
      reqIns
        .input("NationalTariffCode", sql.NVarChar(30), String(b.nationalTariffCode || "").trim() || null)
        .input("AgreementStatus", sql.NVarChar(120), String(b.agreementStatus || "").trim() || null)
        .input("CountryOfOrigin", sql.NVarChar(120), countryOfOrigin || null)
        .input("DutyCalculationType", sql.NVarChar(40), dutyCalcType)
        .input("SpecificDutyText", sql.NVarChar(200), specificDutyText || null)
        .input("AdditionalDutiesPct", sql.Decimal(8, 2), addlNum)
        .input("ImportVatPct", sql.Decimal(8, 2), vatNum)
        .input("TariffCategory", sql.NVarChar(80), String(b.tariffCategory || "").trim() || null)
        .input("EffectiveFrom", sql.Date, toIsoDateOnly(b.effectiveFrom) || null)
        .input("EffectiveTo", sql.Date, toIsoDateOnly(b.effectiveTo) || null)
        .input("CooRequirements", sql.NVarChar(300), String(b.cooRequirements || "").trim() || null)
        .input("SourceAgency", sql.NVarChar(150), String(b.sourceAgency || b.sourceName || "").trim() || null)
        .input("SourceName", sql.NVarChar(120), String(b.sourceName || "Admin Manual Entry").trim())
        .input("SourceURL", sql.NVarChar(500), String(b.sourceUrl || "").trim() || null)
        .input("TariffVersion", sql.NVarChar(80), String(b.tariffVersion || "").trim() || null)
        .input("NotificationRef", sql.NVarChar(200), String(b.notificationRef || "").trim() || null)
        .input("RetrievedDate", sql.DateTime2, b.retrievedDate ? new Date(b.retrievedDate) : new Date())
        .input("VerificationStatus", sql.NVarChar(60), verifStatus);
      ins = await reqIns.query(`
        INSERT INTO dbo.GlobalTradeFtaTariffs
          (HsCode, NationalTariffCode, HsDescription, FtaAgreement, AgreementStatus, ExportCountry, CountryOfOrigin, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, SpecificDutyText, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, CooRequirements, SourceReference, SourceAgency, SourceName, SourceURL, TariffVersion, NotificationRef, RetrievedDate, VerificationStatus, Currency)
        OUTPUT INSERTED.*
        VALUES
          (@HsCode, @NationalTariffCode, @HsDescription, @FtaAgreement, @AgreementStatus, @ExportCountry, @CountryOfOrigin, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @SpecificDutyText, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @CooRequirements, @SourceReference, @SourceAgency, @SourceName, @SourceURL, @TariffVersion, @NotificationRef, @RetrievedDate, @VerificationStatus, @Currency)
      `);
    } else if (schemaFlags.hasAuditCols) {
      reqIns
        .input("AgreementStatus", sql.NVarChar(120), String(b.agreementStatus || "").trim() || null)
        .input("CountryOfOrigin", sql.NVarChar(120), countryOfOrigin || null)
        .input("DutyCalculationType", sql.NVarChar(40), dutyCalcType)
        .input("SpecificDutyText", sql.NVarChar(200), specificDutyText || null)
        .input("AdditionalDutiesPct", sql.Decimal(8, 2), addlNum)
        .input("ImportVatPct", sql.Decimal(8, 2), vatNum)
        .input("TariffCategory", sql.NVarChar(80), String(b.tariffCategory || "").trim() || null)
        .input("EffectiveFrom", sql.Date, toIsoDateOnly(b.effectiveFrom) || null)
        .input("EffectiveTo", sql.Date, toIsoDateOnly(b.effectiveTo) || null)
        .input("CooRequirements", sql.NVarChar(300), String(b.cooRequirements || "").trim() || null)
        .input("SourceName", sql.NVarChar(120), String(b.sourceName || "Admin Manual Entry").trim())
        .input("SourceURL", sql.NVarChar(500), String(b.sourceUrl || "").trim() || null)
        .input("TariffVersion", sql.NVarChar(80), String(b.tariffVersion || "").trim() || null)
        .input("NotificationRef", sql.NVarChar(200), String(b.notificationRef || "").trim() || null)
        .input("RetrievedDate", sql.DateTime2, b.retrievedDate ? new Date(b.retrievedDate) : new Date())
        .input("VerificationStatus", sql.NVarChar(60), verifStatus);
      ins = await reqIns.query(`
        INSERT INTO dbo.GlobalTradeFtaTariffs
          (HsCode, HsDescription, FtaAgreement, AgreementStatus, ExportCountry, CountryOfOrigin, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, SpecificDutyText, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, CooRequirements, SourceReference, SourceName, SourceURL, TariffVersion, NotificationRef, RetrievedDate, VerificationStatus, Currency)
        OUTPUT INSERTED.*
        VALUES
          (@HsCode, @HsDescription, @FtaAgreement, @AgreementStatus, @ExportCountry, @CountryOfOrigin, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @SpecificDutyText, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @CooRequirements, @SourceReference, @SourceName, @SourceURL, @TariffVersion, @NotificationRef, @RetrievedDate, @VerificationStatus, @Currency)
      `);
    } else if (schemaFlags.hasVerificationCols) {
      reqIns
        .input("DutyCalculationType", sql.NVarChar(40), dutyCalcType)
        .input("AdditionalDutiesPct", sql.Decimal(8, 2), addlNum)
        .input("ImportVatPct", sql.Decimal(8, 2), vatNum)
        .input("TariffCategory", sql.NVarChar(80), String(b.tariffCategory || "").trim() || null)
        .input("EffectiveFrom", sql.Date, toIsoDateOnly(b.effectiveFrom) || null)
        .input("EffectiveTo", sql.Date, toIsoDateOnly(b.effectiveTo) || null)
        .input("SourceName", sql.NVarChar(120), String(b.sourceName || "Admin Manual Entry").trim())
        .input("SourceURL", sql.NVarChar(500), String(b.sourceUrl || "").trim() || null)
        .input("RetrievedDate", sql.DateTime2, b.retrievedDate ? new Date(b.retrievedDate) : new Date())
        .input("VerificationStatus", sql.NVarChar(60), verifStatus);
      ins = await reqIns.query(`
        INSERT INTO dbo.GlobalTradeFtaTariffs
          (HsCode, HsDescription, FtaAgreement, ExportCountry, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, SourceReference, SourceName, SourceURL, RetrievedDate, VerificationStatus, Currency)
        OUTPUT INSERTED.*
        VALUES
          (@HsCode, @HsDescription, @FtaAgreement, @ExportCountry, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @SourceReference, @SourceName, @SourceURL, @RetrievedDate, @VerificationStatus, @Currency)
      `);
    } else if (schemaFlags.hasExtendedCols) {
      reqIns
        .input("DutyCalculationType", sql.NVarChar(40), String(b.dutyCalculationType || "Ad Valorem (%)").trim() || "Ad Valorem (%)")
        .input("AdditionalDutiesPct", sql.Decimal(8, 2), Number.isFinite(Number(b.additionalDutiesPct)) ? Number(b.additionalDutiesPct) : 0)
        .input("ImportVatPct", sql.Decimal(8, 2), Number.isFinite(Number(b.importVatPct)) ? Number(b.importVatPct) : 0)
        .input("TariffCategory", sql.NVarChar(80), String(b.tariffCategory || "").trim() || null)
        .input("EffectiveFrom", sql.Date, toIsoDateOnly(b.effectiveFrom) || null)
        .input("EffectiveTo", sql.Date, toIsoDateOnly(b.effectiveTo) || null);
      ins = await reqIns.query(`
        INSERT INTO dbo.GlobalTradeFtaTariffs
          (HsCode, HsDescription, FtaAgreement, ExportCountry, ImportCountry, NormalDutyPct, PreferentialFtaPct, DutyCalculationType, AdditionalDutiesPct, ImportVatPct, TariffCategory, EffectiveFrom, EffectiveTo, OriginRule, SourceReference, Currency)
        OUTPUT INSERTED.*
        VALUES
          (@HsCode, @HsDescription, @FtaAgreement, @ExportCountry, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @DutyCalculationType, @AdditionalDutiesPct, @ImportVatPct, @TariffCategory, @EffectiveFrom, @EffectiveTo, @OriginRule, @SourceReference, @Currency)
      `);
    } else {
      ins = await reqIns.query(`
        INSERT INTO dbo.GlobalTradeFtaTariffs
          (HsCode, HsDescription, FtaAgreement, ExportCountry, ImportCountry, NormalDutyPct, PreferentialFtaPct, OriginRule, SourceReference, Currency)
        OUTPUT INSERTED.*
        VALUES
          (@HsCode, @HsDescription, @FtaAgreement, @ExportCountry, @ImportCountry, @NormalDutyPct, @PreferentialFtaPct, @OriginRule, @SourceReference, @Currency)
      `);
    }

    return res.status(201).json({
      success: true,
      data: ins.recordset?.[0] || null,
      validation: hsValidation,
      message: "FTA tariff rate saved successfully.",
    });
  } catch (err) {
    console.error("Error saving GlobalTradeFtaTariffs row:", err.message);
    return res.status(500).json({ success: false, message: "Failed to save FTA tariff record." });
  }
});

// Admin Verification & Approval Endpoint (preserves historical tariff schedules; updates verification/approval metadata)
app.patch("/api/admin/global-trade-fta-tariffs/:tariffId/verify", verifyAdminToken, async (req, res) => {
  const tariffId = parseInt(req.params.tariffId, 10);
  if (!tariffId || Number.isNaN(tariffId) || tariffId <= 0) {
    return res.status(400).json({ success: false, message: "Valid TariffId is required." });
  }

  const allowedStatuses = new Set(["Verified", "Pending Verification", "Requires Manual Review", "Not Available", "Expired"]);
  const nextStatus = String(req.body?.verificationStatus || "Verified").trim();
  if (!allowedStatuses.has(nextStatus)) {
    return res.status(400).json({ success: false, message: "Invalid VerificationStatus." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const schemaFlags = await getFtaTariffSchemaFlags(pool);
    if (!schemaFlags.tableExists || !schemaFlags.hasVerificationCols) {
      return res.status(400).json({
        success: false,
        message: "Verification columns missing on dbo.GlobalTradeFtaTariffs. Run sql/global_trade_fta_tariffs.sql.",
      });
    }

    const adminIdentity = String(req.admin?.email || req.admin?.username || "admin").trim();
    const reqUpd = pool
      .request()
      .input("TariffId", sql.Int, tariffId)
      .input("VerificationStatus", sql.NVarChar(60), nextStatus);

    let upd;
    if (schemaFlags.hasAuditCols) {
      reqUpd.input("ApprovedBy", sql.NVarChar(150), adminIdentity);
      upd = await reqUpd.query(`
        UPDATE dbo.GlobalTradeFtaTariffs
        SET VerificationStatus = @VerificationStatus,
            ApprovedBy = @ApprovedBy,
            ApprovedAt = CASE WHEN @VerificationStatus = 'Verified' THEN SYSUTCDATETIME() ELSE NULL END,
            UpdatedAt = SYSUTCDATETIME()
        OUTPUT INSERTED.*
        WHERE TariffId = @TariffId
      `);
    } else {
      upd = await reqUpd.query(`
        UPDATE dbo.GlobalTradeFtaTariffs
        SET VerificationStatus = @VerificationStatus,
            UpdatedAt = SYSUTCDATETIME()
        OUTPUT INSERTED.*
        WHERE TariffId = @TariffId
      `);
    }

    if (!upd.recordset?.[0]) {
      return res.status(404).json({ success: false, message: "FTA tariff record not found." });
    }

    return res.json({
      success: true,
      data: upd.recordset[0],
      message: `Tariff #${tariffId} updated to "${nextStatus}".`,
    });
  } catch (err) {
    console.error("Error verifying GlobalTradeFtaTariffs row:", err.message);
    return res.status(500).json({ success: false, message: "Failed to update verification status." });
  }
});

app.delete("/api/admin/global-trade-fta-tariffs/:tariffId", verifyAdminToken, async (req, res) => {
  const tariffId = parseInt(req.params.tariffId, 10);
  if (!tariffId || Number.isNaN(tariffId) || tariffId <= 0) {
    return res.status(400).json({ success: false, message: "Valid TariffId is required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(503).json({ success: false, message: "Database unavailable." });

    const del = await pool
      .request()
      .input("TariffId", sql.Int, tariffId)
      .query("DELETE FROM dbo.GlobalTradeFtaTariffs WHERE TariffId = @TariffId");

    if (!del.rowsAffected?.[0]) {
      return res.status(404).json({ success: false, message: "FTA tariff record not found." });
    }
    return res.json({ success: true, message: "FTA tariff record deleted." });
  } catch (err) {
    console.error("Error deleting GlobalTradeFtaTariffs row:", err.message);
    return res.status(500).json({ success: false, message: "Failed to delete FTA tariff record." });
  }
});

// -------------------------------------------------------------
// DPDP Act 2023 Data Principal Rights & Grievance Endpoints
// -------------------------------------------------------------
app.post("/api/privacy-request", publicFormLimiter, async (req, res) => {
  try {
    const {
      fullName,
      email,
      companyName,
      phone,
      requestType,
      details,
    } = req.body || {};

    const cleanName = String(fullName || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanType = String(requestType || "").trim();
    const cleanDetails = String(details || "").trim();

    const allowedRequestTypes = [
      "Access My Data",
      "Correct / Update Data",
      "Erase / Delete Data",
      "Withdraw Consent",
      "Grievance Redressal",
      "Nominate Representative",
    ];

    if (!cleanName || cleanName.length > 150) {
      return res.status(400).json({ success: false, message: "Please provide your full name." });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 150) {
      return res.status(400).json({ success: false, message: "Please provide a valid email address." });
    }
    if (!allowedRequestTypes.includes(cleanType)) {
      return res.status(400).json({ success: false, message: "Please select a valid DPDP request type." });
    }
    if (!cleanDetails) {
      return res.status(400).json({ success: false, message: "Please describe your request or grievance details." });
    }

    const referenceId = `DPDP-${Date.now().toString().slice(-8)}`;
    const pool = await poolPromise;
    let savedToDb = false;

    if (pool) {
      try {
        await pool.request()
          .input("ReferenceId", sql.NVarChar(60), referenceId)
          .input("FullName", sql.NVarChar(150), cleanName)
          .input("Email", sql.NVarChar(150), cleanEmail)
          .input("CompanyName", sql.NVarChar(200), companyName ? String(companyName).trim().slice(0, 200) : null)
          .input("Phone", sql.NVarChar(50), phone ? String(phone).trim().slice(0, 50) : null)
          .input("RequestType", sql.NVarChar(100), cleanType)
          .input("Details", sql.NVarChar(sql.MAX), cleanDetails)
          .query(`
            IF OBJECT_ID('dbo.DpdpPrivacyRequests', 'U') IS NULL
            BEGIN
              CREATE TABLE dbo.DpdpPrivacyRequests (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                ReferenceId NVARCHAR(60) NOT NULL,
                FullName NVARCHAR(150) NOT NULL,
                Email NVARCHAR(150) NOT NULL,
                CompanyName NVARCHAR(200) NULL,
                Phone NVARCHAR(50) NULL,
                RequestType NVARCHAR(100) NOT NULL,
                Details NVARCHAR(MAX) NOT NULL,
                Status NVARCHAR(50) NOT NULL DEFAULT 'Open',
                CreatedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
                UpdatedAt DATETIME2 NOT NULL DEFAULT GETDATE()
              );
            END;
            INSERT INTO dbo.DpdpPrivacyRequests (ReferenceId, FullName, Email, CompanyName, Phone, RequestType, Details, Status)
            VALUES (@ReferenceId, @FullName, @Email, @CompanyName, @Phone, @RequestType, @Details, 'Open');
          `);
        savedToDb = true;
      } catch (dbErr) {
        console.warn("DPDP privacy request DB fallback:", dbErr.message);
      }
    }

    if (!savedToDb) {
      safeAppendJson("privacy_requests.jsonl", {
        referenceId,
        fullName: cleanName,
        email: cleanEmail,
        companyName: companyName || "",
        phone: phone || "",
        requestType: cleanType,
        details: cleanDetails,
        status: "Open",
        createdAt: new Date().toISOString(),
      });
    }

    dispatchEmailTasksInBackground([
      {
        mailOptions: {
          from: `"Synergy5M Privacy Desk" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
          to: [process.env.PRIVACY_EMAIL || "info@synergy5m.com", "sales@synergy5m.com"],
          subject: `[DPDP Request ${referenceId}] ${cleanType} — ${cleanName}`,
          html: `
            <div style="font-family: Arial, sans-serif; color: #1e293b; line-height: 1.6;">
              <h2 style="color: #0f2a47;">DPDP Act Data Principal Request Received</h2>
              <p><strong>Reference ID:</strong> ${escapeHtml(referenceId)}</p>
              <p><strong>Request Type:</strong> ${escapeHtml(cleanType)}</p>
              <p><strong>Name:</strong> ${escapeHtml(cleanName)}</p>
              <p><strong>Email:</strong> ${escapeHtml(cleanEmail)}</p>
              ${companyName ? `<p><strong>Company:</strong> ${escapeHtml(companyName)}</p>` : ""}
              ${phone ? `<p><strong>Phone:</strong> ${escapeHtml(phone)}</p>` : ""}
              <p><strong>Details:</strong><br/>${escapeHtml(cleanDetails)}</p>
            </div>
          `,
        },
      },
    ]);

    return res.status(201).json({
      success: true,
      referenceId,
      message: `Your DPDP Data Request has been logged under Reference ${referenceId}. Our Grievance Officer will respond promptly.`,
    });
  } catch (err) {
    console.error("Error submitting DPDP privacy request:", err);
    return res.status(500).json({ success: false, message: "Failed to submit privacy request. Please try again." });
  }
});

app.get("/api/admin/privacy-requests", verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (pool) {
      const result = await pool.request().query(`
        IF OBJECT_ID('dbo.DpdpPrivacyRequests', 'U') IS NULL
          SELECT CAST(NULL AS INT) AS Id WHERE 1 = 0
        ELSE
          SELECT Id, ReferenceId, FullName, Email, CompanyName, Phone, RequestType, Details, Status, CreatedAt, UpdatedAt
          FROM dbo.DpdpPrivacyRequests
          ORDER BY CreatedAt DESC
      `);
      return res.json({ success: true, data: result.recordset || [] });
    }
    return res.json({ success: true, data: [] });
  } catch (err) {
    console.error("Error fetching DPDP privacy requests:", err);
    return res.status(500).json({ success: false, message: "Failed to load DPDP requests." });
  }
});

// -------------------------------------------------------------
// Admin Endpoints (Directly Mounted on app)
// -------------------------------------------------------------

function safeConstantTimeStringEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a ?? ""), "utf8").digest();
  const hashB = crypto.createHash("sha256").update(String(b ?? ""), "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function resolveAdminOtpRecipient(adminUser, explicitEmail = "") {
  const cleanExplicit = String(explicitEmail || "").trim().toLowerCase();
  if (cleanExplicit && cleanExplicit.includes("@")) {
    return cleanExplicit;
  }
  return String(
    process.env.ADMIN_OTP_EMAIL ||
    process.env.SALES_EMAIL ||
    process.env.SMTP_USER ||
    (String(adminUser || "").includes("@") ? adminUser : "")
  ).trim();
}

async function checkAdminUsersTableExists(pool) {
  if (!pool) return false;
  try {
    const check = await pool.request().query("SELECT OBJECT_ID('dbo.AdminUsers', 'U') AS TableId");
    return Boolean(check.recordset && check.recordset[0] && check.recordset[0].TableId);
  } catch {
    return false;
  }
}

async function findDbAdminByIdentifier(pool, identifier) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  if (!pool || !cleanId) return null;
  const tableReady = await checkAdminUsersTableExists(pool);
  if (!tableReady) return null;
  const result = await pool
    .request()
    .input("Identifier", sql.NVarChar(200), cleanId)
    .query(`
      SELECT TOP 1
        AdminId,
        Username,
        Email,
        FullName,
        PasswordHash,
        Role,
        IsActive,
        TwoFactorEnabled,
        FailedLoginCount,
        LockedUntil
      FROM dbo.AdminUsers
      WHERE LOWER(LTRIM(RTRIM(Username))) = @Identifier
         OR LOWER(LTRIM(RTRIM(Email))) = @Identifier
    `);
  return result.recordset && result.recordset[0] ? result.recordset[0] : null;
}

async function recordDbAdminFailure(pool, adminRow) {
  if (!pool || !adminRow || !adminRow.AdminId) return;
  try {
    const nextFailCount = Number(adminRow.FailedLoginCount || 0) + 1;
    await pool
      .request()
      .input("AdminId", sql.Int, adminRow.AdminId)
      .input("FailedCount", sql.Int, nextFailCount)
      .input("ShouldLock", sql.Bit, nextFailCount >= 5 ? 1 : 0)
      .query(`
        UPDATE dbo.AdminUsers
        SET FailedLoginCount = @FailedCount,
            LockedUntil = CASE WHEN @ShouldLock = 1 THEN DATEADD(MINUTE, 15, SYSUTCDATETIME()) ELSE LockedUntil END,
            UpdatedAt = SYSUTCDATETIME()
        WHERE AdminId = @AdminId
      `);
  } catch (err) {
    console.warn("AdminUsers failure tracking update skipped:", err.message);
  }
}

async function recordDbAdminSuccess(pool, adminId, ipAddress) {
  if (!pool || !adminId) return;
  try {
    const tableReady = await checkAdminUsersTableExists(pool);
    if (!tableReady) return;
    await pool
      .request()
      .input("AdminId", sql.Int, adminId)
      .input("Ip", sql.NVarChar(64), String(ipAddress || "").slice(0, 64))
      .query(`
        UPDATE dbo.AdminUsers
        SET FailedLoginCount = 0,
            LockedUntil = NULL,
            LastLoginAt = SYSUTCDATETIME(),
            LastLoginIp = @Ip,
            UpdatedAt = SYSUTCDATETIME()
        WHERE AdminId = @AdminId
      `);
  } catch (err) {
    console.warn("AdminUsers last-login update skipped:", err.message);
  }
}

async function sendAdminOtpEmail({ recipientEmail, username, otp, expiresInSeconds, ipAddress, mode = "login" }) {
  const validMinutes = Math.max(1, Math.round((expiresInSeconds || 300) / 60));
  const safeUser = escapeHtml(username || "admin");
  const safeOtp = escapeHtml(otp);
  const safeIp = escapeHtml(ipAddress || "Unavailable");
  const isReset = mode === "reset";
  const headerSubtitle = isReset ? "Password reset verification code" : "Two-step verification code";
  const bodyIntro = isReset
    ? `A password reset request for <strong>${safeUser}</strong> requires this one-time verification code to set a new password.`
    : `A sign-in attempt for <strong>${safeUser}</strong> requires this one-time verification code to complete authentication.`;
  const emailSubject = isReset
    ? `[${otp}] Synergy5M Admin password reset code`
    : `[${otp}] Synergy5M Admin verification code`;
  const issuedAt = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const mailHtml = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f6f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="background:#0f2a27;padding:20px 24px;color:#ffffff;">
        <div style="font-size:12px;color:#a7d3cc;margin-bottom:4px;">Synergy5M Admin Security</div>
        <div style="font-size:18px;font-weight:600;letter-spacing:-0.01em;">${headerSubtitle}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#374151;">
          ${bodyIntro}
        </p>
        <div style="margin:20px 0;padding:18px 16px;background:#f4f6f6;border:1px solid #d1d5db;border-radius:8px;text-align:center;">
          <div style="font-size:12px;color:#6b7280;margin-bottom:6px;">One-time verification code</div>
          <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;font-weight:600;letter-spacing:8px;color:#0f2a27;">${safeOtp}</div>
        </div>
        <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4b5563;">
          This code expires in <strong>${validMinutes} minutes</strong> and can only be used once.
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;padding-top:14px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
          <tr><td style="padding:2px 0;">Requested: ${escapeHtml(issuedAt)} IST</td></tr>
         </table>
        <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#6b7280;">
          If you did not initiate this request, ignore this email and contact your system administrator immediately.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const senderAddress = process.env.SMTP_USER || recipientEmail;
  await transporter.sendMail({
    from: `"Synergy5M Admin Security" <${senderAddress}>`,
    to: recipientEmail,
    subject: emailSubject,
    text: `Your Synergy5M Admin ${isReset ? "password reset" : "verification"} code is ${otp}. It expires in ${validMinutes} minutes (${issuedAt} IST, IP: ${ipAddress || "Unavailable"}).`,
    html: mailHtml,
  });
}

// 1. Admin Login Step 1 (DB AdminUsers + .env fallback -> Per-User Email 6-digit OTP Challenge)
app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};

  const inputUser = typeof username === "string" ? username.trim() : "";
  const inputPass = typeof password === "string" ? password.trim() : "";

  if (!inputUser || !inputPass) {
    return res.status(401).json({
      success: false,
      message: "Invalid credentials",
    });
  }

  let authUser = null; // { adminId, username, email, fullName, adminRole, twoFactorEnabled }
  let dbUserChecked = false;

  try {
    const pool = await poolPromise;
    const dbUser = await findDbAdminByIdentifier(pool, inputUser);
    if (dbUser) {
      dbUserChecked = true;

      if (!dbUser.IsActive) {
        return res.status(403).json({
          success: false,
          message: "This administrator account is currently disabled.",
        });
      }

      if (dbUser.LockedUntil && new Date(dbUser.LockedUntil) > new Date()) {
        return res.status(429).json({
          success: false,
          message: "Account temporarily locked after repeated failed attempts. Please try again later.",
        });
      }

      const hasBcryptHash =
        typeof dbUser.PasswordHash === "string" && /^\$2[aby]\$\d{2}\$/.test(dbUser.PasswordHash);
      const passMatches = hasBcryptHash
        ? await bcrypt.compare(inputPass, dbUser.PasswordHash)
        : false;

      if (!passMatches) {
        await recordDbAdminFailure(pool, dbUser);
        return res.status(401).json({
          success: false,
          message: "Invalid credentials",
        });
      }

      const dbRole = String(dbUser.Role || "").trim().toLowerCase();
      if (dbRole !== "admin") {
        return res.status(403).json({
          success: false,
          message: "Access denied. Only admin role accounts can open the admin panel.",
        });
      }

      authUser = {
        adminId: dbUser.AdminId,
        username: String(dbUser.Username || dbUser.Email || inputUser).trim(),
        email: String(dbUser.Email || "").trim().toLowerCase(),
        fullName: String(dbUser.FullName || "").trim(),
        adminRole: dbRole,
        twoFactorEnabled: dbUser.TwoFactorEnabled !== false && dbUser.TwoFactorEnabled !== 0,
      };
    }
  } catch (err) {
    console.warn("AdminUsers DB lookup error:", err.message);
  }

  if (!dbUserChecked) {
    const adminUser = (process.env.ADMIN_USER || "").trim();
    const adminPassHash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
    const adminPass = (process.env.ADMIN_PASSWORD || "").trim();

    if (!adminUser || (!adminPassHash && !adminPass)) {
      return res.status(503).json({
        success: false,
        message: "Admin authentication is not configured on the server.",
      });
    }

    const userMatches = safeConstantTimeStringEqual(inputUser.toLowerCase(), adminUser.toLowerCase());
    let passMatches = false;
    if (adminPassHash) {
      passMatches = await bcrypt.compare(inputPass, adminPassHash);
    } else {
      passMatches = safeConstantTimeStringEqual(inputPass, adminPass);
    }

    if (!userMatches || !passMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    authUser = {
      adminId: null,
      username: adminUser,
      email: resolveAdminOtpRecipient(adminUser),
      fullName: "",
      adminRole: "admin",
      twoFactorEnabled: true,
    };
  }

  const globalTwoFactorEnabled =
    String(process.env.ADMIN_2FA_ENABLED || "true").trim().toLowerCase() !== "false";
  const requireOtp = globalTwoFactorEnabled && authUser.twoFactorEnabled;

  if (!requireOtp) {
    if (authUser.adminId) {
      const pool = await poolPromise;
      await recordDbAdminSuccess(pool, authUser.adminId, req.ip);
    }
    const token = authUser.adminId
      ? generateAdminToken(authUser)
      : generateAdminToken(authUser.username);
    return res.json({
      success: true,
      requiresOtp: false,
      message: "Login successful",
      token,
      user: authUser.username,
      email: authUser.email || undefined,
      adminRole: authUser.adminRole,
    });
  }

  const recipientEmail = resolveAdminOtpRecipient(authUser.username, authUser.email);
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS || !recipientEmail) {
    return res.status(503).json({
      success: false,
      message: "Two-factor email delivery is not configured for this admin account.",
    });
  }

  const challenge = createAdminOtpChallenge(
    authUser.adminId || authUser.email
      ? {
        username: authUser.username,
        email: recipientEmail,
        adminId: authUser.adminId,
        adminRole: authUser.adminRole,
        fullName: authUser.fullName,
      }
      : authUser.username
  );

  try {
    await sendAdminOtpEmail({
      recipientEmail,
      username: authUser.fullName ? `${authUser.fullName} (${authUser.username})` : authUser.username,
      otp: challenge.otp,
      expiresInSeconds: challenge.expiresInSeconds,
      ipAddress: req.ip,
    });
  } catch (err) {
    console.warn("Admin 2FA OTP email delivery failed:", err.message);
    return res.status(502).json({
      success: false,
      message: "Could not send verification code email. Please try again shortly.",
    });
  }

  return res.json({
    success: true,
    requiresOtp: true,
    message: "Verification code sent to your registered admin email.",
    challengeToken: challenge.challengeToken,
    maskedEmail: maskEmailAddress(recipientEmail),
    expiresInSeconds: challenge.expiresInSeconds,
    resendCooldownSeconds: challenge.resendCooldownSeconds,
    user: authUser.username,
  });
});

// 1b. Admin Login Step 2 (Verify 6-digit OTP -> Issue Admin Session JWT)
app.post("/api/admin/verify-otp", loginLimiter, async (req, res) => {
  const { challengeToken, otp } = req.body || {};
  const check = verifyAdminOtpChallenge(challengeToken, otp);
  if (!check.valid) {
    return res.status(check.status || 401).json({
      success: false,
      locked: Boolean(check.locked),
      remainingAttempts: check.remainingAttempts,
      message: check.message,
    });
  }

  if (check.adminRole && String(check.adminRole).trim().toLowerCase() !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied. Only admin role accounts can open the admin panel.",
    });
  }

  if (check.adminId) {
    try {
      const pool = await poolPromise;
      await recordDbAdminSuccess(pool, check.adminId, req.ip);
    } catch (err) {
      console.warn("AdminUsers login timestamp update failed:", err.message);
    }
  }

  const token =
    check.adminId || check.email || check.adminRole
      ? generateAdminToken({
        username: check.username,
        email: check.email,
        adminId: check.adminId,
        adminRole: check.adminRole,
        fullName: check.fullName,
      })
      : generateAdminToken(check.username);

  return res.json({
    success: true,
    message: "Login successful",
    token,
    user: check.username,
    email: check.email || undefined,
    adminRole: check.adminRole || "admin",
  });
});

// 1c. Admin Login Resend OTP (Cooldown-enforced challenge rotation)
app.post("/api/admin/resend-otp", loginLimiter, async (req, res) => {
  const { challengeToken } = req.body || {};
  const reissued = reissueAdminOtpChallenge(challengeToken);
  if (!reissued.ok) {
    return res.status(reissued.status || 400).json({
      success: false,
      retryAfterSeconds: reissued.retryAfterSeconds,
      message: reissued.message,
    });
  }

  const recipientEmail = resolveAdminOtpRecipient(reissued.username, reissued.email);
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS || !recipientEmail) {
    return res.status(503).json({
      success: false,
      message: "Two-factor email delivery is not configured for this admin account.",
    });
  }

  try {
    await sendAdminOtpEmail({
      recipientEmail,
      username: reissued.fullName ? `${reissued.fullName} (${reissued.username})` : reissued.username,
      otp: reissued.otp,
      expiresInSeconds: reissued.expiresInSeconds,
      ipAddress: req.ip,
    });
  } catch (err) {
    console.warn("Admin 2FA OTP resend failed:", err.message);
    return res.status(502).json({
      success: false,
      message: "Could not resend verification code email. Please try again shortly.",
    });
  }

  return res.json({
    success: true,
    message: "A new verification code has been sent.",
    challengeToken: reissued.challengeToken,
    maskedEmail: maskEmailAddress(recipientEmail),
    expiresInSeconds: reissued.expiresInSeconds,
    resendCooldownSeconds: reissued.resendCooldownSeconds,
  });
});

// 1d. Forgot Password Step 1 — Lookup active admin account & email 6-digit reset OTP
app.post("/api/admin/forgot-password", loginLimiter, async (req, res) => {
  const { identifier } = req.body || {};
  const cleanId = typeof identifier === "string" ? identifier.trim() : "";

  if (!cleanId) {
    return res.status(400).json({
      success: false,
      message: "Please enter your administrator username or email.",
    });
  }

  try {
    const pool = await poolPromise;
    if (!pool || !(await checkAdminUsersTableExists(pool))) {
      return res.status(503).json({
        success: false,
        message: "Database admin accounts are unavailable. Contact your administrator.",
      });
    }

    const dbUser = await findDbAdminByIdentifier(pool, cleanId);
    if (!dbUser || !dbUser.IsActive || String(dbUser.Role || "").trim().toLowerCase() !== "admin") {
      return res.status(404).json({
        success: false,
        message: "No active admin account found for that username or email.",
      });
    }

    const recipientEmail = String(dbUser.Email || "").trim().toLowerCase();
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS || !recipientEmail) {
      return res.status(503).json({
        success: false,
        message: "Password reset email delivery is not configured on the server.",
      });
    }

    const challenge = createPasswordResetChallenge({
      adminId: dbUser.AdminId,
      username: String(dbUser.Username || recipientEmail).trim(),
      email: recipientEmail,
      adminRole: "admin",
      fullName: String(dbUser.FullName || "").trim(),
    });

    await sendAdminOtpEmail({
      recipientEmail,
      username: dbUser.FullName ? `${dbUser.FullName} (${dbUser.Username})` : dbUser.Username,
      otp: challenge.otp,
      expiresInSeconds: challenge.expiresInSeconds,
      ipAddress: req.ip,
      mode: "reset",
    });

    return res.json({
      success: true,
      message: "Password reset verification code sent to your registered email.",
      challengeToken: challenge.challengeToken,
      maskedEmail: maskEmailAddress(recipientEmail),
      expiresInSeconds: challenge.expiresInSeconds,
      resendCooldownSeconds: challenge.resendCooldownSeconds,
    });
  } catch (err) {
    console.warn("Forgot password request error:", err.message);
    return res.status(502).json({
      success: false,
      message: "Could not send password reset email. Please try again shortly.",
    });
  }
});

// 1e. Forgot Password Resend OTP
app.post("/api/admin/forgot-password/resend", loginLimiter, async (req, res) => {
  const { challengeToken } = req.body || {};
  const reissued = reissuePasswordResetChallenge(challengeToken);
  if (!reissued.ok) {
    return res.status(reissued.status || 400).json({
      success: false,
      retryAfterSeconds: reissued.retryAfterSeconds,
      message: reissued.message,
    });
  }

  const recipientEmail = String(reissued.email || "").trim().toLowerCase();
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS || !recipientEmail) {
    return res.status(503).json({
      success: false,
      message: "Password reset email delivery is not configured on the server.",
    });
  }

  try {
    await sendAdminOtpEmail({
      recipientEmail,
      username: reissued.fullName ? `${reissued.fullName} (${reissued.username})` : reissued.username,
      otp: reissued.otp,
      expiresInSeconds: reissued.expiresInSeconds,
      ipAddress: req.ip,
      mode: "reset",
    });
  } catch (err) {
    console.warn("Forgot password OTP resend failed:", err.message);
    return res.status(502).json({
      success: false,
      message: "Could not resend password reset code. Please try again shortly.",
    });
  }

  return res.json({
    success: true,
    message: "A new password reset code has been sent.",
    challengeToken: reissued.challengeToken,
    maskedEmail: maskEmailAddress(recipientEmail),
    expiresInSeconds: reissued.expiresInSeconds,
    resendCooldownSeconds: reissued.resendCooldownSeconds,
  });
});

// 1f. Forgot Password Step 2 — Verify reset OTP & save new bcrypt password
app.post("/api/admin/reset-password", loginLimiter, async (req, res) => {
  const { challengeToken, otp, newPassword, confirmPassword } = req.body || {};
  const cleanPassword = String(newPassword || "");
  const cleanConfirm = confirmPassword === undefined ? cleanPassword : String(confirmPassword || "");

  if (cleanPassword.length < 8) {
    return res.status(400).json({
      success: false,
      message: "New password must be at least 8 characters long.",
    });
  }
  if (cleanPassword !== cleanConfirm) {
    return res.status(400).json({
      success: false,
      message: "New password and confirm password do not match.",
    });
  }

  const check = verifyPasswordResetChallenge(challengeToken, otp);
  if (!check.valid) {
    return res.status(check.status || 401).json({
      success: false,
      locked: Boolean(check.locked),
      remainingAttempts: check.remainingAttempts,
      message: check.message,
    });
  }

  if (!check.adminId) {
    return res.status(400).json({
      success: false,
      message: "Invalid password reset session.",
    });
  }

  try {
    const pool = await poolPromise;
    if (!pool || !(await checkAdminUsersTableExists(pool))) {
      return res.status(503).json({
        success: false,
        message: "Database connection unavailable.",
      });
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 12);
    const updateRes = await pool
      .request()
      .input("AdminId", sql.Int, check.adminId)
      .input("PasswordHash", sql.NVarChar(255), passwordHash)
      .query(`
        UPDATE dbo.AdminUsers
        SET PasswordHash = @PasswordHash,
            FailedLoginCount = 0,
            LockedUntil = NULL,
            UpdatedAt = SYSUTCDATETIME()
        OUTPUT INSERTED.AdminId, INSERTED.Email, INSERTED.Username
        WHERE AdminId = @AdminId
          AND IsActive = 1
          AND LOWER(LTRIM(RTRIM(Role))) = 'admin'
      `);

    if (!updateRes.recordset || updateRes.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Active admin account not found.",
      });
    }

    return res.json({
      success: true,
      username: updateRes.recordset[0].Username,
      message: "Password updated successfully. You can now sign in with your new password.",
    });
  } catch (err) {
    console.error("Admin password reset DB error:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to reset password.",
    });
  }
});

// 1g. Change Password for Signed-In Admin (Sidebar modal)
app.post("/api/admin/change-password", verifyAdminToken, loginLimiter, async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  const cleanCurrent = String(currentPassword || "");
  const cleanNew = String(newPassword || "");
  const cleanConfirm = confirmPassword === undefined ? cleanNew : String(confirmPassword || "");

  if (!cleanCurrent || !cleanNew) {
    return res.status(400).json({
      success: false,
      message: "Current password and new password are required.",
    });
  }
  if (cleanNew.length < 8) {
    return res.status(400).json({
      success: false,
      message: "New password must be at least 8 characters long.",
    });
  }
  if (cleanNew !== cleanConfirm) {
    return res.status(400).json({
      success: false,
      message: "New password and confirm password do not match.",
    });
  }
  if (cleanCurrent === cleanNew) {
    return res.status(400).json({
      success: false,
      message: "New password must be different from your current password.",
    });
  }

  try {
    const pool = await poolPromise;
    if (!pool || !(await checkAdminUsersTableExists(pool))) {
      return res.status(503).json({
        success: false,
        message: "Database admin accounts are unavailable.",
      });
    }

    const identifier = req.admin?.email || req.admin?.username || "";
    const dbUser = await findDbAdminByIdentifier(pool, identifier);
    if (!dbUser) {
      return res.status(400).json({
        success: false,
        message: "This session uses an environment fallback account rather than dbo.AdminUsers.",
      });
    }

    if (!dbUser.IsActive || String(dbUser.Role || "").trim().toLowerCase() !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only active admin role accounts can change passwords.",
      });
    }

    const hasBcryptHash =
      typeof dbUser.PasswordHash === "string" && /^\$2[aby]\$\d{2}\$/.test(dbUser.PasswordHash);
    const currentMatches = hasBcryptHash
      ? await bcrypt.compare(cleanCurrent, dbUser.PasswordHash)
      : false;

    if (!currentMatches) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    const newHash = await bcrypt.hash(cleanNew, 12);
    await pool
      .request()
      .input("AdminId", sql.Int, dbUser.AdminId)
      .input("PasswordHash", sql.NVarChar(255), newHash)
      .query(`
        UPDATE dbo.AdminUsers
        SET PasswordHash = @PasswordHash,
            FailedLoginCount = 0,
            LockedUntil = NULL,
            UpdatedAt = SYSUTCDATETIME()
        WHERE AdminId = @AdminId
      `);

    return res.json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (err) {
    console.error("Admin change password error:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to update password.",
    });
  }
});

// 1d. Admin User Directory Management (Protected by verifyAdminToken)
app.get("/api/admin/users", verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!(await checkAdminUsersTableExists(pool))) {
      return res.status(404).json({
        success: false,
        message: "dbo.AdminUsers table has not been created yet. Run the SQL table script first.",
      });
    }
    const result = await pool.request().query(`
      SELECT
        AdminId,
        Username,
        Email,
        FullName,
        Role,
        IsActive,
        TwoFactorEnabled,
        FailedLoginCount,
        LockedUntil,
        LastLoginAt,
        LastLoginIp,
        CreatedAt,
        UpdatedAt
      FROM dbo.AdminUsers
      ORDER BY AdminId ASC
    `);
    return res.json({ success: true, data: result.recordset || [] });
  } catch (err) {
    console.error("Failed to list admin users:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load admin users." });
  }
});

app.post("/api/admin/users", verifyAdminToken, async (req, res) => {
  const { username, email, password, fullName, role, twoFactorEnabled } = req.body || {};
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanUsername = String(username || cleanEmail).trim();
  const cleanPassword = String(password || "");
  const cleanFullName = String(fullName || "").trim();
  const cleanRole = ["super_admin", "admin", "manager", "viewer"].includes(String(role || "").trim().toLowerCase())
    ? String(role).trim().toLowerCase()
    : "admin";
  const isTwoFactor = twoFactorEnabled === undefined ? true : Boolean(twoFactorEnabled);

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: "A valid admin email address is required." });
  }
  if (!cleanUsername || cleanUsername.length > 150) {
    return res.status(400).json({ success: false, message: "Valid username (max 150 characters) is required." });
  }
  if (cleanPassword.length < 8) {
    return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
  }

  try {
    const pool = await poolPromise;
    if (!(await checkAdminUsersTableExists(pool))) {
      return res.status(404).json({
        success: false,
        message: "dbo.AdminUsers table has not been created yet. Run the SQL table script first.",
      });
    }

    const dupCheck = await pool
      .request()
      .input("Username", sql.NVarChar(150), cleanUsername.toLowerCase())
      .input("Email", sql.NVarChar(200), cleanEmail)
      .query(`
        SELECT TOP 1 AdminId
        FROM dbo.AdminUsers
        WHERE LOWER(LTRIM(RTRIM(Username))) = @Username
           OR LOWER(LTRIM(RTRIM(Email))) = @Email
      `);
    if (dupCheck.recordset && dupCheck.recordset.length > 0) {
      return res.status(409).json({
        success: false,
        message: "An admin account with this username or email already exists.",
      });
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 12);
    const insertRes = await pool
      .request()
      .input("Username", sql.NVarChar(150), cleanUsername)
      .input("Email", sql.NVarChar(200), cleanEmail)
      .input("FullName", sql.NVarChar(150), cleanFullName || null)
      .input("PasswordHash", sql.NVarChar(255), passwordHash)
      .input("Role", sql.NVarChar(50), cleanRole)
      .input("TwoFactorEnabled", sql.Bit, isTwoFactor ? 1 : 0)
      .query(`
        INSERT INTO dbo.AdminUsers (Username, Email, FullName, PasswordHash, Role, IsActive, TwoFactorEnabled)
        OUTPUT INSERTED.AdminId, INSERTED.Username, INSERTED.Email, INSERTED.FullName, INSERTED.Role, INSERTED.IsActive, INSERTED.TwoFactorEnabled, INSERTED.CreatedAt
        VALUES (@Username, @Email, @FullName, @PasswordHash, @Role, 1, @TwoFactorEnabled)
      `);

    return res.status(201).json({
      success: true,
      message: "Admin account created securely.",
      data: insertRes.recordset[0],
    });
  } catch (err) {
    console.error("Failed to create admin user:", err.message);
    return res.status(500).json({ success: false, message: "Failed to create admin user." });
  }
});

app.patch("/api/admin/users/:id", verifyAdminToken, async (req, res) => {
  const adminId = parseInt(req.params.id, 10);
  if (!Number.isInteger(adminId) || adminId <= 0) {
    return res.status(400).json({ success: false, message: "Invalid admin ID." });
  }

  const { email, fullName, role, isActive, twoFactorEnabled, password } = req.body || {};

  try {
    const pool = await poolPromise;
    if (!(await checkAdminUsersTableExists(pool))) {
      return res.status(404).json({
        success: false,
        message: "dbo.AdminUsers table has not been created yet.",
      });
    }

    const request = pool.request().input("AdminId", sql.Int, adminId);
    const updates = ["UpdatedAt = SYSUTCDATETIME()"];

    if (email !== undefined) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: "Invalid email format." });
      }
      request.input("Email", sql.NVarChar(200), cleanEmail);
      updates.push("Email = @Email");
    }
    if (fullName !== undefined) {
      request.input("FullName", sql.NVarChar(150), String(fullName).trim() || null);
      updates.push("FullName = @FullName");
    }
    if (role !== undefined) {
      const cleanRole = String(role).trim().toLowerCase();
      if (!["super_admin", "admin", "manager", "viewer"].includes(cleanRole)) {
        return res.status(400).json({ success: false, message: "Invalid admin role." });
      }
      request.input("Role", sql.NVarChar(50), cleanRole);
      updates.push("Role = @Role");
    }
    if (isActive !== undefined) {
      request.input("IsActive", sql.Bit, isActive ? 1 : 0);
      updates.push("IsActive = @IsActive");
      if (isActive) {
        updates.push("FailedLoginCount = 0", "LockedUntil = NULL");
      }
    }
    if (twoFactorEnabled !== undefined) {
      request.input("TwoFactorEnabled", sql.Bit, twoFactorEnabled ? 1 : 0);
      updates.push("TwoFactorEnabled = @TwoFactorEnabled");
    }
    if (password !== undefined && String(password).length > 0) {
      if (String(password).length < 8) {
        return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
      }
      const passwordHash = await bcrypt.hash(String(password), 12);
      request.input("PasswordHash", sql.NVarChar(255), passwordHash);
      updates.push("PasswordHash = @PasswordHash", "FailedLoginCount = 0", "LockedUntil = NULL");
    }

    const updateRes = await request.query(`
      UPDATE dbo.AdminUsers
      SET ${updates.join(", ")}
      OUTPUT INSERTED.AdminId, INSERTED.Username, INSERTED.Email, INSERTED.FullName, INSERTED.Role, INSERTED.IsActive, INSERTED.TwoFactorEnabled, INSERTED.UpdatedAt
      WHERE AdminId = @AdminId
    `);

    if (!updateRes.recordset || updateRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: "Admin account not found." });
    }

    return res.json({
      success: true,
      message: "Admin account updated.",
      data: updateRes.recordset[0],
    });
  } catch (err) {
    console.error("Failed to update admin user:", err.message);
    return res.status(500).json({ success: false, message: "Failed to update admin user." });
  }
});

// 2. Fetch Paginated Data for ERP or Buying/Selling
app.get("/api/admin/enquiries", verifyAdminToken, async (req, res) => {
  const type = req.query.type; // 'erp' or 'buyingselling'
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.max(parseInt(req.query.limit, 10) || 10, 1);
  const search = (req.query.search || "").trim();
  const statusFilter = (req.query.status || "").trim();
  const offset = (page - 1) * limit;

  try {
    const pool = await poolPromise;
    let query = "";
    const request = pool.request();
    request.input("Offset", offset);
    request.input("Limit", limit);

    if (type === "erp") {
      let whereClauses = ["1=1"];
      if (search) {
        request.input("SearchTerm", `%${search}%`);
        whereClauses.push(
          "(CompanyName LIKE @SearchTerm OR ContactPerson LIKE @SearchTerm OR Email LIKE @SearchTerm OR MobileNo LIKE @SearchTerm OR GstNo LIKE @SearchTerm)"
        );
      }

      // Handle Status Filtering for ERP
      if (statusFilter && statusFilter !== "All") {
        if (statusFilter === "Pending" || statusFilter === "Pending Verification") {
          whereClauses.push("(TrialStatus IS NULL OR TrialStatus = '' OR TrialStatus IN ('Pending', 'Pending Verification', 'Active'))");
        } else {
          request.input("StatusFilter", statusFilter);
          whereClauses.push("TrialStatus = @StatusFilter");
        }
      }

      const logoColRes = await pool
        .request()
        .query("SELECT COL_LENGTH('dbo.TrialRequests', 'CompanyLogo') AS LogoColLen");
      const hasLogoCol = Boolean(logoColRes.recordset?.[0]?.LogoColLen);

      query = `
        SELECT 
          Id, CompanyName, ContactPerson, MobileNo, Email,
          Address, GstNo, NumberOfUsers, SubscriptionPlan,
          TrialStartDate, TrialEndDate, TrialStatus, Remarks, CreatedAt,
          ${hasLogoCol ? "CompanyLogo," : "CAST(NULL AS NVARCHAR(MAX)) AS CompanyLogo,"}
          COUNT(*) OVER() AS TotalCount
        FROM [dbo].[TrialRequests]
        WHERE ${whereClauses.join(" AND ")}
        ORDER BY Id DESC
        OFFSET @Offset ROWS
        FETCH NEXT @Limit ROWS ONLY;
      `;
    } else if (type === "buyingselling") {
      let whereClauses = ["1=1"];
      if (search) {
        request.input("SearchTerm", `%${search}%`);
        whereClauses.push(
          "(CompanyName LIKE @SearchTerm OR RepresentativeName LIKE @SearchTerm OR CompanyEmail LIKE @SearchTerm OR RepresentativeEmail LIKE @SearchTerm OR Mobile LIKE @SearchTerm OR GSTIN LIKE @SearchTerm OR Code LIKE @SearchTerm)"
        );
      }

      // Handle Status Filtering for Buying/Selling
      if (statusFilter && statusFilter !== "All") {
        if (statusFilter === "Pending" || statusFilter === "Pending Verification") {
          whereClauses.push("(Status IS NULL OR Status = '' OR Status IN ('Pending', 'Pending Verification', 'Active'))");
        } else {
          request.input("StatusFilter", statusFilter);
          whereClauses.push("Status = @StatusFilter");
        }
      }

      query = `
        SELECT 
          Id, Code, Category, CompanyName, GSTIN, CIN, Address,
          Website, CompanyEmail, Mobile, Industry, CompanyType,
          YearsInBusiness, RepresentativeName, Role, RepresentativeEmail,
          RepresentativeMobile, ProductName, ProductCategory, GradeModel,
          Application, TechnicalSpecification, HSNCode, RequiredQuantity,
          Unit, RequirementFrequency, DeliveryLocation, RequiredDeliveryDate,
          ManufacturerSupplier, ProductionCapacity, MOQ, LeadTime,
          PriceOrRange, Currency, PaymentTerms, CommissionType,
          ProposedCommission, CommissionApplicableOn, AttachmentPath,
          CreatedAt, TargetPrice, IndicativePrice, ExpectedPriceRange,
          PaymentTermsExpected, MonthlyCapacity, DocumentsPath, Status, UpdatedAt,
          COUNT(*) OVER() AS TotalCount
        FROM [dbo].[BusinessEnquiries]
        WHERE ${whereClauses.join(" AND ")}
        ORDER BY Id DESC
        OFFSET @Offset ROWS
        FETCH NEXT @Limit ROWS ONLY;
      `;
    } else {
      return res.status(400).json({ success: false, message: "Invalid type requested" });
    }

    const result = await request.query(query);
    const totalRecords = result.recordset.length > 0 ? result.recordset[0].TotalCount : 0;
    const totalPages = Math.ceil(totalRecords / limit);

    return res.json({
      success: true,
      data: result.recordset,
      pagination: {
        totalRecords,
        totalPages,
        currentPage: page,
        limit,
      },
    });
  } catch (err) {
    console.error("Fetch records error:", err);
    return res.status(500).json({ success: false, message: "Failed to load enquiries." });
  }
});

// 2b. Unified Admin Dashboard Analytics & Chart Data
app.get("/api/admin/dashboard-stats", verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    const safeQuery = async (sqlText) => {
      if (!pool) return [];
      try {
        const result = await pool.request().query(sqlText);
        return result.recordset || [];
      } catch (e) {
        console.warn("Dashboard stats subquery warning:", e.message);
        return [];
      }
    };

    const [
      trialRows,
      businessRows,
      demoRows,
      subscriptionRows,
      collectiveRows,
      vendorRows,
      emailRows,
      globalTradeRows,
      monthlyRows,
    ] = await Promise.all([
      safeQuery(`
        IF OBJECT_ID('dbo.TrialRequests', 'U') IS NOT NULL
          SELECT
            COUNT(*) AS Total,
            SUM(CASE WHEN TrialStatus = 'Approved' THEN 1 ELSE 0 END) AS Approved,
            SUM(CASE WHEN TrialStatus = 'Rejected' THEN 1 ELSE 0 END) AS Rejected,
            SUM(CASE WHEN TrialStatus IS NULL OR TrialStatus = '' OR TrialStatus IN ('Pending', 'Pending Verification', 'Active') THEN 1 ELSE 0 END) AS Pending
          FROM [dbo].[TrialRequests]
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.BusinessEnquiries', 'U') IS NOT NULL
          SELECT
            COUNT(*) AS Total,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(Category,'')))) = 'buyer' THEN 1 ELSE 0 END) AS Buyers,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(Category,'')))) = 'seller' THEN 1 ELSE 0 END) AS Sellers,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(Category,'')))) = 'both' THEN 1 ELSE 0 END) AS BothRoles,
            SUM(CASE WHEN Status = 'Approved' THEN 1 ELSE 0 END) AS Approved,
            SUM(CASE WHEN Status = 'Rejected' THEN 1 ELSE 0 END) AS Rejected,
            SUM(CASE WHEN Status IS NULL OR Status = '' OR Status IN ('Pending', 'Pending Verification', 'Active') THEN 1 ELSE 0 END) AS Pending
          FROM [dbo].[BusinessEnquiries]
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.DemoRequests', 'U') IS NOT NULL
          SELECT
            COUNT(*) AS Total,
            SUM(CASE WHEN DemoStatus IN ('Approved', 'Completed', 'Scheduled') THEN 1 ELSE 0 END) AS Approved,
            SUM(CASE WHEN DemoStatus = 'Rejected' THEN 1 ELSE 0 END) AS Rejected,
            SUM(CASE WHEN DemoStatus IS NULL OR DemoStatus = '' OR DemoStatus = 'Pending' THEN 1 ELSE 0 END) AS Pending
          FROM [dbo].[DemoRequests]
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.SubscriptionInquiries', 'U') IS NOT NULL
          SELECT SelectedPlan, COUNT(*) AS Cnt
          FROM [dbo].[SubscriptionInquiries]
          GROUP BY SelectedPlan
      `),
      safeQuery(`
        SELECT
          CASE WHEN OBJECT_ID('dbo.CollectiveProducts', 'U') IS NOT NULL THEN (SELECT COUNT(*) FROM [dbo].[CollectiveProducts]) ELSE 0 END AS Products,
          CASE WHEN OBJECT_ID('dbo.CollectiveEnquiries', 'U') IS NOT NULL THEN (SELECT COUNT(*) FROM [dbo].[CollectiveEnquiries]) ELSE 0 END AS Enquiries,
          CASE WHEN OBJECT_ID('dbo.SupplyOfffertbl', 'U') IS NOT NULL THEN (SELECT COUNT(*) FROM [dbo].[SupplyOfffertbl]) ELSE 0 END AS Offers,
          CASE WHEN OBJECT_ID('dbo.BuyerAllocations', 'U') IS NOT NULL THEN (SELECT COUNT(*) FROM [dbo].[BuyerAllocations]) ELSE 0 END AS Allocations
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.Potential_Vendor', 'U') IS NOT NULL
          SELECT COUNT(*) AS TotalVendors FROM [dbo].[Potential_Vendor]
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.Email_Dispatch_Logs', 'U') IS NOT NULL
          SELECT
            COUNT(*) AS Batches,
            ISNULL(SUM(Total_Sent), 0) AS TotalSent,
            ISNULL(SUM(Total_Failed), 0) AS TotalFailed
          FROM [dbo].[Email_Dispatch_Logs]
      `),
      safeQuery(`
        IF OBJECT_ID('dbo.GlobalTradeRegistrations', 'U') IS NOT NULL
          SELECT
            COUNT(*) AS Total,
            SUM(CASE WHEN VerificationStatus = 'Company Verified' THEN 1 ELSE 0 END) AS Verified,
            SUM(CASE WHEN VerificationStatus = 'Documents Under Review' THEN 1 ELSE 0 END) AS UnderReview,
            SUM(CASE WHEN VerificationStatus = 'Rejected' THEN 1 ELSE 0 END) AS Rejected,
            SUM(CASE WHEN VerificationStatus IS NULL OR VerificationStatus = '' OR VerificationStatus = 'Registration Submitted' THEN 1 ELSE 0 END) AS Submitted
          FROM [dbo].[GlobalTradeRegistrations]
      `),
      safeQuery(`
        SELECT SourceKey, MonthKey, COUNT(*) AS Cnt
        FROM (
          SELECT 'erp' AS SourceKey, CONVERT(VARCHAR(7), CreatedAt, 120) AS MonthKey
          FROM [dbo].[TrialRequests]
          WHERE OBJECT_ID('dbo.TrialRequests', 'U') IS NOT NULL AND CreatedAt >= DATEADD(month, -5, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1))
          UNION ALL
          SELECT 'business' AS SourceKey, CONVERT(VARCHAR(7), CreatedAt, 120) AS MonthKey
          FROM [dbo].[BusinessEnquiries]
          WHERE OBJECT_ID('dbo.BusinessEnquiries', 'U') IS NOT NULL AND CreatedAt >= DATEADD(month, -5, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1))
          UNION ALL
          SELECT 'demo' AS SourceKey, CONVERT(VARCHAR(7), CreatedAt, 120) AS MonthKey
          FROM [dbo].[DemoRequests]
          WHERE OBJECT_ID('dbo.DemoRequests', 'U') IS NOT NULL AND CreatedAt >= DATEADD(month, -5, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1))
          UNION ALL
          SELECT 'collective' AS SourceKey, CONVERT(VARCHAR(7), CreatedAt, 120) AS MonthKey
          FROM [dbo].[CollectiveEnquiries]
          WHERE OBJECT_ID('dbo.CollectiveEnquiries', 'U') IS NOT NULL AND CreatedAt >= DATEADD(month, -5, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1))
        ) combined
        WHERE MonthKey IS NOT NULL
        GROUP BY SourceKey, MonthKey
      `),
    ]);

    const t = trialRows[0] || {};
    const b = businessRows[0] || {};
    const d = demoRows[0] || {};
    const c = collectiveRows[0] || {};
    const v = vendorRows[0] || {};
    const em = emailRows[0] || {};
    const gtc = globalTradeRows[0] || {};

    const subscriptionPlans = subscriptionRows.map((row) => ({
      plan: row.SelectedPlan || "Other",
      count: Number(row.Cnt) || 0,
    }));
    const subscriptionTotal = subscriptionPlans.reduce((sum, p) => sum + p.count, 0);

    // Build chronological 6-month sequence
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const label = dt.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      months.push({
        monthKey,
        label,
        erp: 0,
        business: 0,
        demo: 0,
        collective: 0,
      });
    }
    const monthMap = new Map(months.map((m) => [m.monthKey, m]));
    for (const row of monthlyRows) {
      const bucket = monthMap.get(row.MonthKey);
      if (bucket && Object.prototype.hasOwnProperty.call(bucket, row.SourceKey)) {
        bucket[row.SourceKey] = Number(row.Cnt) || 0;
      }
    }

    return res.json({
      success: true,
      stats: {
        erpTrials: {
          total: Number(t.Total) || 0,
          approved: Number(t.Approved) || 0,
          rejected: Number(t.Rejected) || 0,
          pending: Number(t.Pending) || 0,
        },
        businessEnquiries: {
          total: Number(b.Total) || 0,
          buyers: Number(b.Buyers) || 0,
          sellers: Number(b.Sellers) || 0,
          both: Number(b.BothRoles) || 0,
          approved: Number(b.Approved) || 0,
          rejected: Number(b.Rejected) || 0,
          pending: Number(b.Pending) || 0,
        },
        demoRequests: {
          total: Number(d.Total) || 0,
          approved: Number(d.Approved) || 0,
          rejected: Number(d.Rejected) || 0,
          pending: Number(d.Pending) || 0,
        },
        subscriptionInquiries: {
          total: subscriptionTotal,
          byPlan: subscriptionPlans,
        },
        collective: {
          products: Number(c.Products) || 0,
          enquiries: Number(c.Enquiries) || 0,
          offers: Number(c.Offers) || 0,
          allocations: Number(c.Allocations) || 0,
        },
        outreach: {
          vendors: Number(v.TotalVendors) || 0,
          emailBatches: Number(em.Batches) || 0,
          emailsSent: Number(em.TotalSent) || 0,
          emailsFailed: Number(em.TotalFailed) || 0,
        },
        globalTrade: {
          total: Number(gtc.Total) || 0,
          verified: Number(gtc.Verified) || 0,
          underReview: Number(gtc.UnderReview) || 0,
          rejected: Number(gtc.Rejected) || 0,
          submitted: Number(gtc.Submitted) || 0,
        },
        monthlyTrend: months,
      },
    });
  } catch (err) {
    console.error("Dashboard stats error:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load dashboard analytics." });
  }
});

// 2c. Admin Subscription Inquiries List & Delete Endpoints
app.get("/api/admin/subscription-inquiries", verifyAdminToken, async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
  const search = String(req.query.search || "").trim();
  const planFilter = String(req.query.plan || "").trim();
  const offset = (page - 1) * limit;

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json({
        success: true,
        data: [],
        pagination: { totalRecords: 0, totalPages: 1, currentPage: page, limit },
      });
    }

    const request = pool.request();
    request.input("Offset", sql.Int, offset);
    request.input("Limit", sql.Int, limit);

    const whereClauses = ["1=1"];
    if (search) {
      request.input("SearchTerm", sql.NVarChar(255), `%${search}%`);
      whereClauses.push(
        "(ReferenceId LIKE @SearchTerm OR CompanyName LIKE @SearchTerm OR FullName LIKE @SearchTerm OR BusinessEmail LIKE @SearchTerm OR OfficialMobile LIKE @SearchTerm)"
      );
    }
    if (planFilter && planFilter !== "All") {
      request.input("PlanFilter", sql.NVarChar(150), planFilter);
      whereClauses.push("SelectedPlan = @PlanFilter");
    }

    const result = await request.query(`
      IF OBJECT_ID('dbo.SubscriptionInquiries', 'U') IS NULL
      BEGIN
        SELECT CAST(NULL AS INT) AS Id WHERE 1 = 0;
      END
      ELSE
      BEGIN
        SELECT
          Id, ReferenceId, FullName, BusinessEmail, CompanyName,
          OfficialMobile, SelectedPlan, CustomisationLevel,
          UserCount, Requirement, CreatedAt,
          COUNT(*) OVER() AS TotalCount
        FROM [dbo].[SubscriptionInquiries]
        WHERE ${whereClauses.join(" AND ")}
        ORDER BY Id DESC
        OFFSET @Offset ROWS
        FETCH NEXT @Limit ROWS ONLY;
      END
    `);

    const rows = result.recordset || [];
    const totalRecords = rows.length > 0 ? Number(rows[0].TotalCount) || 0 : 0;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));

    return res.json({
      success: true,
      data: rows,
      pagination: { totalRecords, totalPages, currentPage: page, limit },
    });
  } catch (err) {
    console.error("Error fetching SubscriptionInquiries:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load subscription inquiries." });
  }
});

app.delete("/api/admin/subscription-inquiries/:id", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid subscription inquiry ID is required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database connection unavailable." });
    }

    const result = await pool
      .request()
      .input("Id", sql.Int, id)
      .query(`
        IF OBJECT_ID('dbo.SubscriptionInquiries', 'U') IS NULL
          SELECT 0 AS Affected
        ELSE
        BEGIN
          DELETE FROM [dbo].[SubscriptionInquiries] WHERE Id = @Id;
          SELECT @@ROWCOUNT AS Affected;
        END
      `);

    const affected = result.recordset?.[0]?.Affected || 0;
    if (!affected) {
      return res.status(404).json({ success: false, message: "Subscription inquiry not found." });
    }

    return res.json({ success: true, message: "Subscription inquiry deleted successfully." });
  } catch (err) {
    console.error("Error deleting SubscriptionInquiry:", err.message);
    return res.status(500).json({ success: false, message: "Failed to delete subscription inquiry." });
  }
});

app.post("/api/admin/subscription-inquiries/:id/reply", verifyAdminToken, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id || isNaN(id) || id <= 0) {
    return res.status(400).json({ success: false, message: "Valid subscription inquiry ID is required." });
  }

  const { subject, message, toEmail, fullName, companyName, selectedPlan, referenceId } = req.body || {};
  const cleanSubject = String(subject || "").trim();
  const cleanMessage = String(message || "").trim();

  if (!cleanSubject || !cleanMessage) {
    return res.status(400).json({ success: false, message: "Email subject and message body are required." });
  }

  try {
    const pool = await poolPromise;
    let record = null;

    if (pool) {
      const dbRes = await pool
        .request()
        .input("Id", sql.Int, id)
        .query(`
          IF OBJECT_ID('dbo.SubscriptionInquiries', 'U') IS NOT NULL
            SELECT TOP 1 Id, ReferenceId, FullName, BusinessEmail, CompanyName, SelectedPlan
            FROM [dbo].[SubscriptionInquiries]
            WHERE Id = @Id
        `);
      record = dbRes.recordset?.[0] || null;
    }

    const recipientEmail = String(record?.BusinessEmail || toEmail || "").trim().toLowerCase();
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(400).json({ success: false, message: "Valid customer email address not found for this inquiry." });
    }

    const clientName = record?.FullName || fullName || "Valued Partner";
    const clientCompany = record?.CompanyName || companyName || "Your Organisation";
    const planTitle = record?.SelectedPlan || selectedPlan || "SYN ERP 10";
    const refCode = record?.ReferenceId || referenceId || `SUB-${id}`;
    const safeParagraphs = escapeHtml(cleanMessage).replace(/\r?\n/g, "<br/>");

    const replyHtml = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
          <tr>
            <td align="center">
              <table width="620" border="0" cellspacing="0" cellpadding="0" style="max-width: 620px; width: 100%; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="background: linear-gradient(135deg, #0f2a47 0%, #14524a 100%); padding: 20px 26px; border-bottom: 4px solid #f97316;">
                    <div style="font-size: 11px; font-weight: 700; color: #5eead4; text-transform: uppercase; letter-spacing: 0.08em;">
                      Synergy5M ERP Advisory &bull; Ref ${escapeHtml(refCode)}
                    </div>
                    <h2 style="margin: 6px 0 0; color: #ffffff; font-size: 19px;">
                      ${escapeHtml(cleanSubject)}
                    </h2>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 24px 26px;">
                    <p style="margin: 0 0 12px; font-size: 14.5px; color: #0f172a;">
                      Dear <strong>${escapeHtml(clientName)}</strong> (${escapeHtml(clientCompany)}),
                    </p>
                    <div style="background: #f8fafc; border-left: 4px solid #0e7c86; border-radius: 6px; padding: 14px 16px; font-size: 14px; line-height: 1.65; color: #334155; margin-bottom: 18px;">
                      ${safeParagraphs}
                    </div>
                    <p style="margin: 0; font-size: 12.5px; color: #64748b;">
                      Selected Plan: <strong>${escapeHtml(planTitle)}</strong> &bull; Reference: <strong>${escapeHtml(refCode)}</strong>
                    </p>
                    <p style="margin: 14px 0 0; font-size: 13px; color: #475569; line-height: 1.6;">
                      Best regards,<br/>
                      <strong style="color: #0f172a;">Synergy5M ERP Team</strong><br/>
                      <a href="mailto:sales@synergy5m.com" style="color: #0e7c86; text-decoration: none;">sales@synergy5m.com</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    await transporter.sendMail({
      from: `"Synergy5M ERP Advisory" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
      to: recipientEmail,
      replyTo: "sales@synergy5m.com",
      subject: cleanSubject,
      html: replyHtml,
    });

    return res.json({
      success: true,
      message: `Reply email sent successfully to ${recipientEmail}.`,
    });
  } catch (err) {
    console.error("Error replying to SubscriptionInquiry:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to send reply email. Please verify SMTP configuration.",
    });
  }
});

app.post("/api/admin/approve", verifyAdminToken, async (req, res) => {
  const { id, type, email, recipientName } = req.body;
  if (!id || !type || !email) {
    return res.status(400).json({ success: false, message: "Missing required approval params" });
  }

  const generatedPassword = generatePassword(10);
  const isErp = type === "erp";

  const portalUrl = isErp
    ? "https://synergy5m-business-4-profit-platform.azurewebsites.net/Login/Login"
    : "https://synergy5m-business-4-profit-platform.azurewebsites.net/";

  try {
    const pool = await poolPromise;

    // 1. Fetch dynamic role and trial duration details
    let dynamicUserRole = isErp ? "erp" : "buying-selling";
    let trialDays = 30; // Default fallback days
    let trialCompanyLogo = null;
    let hrmHasLogoCol = false;

    if (!isErp) {
      const catResult = await pool.request()
        .input("Id", sql.Int, id)
        .query("SELECT [Category] FROM [dbo].[BusinessEnquiries] WHERE [Id] = @Id");

      if (catResult.recordset.length > 0 && catResult.recordset[0].Category) {
        dynamicUserRole = catResult.recordset[0].Category.trim();
      }
    } else {
      const colCheckRes = await pool.request().query(`
        SELECT
          COL_LENGTH('dbo.TrialRequests', 'CompanyLogo') AS TrialLogoCol,
          COL_LENGTH('dbo.HRM_UserTbl', 'CompanyLogo') AS HrmLogoCol
      `);
      const trialHasLogoCol = Boolean(colCheckRes.recordset?.[0]?.TrialLogoCol);
      hrmHasLogoCol = Boolean(colCheckRes.recordset?.[0]?.HrmLogoCol);

      // Fetch SubscriptionPlan (and optional white-label CompanyLogo) from TrialRequests
      const trialResult = await pool.request()
        .input("Id", sql.Int, id)
        .query(
          trialHasLogoCol
            ? "SELECT [SubscriptionPlan], [CompanyLogo] FROM [dbo].[TrialRequests] WHERE [Id] = @Id"
            : "SELECT [SubscriptionPlan] FROM [dbo].[TrialRequests] WHERE [Id] = @Id"
        );

      if (trialResult.recordset.length > 0) {
        const row = trialResult.recordset[0];
        const trialString = row.SubscriptionPlan || "";
        const match = String(trialString).match(/\d+/);
        if (match) {
          trialDays = parseInt(match[0], 10);
        }
        if (trialHasLogoCol && row.CompanyLogo) {
          trialCompanyLogo = row.CompanyLogo;
        }
      }
    }

    // Calculate dates for email display
    const startDateObj = new Date();
    const endDateObj = new Date();
    endDateObj.setDate(startDateObj.getDate() + trialDays);

    const formatDate = (date) => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const startDateStr = formatDate(startDateObj);
    const endDateStr = formatDate(endDateObj);

    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      // 2. Insert into HRM_UserTbl using dynamic trial days and calculated end date
      const logoColSql = isErp && hrmHasLogoCol ? ", [CompanyLogo]" : "";
      const logoValSql = isErp && hrmHasLogoCol ? ", @CompanyLogo" : "";

      const insertUserSql = `
        INSERT INTO [dbo].[HRM_UserTbl] (
          [username], [password], [AdminApprove], [StartDate],
          [NoOfDays], [EndDate], [IsSubscribed], [CHIEF_ADMIN], [SUPERADMIN],
          [DEPUTY_SUPERADMIN], [ADMIN], [DEPUTY_ADMIN], [USER], [UserRole],
          [MaterialManagement], [SalesAndMarketing], [HRAndAdmin], [AccountAndFinance],
          [Masters], [Dashboard], [ProductionAndQuality], [External_buyer_seller],
          [Emp_Code], [Power_Of_Authority], [NewAssignModule], [NOT_APPLICABLE], [IsActive]${logoColSql}
        ) 
        OUTPUT INSERTED.id
        VALUES (
          @Username, @Password, 1, GETDATE(),
          @NoOfDays, ${isErp ? "DATEADD(day, @NoOfDays, GETDATE())" : "NULL"},  ${!isErp ? 0 : 1}, 0, 0,
          0, 0, 0, 1, @UserRole,
          0, 0, 0, 0,
          0, 1, 0, ${!isErp ? 1 : 0},
          'EMP' + RIGHT('0000' + CAST(ABS(CHECKSUM(NEWID())) % 10000 AS VARCHAR(10)), 4), 
          'User', 0, 0, 1${logoValSql}
        );
      `;

      const userReq = transaction.request()
        .input("Username", sql.NVarChar(150), email.trim().toLowerCase())
        .input("Password", sql.NVarChar(20), generatedPassword)
        .input("UserRole", sql.NVarChar(50), dynamicUserRole)
        // Buying-selling users have no trial period -> NoOfDays = NULL
        // (DATEADD(day, NULL, GETDATE()) also returns NULL, so EndDate = NULL)
        .input("NoOfDays", sql.Int, isErp ? trialDays : null);

      if (isErp && hrmHasLogoCol) {
        userReq.input("CompanyLogo", sql.NVarChar(sql.MAX), trialCompanyLogo || null);
      }

      const userResult = await userReq.query(insertUserSql);

      const newUserId = userResult.recordset[0]?.id;
      if (!newUserId) {
        throw new Error("Failed to retrieve generated UserId from HRM_UserTbl.");
      }

      // 3. Insert assigned modules into HRM_UserDetail
      const moduleFilterCondition = isErp
        ? "WHERE [ModuleCode] <> 'BuySell' AND [IsActive] = 1"
        : "WHERE [ModuleCode] = 'BuySell' AND [IsActive] = 1";

      await transaction.request()
        .input("UserId", sql.Int, newUserId)
        .query(`
          INSERT INTO [dbo].[HRM_UserDetail] ([UserId], [ModuleId], [IsTransferred], [IsActive])
          SELECT @UserId, [ModuleId], 0, 1
          FROM [dbo].[HRM_ModuleMaster]
          ${moduleFilterCondition};
        `);

      // 4. Insert assigned menus into HRM_UserMenuDetail
      const menuFilterCondition = isErp
        ? "WHERE [MenuCode] NOT LIKE 'BuySell%' AND [IsActive] = 1"
        : "WHERE [MenuCode] LIKE 'BuySell%' AND [IsActive] = 1";

      await transaction.request()
        .input("UserId", sql.Int, newUserId)
        .query(`
          INSERT INTO [dbo].[HRM_UserMenuDetail] ([UserId], [ModuleId], [MenuId], [SubMenuId], [IsActive], [IsTransferred])
          SELECT @UserId, [ModuleId], [MenuId], NULL, 1, 0
          FROM [dbo].[MenuMasterTbl]
          ${menuFilterCondition};
        `);

      // 5. Update status in source table
      if (isErp) {
        await transaction.request()
          .input("Id", sql.Int, id)
          .query(`UPDATE [dbo].[TrialRequests] SET TrialStatus = 'Approved' WHERE Id = @Id;`);
      } else {
        await transaction.request()
          .input("Id", sql.Int, id)
          .query(`UPDATE [dbo].[BusinessEnquiries] SET Status = 'Approved', UpdatedAt = GETDATE() WHERE Id = @Id;`);
      }

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }

    // 6. Send Credentials Email with Trial Duration & Dates
    const mailHtml = `
      <div style="font-family: Arial, sans-serif; color: #222; max-width: 600px; border: 1px solid #e0e0e0; border-radius: 8px; padding: 24px; background-color: #ffffff; margin: 0 auto;">
        <h2 style="color: #0b5ed7; margin-top: 0;">Account Approved - Synergy 5M LLP</h2>
        
        <p style="font-size: 14px; line-height: 1.5;">Dear <strong>${escapeHtml(recipientName || "Valued Partner")}</strong>,</p>
        
        <p style="font-size: 14px; line-height: 1.5;">
          Your request for <strong>${isErp ? "SYN ERP 10" : "Buyer-Seller Portal"}</strong> has been officially approved. 
          ${isErp ? `Your trial plan is <strong>${trialDays} Days</strong>, valid from <strong>${escapeHtml(startDateStr)}</strong> to <strong>${escapeHtml(endDateStr)}</strong>.` : ""}
          Your login credentials are ready:
        </p>

        <div style="background: #f7f9fa; border-left: 4px solid #0b5ed7; padding: 16px; margin: 20px 0; border-radius: 0 4px 4px 0;">
          <p style="margin: 0 0 8px 0; font-size: 13.5px;">
            <strong>Login URL:</strong> 
            <a href="${portalUrl}" target="_blank" style="color: #0b5ed7; text-decoration: underline;">${portalUrl}</a>
          </p>
          <p style="margin: 0 0 8px 0; font-size: 13.5px;">
            <strong>Username / Email:</strong> ${escapeHtml(email.trim())}
          </p>
          <p style="margin: 0; font-size: 13.5px;">
            <strong>Temporary Password:</strong> 
            <span style="font-family: monospace; font-size: 15px; background: #ffffff; padding: 3px 8px; border: 1px solid #ccd0d4; border-radius: 4px; font-weight: 600;">${escapeHtml(generatedPassword)}</span>
          </p>
        </div>

        <p style="color: #666; font-size: 13px; margin: 0 0 20px 0;">
          * Please change your password upon your initial login for security purposes.
        </p>

        ${isErp
        ? `
            <div style="margin-top: 24px; padding: 16px; background-color: #f0f7ff; border: 1px dashed #0b5ed7; border-radius: 6px;">
              <h4 style="margin: 0 0 6px 0; color: #0b5ed7; font-size: 14px;">Did you know? Synergy 5M also features a Buyer-Seller Portal</h4>
              <p style="margin: 0 0 10px 0; font-size: 13.5px; line-height: 1.5; color: #444;">
                Alongside your ERP suite, you can list raw materials, post product requirements, and connect directly with verified industrial manufacturers across India on our <strong>Buyer-Seller Portal</strong>.
              </p>
            </div>
            `
        : `
            <div style="margin-top: 24px; padding: 16px; background-color: #fcf9f2; border: 1px dashed #d97706; border-radius: 6px;">
              <h4 style="margin: 0 0 6px 0; color: #b45309; font-size: 14px;">Streamline Factory Operations with SYN ERP 10</h4>
              <p style="margin: 0 0 10px 0; font-size: 13.5px; line-height: 1.5; color: #444;">
                In addition to trading, Synergy 5M offers <strong>SYN ERP 10</strong>—an industrial ERP engineered for end-to-end plant operations covering Material Management, Production, Quality, Sales, and Accounting.
              </p>
            </div>
            `
      }

        <p style="margin-top: 24px; font-size: 12px; color: #888; border-top: 1px solid #eee; padding-top: 14px;">
          This is an automated notification from Synergy 5M LLP. If you have questions, reach out to our team at 
          <a href="mailto:support@synergy5m.com" style="color: #0b5ed7;">support@synergy5m.com</a>.
        </p>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"Synergy5M Approvals" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: email.trim(),
        subject: `Your Account has been Approved - ${isErp ? "SYN ERP 10" : "Buyer_Seller_Portal"}`,
        html: mailHtml,
      });
    } catch (mailErr) {
      console.warn("Mail dispatch error on approve:", mailErr.message);
    }

    return res.json({ success: true, message: "Record approved, account created, and email sent successfully!" });
  } catch (error) {
    console.error("Approve endpoint error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Public endpoint for approved ERP tenants/portals to fetch white-label Company Logo after login
app.get("/api/erp/company-branding", publicFormLimiter, async (req, res) => {
  const cleanUser = String(req.query.username || req.query.email || "").trim().toLowerCase();
  if (!cleanUser) {
    return res.status(400).json({ success: false, message: "Username or email is required." });
  }

  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(503).json({ success: false, message: "Database unavailable." });
    }

    const colRes = await pool.request().query(`
      SELECT
        COL_LENGTH('dbo.HRM_UserTbl', 'CompanyLogo') AS HrmLogoCol,
        COL_LENGTH('dbo.TrialRequests', 'CompanyLogo') AS TrialLogoCol
    `);
    const hrmHasLogo = Boolean(colRes.recordset?.[0]?.HrmLogoCol);
    const trialHasLogo = Boolean(colRes.recordset?.[0]?.TrialLogoCol);

    const hrmQuery = hrmHasLogo
      ? `SELECT TOP 1 username, CompanyLogo FROM [dbo].[HRM_UserTbl] WHERE LOWER(LTRIM(RTRIM(username))) = @Username AND IsActive = 1`
      : `SELECT TOP 1 username, CAST(NULL AS NVARCHAR(MAX)) AS CompanyLogo FROM [dbo].[HRM_UserTbl] WHERE LOWER(LTRIM(RTRIM(username))) = @Username AND IsActive = 1`;

    const trialQuery = trialHasLogo
      ? `SELECT TOP 1 CompanyName, CompanyLogo FROM [dbo].[TrialRequests] WHERE LOWER(LTRIM(RTRIM(Email))) = @Username AND TrialStatus = 'Approved' ORDER BY Id DESC`
      : `SELECT TOP 1 CompanyName, CAST(NULL AS NVARCHAR(MAX)) AS CompanyLogo FROM [dbo].[TrialRequests] WHERE LOWER(LTRIM(RTRIM(Email))) = @Username AND TrialStatus = 'Approved' ORDER BY Id DESC`;

    const [hrmRes, trialRes] = await Promise.all([
      pool.request().input("Username", sql.NVarChar(150), cleanUser).query(hrmQuery),
      pool.request().input("Username", sql.NVarChar(150), cleanUser).query(trialQuery),
    ]);

    const hrmRow = hrmRes.recordset?.[0];
    const trialRow = trialRes.recordset?.[0];
    const companyLogo = (hrmRow && hrmRow.CompanyLogo) || (trialRow && trialRow.CompanyLogo) || null;
    const companyName = (trialRow && trialRow.CompanyName) || null;

    return res.json({
      success: true,
      username: cleanUser,
      companyName,
      companyLogo,
    });
  } catch (err) {
    console.warn("ERP company branding lookup error:", err.message);
    return res.status(500).json({ success: false, message: "Failed to load company branding." });
  }
});

app.post("/api/admin/reject", verifyAdminToken, async (req, res) => {
  const { id, type, email, recipientName, reason } = req.body;
  if (!id || !type || !email || !reason) {
    return res.status(400).json({ success: false, message: "Missing required rejection parameters or reason" });
  }

  try {
    const pool = await poolPromise;

    if (type === "erp") {
      await pool.request()
        .input("Id", sql.Int, id)
        .input("Reason", sql.NVarChar(sql.MAX), reason)
        .query(`UPDATE [dbo].[TrialRequests] SET TrialStatus = 'Rejected', Remarks = ISNULL(Remarks + ' | ', '') + 'Rejection Reason: ' + @Reason WHERE Id = @Id;`);
    } else {
      await pool.request()
        .input("Id", sql.Int, id)
        .query(`UPDATE [dbo].[BusinessEnquiries] SET Status = 'Rejected', UpdatedAt = GETDATE() WHERE Id = @Id;`);
    }

    const mailHtml = `
      <div style="font-family: Arial, sans-serif; color: #222; max-width: 600px; border: 1px solid #f1c1c1; border-radius: 8px; padding: 24px;">
        <h2 style="color: #d9534f;">Request Update - Synergy 5M</h2>
        <p>Dear <strong>${recipientName || "Valued User"}</strong>,</p>
        <p>Thank you for your interest in <strong>${type === "erp" ? "SYN ERP 10" : "Synergy Buyer_Seller_Portal"}</strong>.</p>
        <p>After reviewing your submission, your request could not be approved at this moment.</p>
        <div style="background: #fdf7f7; border-left: 4px solid #d9534f; padding: 15px; margin: 20px 0;">
          <p style="margin: 0 0 6px 0;"><strong>Reason provided by Verification Team:</strong></p>
          <p style="margin: 0; color: #555;">${reason}</p>
        </div>
        <p>If you believe this was an error or wish to provide updated verification details, please reply directly to this email.</p>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"Synergy5M Verification Desk" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: email.trim(),
        cc: ["accounts@synergy5m.com"],
        subject: `Update Regarding Your Synergy 5M Request: Rejected`,
        html: mailHtml,
      });
    } catch (mailErr) {
      console.warn("Mail dispatch error on reject:", mailErr.message);
    }

    return res.json({ success: true, message: "Request rejected and rejection email sent successfully." });
  } catch (error) {
    console.error("Reject endpoint error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// Demo Request Admin Endpoints (Using shared poolPromise)
// -------------------------------------------------------------

// GET /api/admin/demo-requests (Paginated & Filtered)
app.get('/api/admin/demo-requests', verifyAdminToken, async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.max(parseInt(req.query.limit, 10) || 10, 1);
  const statusFilter = (req.query.status || 'All').trim();
  const offset = (page - 1) * limit;

  try {
    const pool = await poolPromise;
    if (!pool) throw new Error("Database pool not available");

    let request = pool.request()
      .input('Offset', sql.Int, offset)
      .input('Limit', sql.Int, limit);

    let whereClause = "WHERE 1=1";
    if (statusFilter !== 'All') {
      request.input('StatusFilter', sql.NVarChar, statusFilter);
      whereClause += " AND [DemoStatus] = @StatusFilter";
    }

    const result = await request.query(`
            SELECT [Id], [fullName], [Email], [BusinessEmail], [CompanyName], [OfficialMobile], [PreferredDate], [TimeSlot], [MeetingPlatform], [Requirement], [DemoStatus], [CreatedAt], [UpdatedAt],
                   COUNT(*) OVER() AS TotalCount
            FROM [dbo].[DemoRequests]
            ${whereClause}
            ORDER BY [CreatedAt] DESC
            OFFSET @Offset ROWS
            FETCH NEXT @Limit ROWS ONLY;
        `);

    const records = result.recordset;
    const totalRecords = records.length > 0 ? records[0].TotalCount : 0;
    const totalPages = Math.ceil(totalRecords / limit);

    res.status(200).json({
      success: true,
      data: records,
      pagination: {
        totalRecords,
        totalPages,
        currentPage: page,
        limit
      }
    });
  } catch (error) {
    console.error('Error fetching demo requests:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/demo-requests/:id/approve
app.post('/api/admin/demo-requests/:id/approve', verifyAdminToken, async (req, res) => {
  const { id } = req.params;
  const { meetingDate, meetingTime, meetingLink, hostName, ccEmails } = req.body;

  try {
    const pool = await poolPromise;
    if (!pool) throw new Error("Database pool not available");

    // 1. Fetch user details and current DemoStatus
    const userResult = await pool.request()
      .input('Id', sql.Int, id)
      .query('SELECT Email, BusinessEmail, fullName, DemoStatus FROM [dbo].[DemoRequests] WHERE Id = @Id');

    if (userResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Demo request not found' });
    }

    const user = userResult.recordset[0];

    // Validation: Check if already submitted or done
    if (user.DemoStatus === 'Submitted' || user.DemoStatus === 'Done') {
      return res.status(400).json({
        error: `Meeting email is already submitted. Current status is '${user.DemoStatus}'.`
      });
    }

    const targetEmail = user.BusinessEmail && user.BusinessEmail.trim() !== ''
      ? user.BusinessEmail
      : user.Email;

    if (!targetEmail) {
      return res.status(400).json({ error: 'No valid email address found for this user.' });
    }

    // 2. Update DemoStatus to 'Submitted'
    await pool.request()
      .input('Id', sql.Int, id)
      .query("UPDATE [dbo].[DemoRequests] SET [DemoStatus] = 'Submitted', [UpdatedAt] = GETDATE() WHERE [Id] = @Id");

    // 3. Send Email to User with CC
    const mailOptions = {
      from: `"Synergy Support" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
      to: targetEmail,
      cc: ccEmails && ccEmails.length > 0 ? ccEmails : ['sales@synergy5m.com', 'accounts@synergy5m.com'],
      subject: 'Your Demo is Approved - Meeting Details Inside',
      html: `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #333333; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
        
        <!-- Header Banner Area -->
        <div style="text-align: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 15px; margin-bottom: 20px;">
            <h2 style="color: #14524A; margin: 0; font-size: 22px;">Synergy5M LLP</h2>
            <p style="color: #64748b; font-size: 13px; margin: 5px 0 0 0;">Enterprise Resource Planning & Business Solutions</p>
        </div>

        <h3 style="color: #1e293b; font-size: 18px;">Hello ${user.fullName},</h3>
        
        <p style="font-size: 14px; color: #475569;">
            Thank you for booking a live software demonstration with Synergy5M! We are thrilled to show you how our platform can streamline your manufacturing and operational workflow.
        </p>

        <p style="font-size: 14px; color: #475569;">
            Your demo request has been reviewed and officially approved. Below are your scheduled session credentials:
        </p>

        <!-- Meeting Details Box -->
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #14524A; padding: 18px; border-radius: 6px; margin: 20px 0;">
            <ul style="list-style-type: none; padding-left: 0; margin: 0;">
                <li style="margin-bottom: 10px; font-size: 14px;"><strong>📅 Scheduled Date:</strong> ${meetingDate}</li>
                <li style="margin-bottom: 10px; font-size: 14px;"><strong>⏰ Time Slot:</strong> ${meetingTime}</li>
                <li style="margin-bottom: 10px; font-size: 14px;"><strong>👤 Session Host / Presenter:</strong> ${hostName}</li>
                <li style="font-size: 14px;"><strong>🔗 Access Link:</strong> <a href="${meetingLink}" target="_blank" style="color: #0b5ed7; text-decoration: underline;">Join Virtual Conference</a></li>
            </ul>
        </div>

        <!-- Additional Professional Guidance / Next Steps -->
        <div style="background-color: #fefce8; border: 1px solid #fde047; padding: 15px; border-radius: 6px; margin-bottom: 20px;">
            <h4 style="margin: 0 0 6px 0; color: #854d0e; font-size: 13.5px;">💡 Tips for a Productive Session:</h4>
            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: #713f12;">
                <li>Please join 2–3 minutes prior to test your audio and video settings.</li>
                <li>Feel free to have key stakeholders or department heads join the call.</li>
                <li>Keep a list of your specific operational requirements or questions handy.</li>
            </ul>
        </div>

        <p style="font-size: 14px; color: #475569;">
            If you need to reschedule or have any immediate queries before the session, simply reply directly to this email or contact our support team.
        </p>

        <p style="font-size: 14px; color: #475569; margin-bottom: 30px;">
            We look forward to connecting with you soon!
        </p>

        <p style="font-size: 14px; color: #1e293b; margin: 0;">Warm regards,</p>
        <p style="font-size: 14px; font-weight: bold; color: #14524A; margin: 4px 0 0 0;">The Synergy5M Demo & Support Team</p>

        <!-- Footer Note -->
        <div style="border-top: 1px solid #f1f5f9; margin-top: 25px; padding-top: 15px; text-align: center;">
            <p style="font-size: 11.5px; color: #94a3b8; margin: 0;">
                This is an automated administrative notification from Synergy5M LLP. Please do not share personal credentials publicly.
            </p>
        </div>
    </div>
`
    };

    await transporter.sendMail(mailOptions);
    res.status(200).json({ message: 'Demo approved and email sent successfully.' });
  } catch (error) {
    console.error('Error approving demo:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/demo-requests/:id/feedback
// (The old duplicate of this route has been removed - Express only ever used the first one.)
app.post('/api/admin/demo-requests/:id/feedback', verifyAdminToken, async (req, res) => {
  const { id } = req.params;

  try {
    const pool = await poolPromise;
    if (!pool) throw new Error("Database pool not available");

    const userResult = await pool.request()
      .input('Id', sql.Int, id)
      .query('SELECT Email, BusinessEmail, fullName, DemoStatus FROM [dbo].[DemoRequests] WHERE Id = @Id');

    if (userResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Demo request not found' });
    }

    const user = userResult.recordset[0];

    // Validation: Check if demo is already given / done
    if (user.DemoStatus === 'Done') {
      return res.status(400).json({ error: 'The demo is already given (marked as Done).' });
    }

    const targetEmail = user.BusinessEmail || user.Email;

    // Update status to 'Done'
    await pool.request()
      .input('Id', sql.Int, id)
      .query("UPDATE [dbo].[DemoRequests] SET [DemoStatus] = 'Done', [UpdatedAt] = GETDATE() WHERE [Id] = @Id");

    // Send Feedback Form Email
    const feedbackUrl = `https://docs.google.com/forms/d/e/1FAIpQLSfOjo33zKew6F9sGSm1yjPDX9W48rDCSlDjndpv5C2uNPz2qA/viewform?usp=publish-editor`;
    const mailOptions = {
      from: `"Synergy Support" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
      to: targetEmail,
      subject: 'We value your feedback on the demo',
      html: `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #333333; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
        
        <!-- Header Banner Area -->
        <div style="text-align: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 15px; margin-bottom: 20px;">
            <h2 style="color: #14524A; margin: 0; font-size: 22px;">Synergy5M LLP</h2>
            <p style="color: #64748b; font-size: 13px; margin: 5px 0 0 0;">Enterprise Resource Planning & Business Solutions</p>
        </div>

        <h3 style="color: #1e293b; font-size: 18px;">Hello ${user.fullName},</h3>
        
        <p style="font-size: 14px; color: #475569;">
            Thank you for taking the time to attend our live product demonstration today. We hope you found the session insightful and that you could see how Synergy5M can add value to your operations!
        </p>

        <p style="font-size: 14px; color: #475569;">
            We are constantly striving to improve our presentations and platform features. Your feedback matters greatly to us—could you please spare just 2 minutes to share your thoughts?
        </p>

        <!-- Call-to-Action Button Box -->
        <div style="text-align: center; margin: 30px 0;">
            <a href="${feedbackUrl}" target="_blank" style="background-color: #059669; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(5, 150, 105, 0.2);">
                ✨ Share Your Feedback
            </a>
        </div>

        <p style="font-size: 13.5px; color: #64748b; text-align: center;">
            If the button above doesn't work, you can copy and paste this link into your browser:<br/>
            <a href="${feedbackUrl}" target="_blank" style="color: #0b5ed7; word-break: break-all; font-size: 12px;">${feedbackUrl}</a>
        </p>

        <p style="font-size: 14px; color: #475569; margin-top: 30px;">
            If you have any follow-up technical questions or require a custom proposal, please feel free to reply directly to this email.
        </p>

        <p style="font-size: 14px; color: #1e293b; margin: 0;">Thank you once again,</p>
        <p style="font-size: 14px; font-weight: bold; color: #14524A; margin: 4px 0 0 0;">The Synergy5M Team</p>

        <!-- Footer Note -->
        <div style="border-top: 1px solid #f1f5f9; margin-top: 25px; padding-top: 15px; text-align: center;">
            <p style="font-size: 11.5px; color: #94a3b8; margin: 0;">
                This is an automated post-demo notification from Synergy5M LLP.
            </p>
        </div>
    </div>
`
    };

    await transporter.sendMail(mailOptions);
    res.status(200).json({ message: 'Status updated to Done and feedback email sent.' });
  } catch (error) {
    console.error('Error sending feedback mail:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get unique categories for Buying and Selling Enquiries
app.get('/api/enquiry-categories', async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ error: "Database connection not available" });

    const result = await pool.request().query(`
            SELECT DISTINCT ProdCat AS Category FROM [dbo].[BuyingEnquiryTbl] WHERE ProdCat IS NOT NULL AND LTRIM(RTRIM(ProdCat)) <> ''
            UNION
            SELECT DISTINCT ItemCat AS Category FROM [dbo].[SellingEnquiryTbl] WHERE ItemCat IS NOT NULL AND LTRIM(RTRIM(ItemCat)) <> ''
            UNION
            SELECT DISTINCT Category AS Category FROM [dbo].[CollectiveProducts] WHERE Category IS NOT NULL AND LTRIM(RTRIM(Category)) <> ''
            UNION
            SELECT DISTINCT Category AS Category FROM [dbo].[Potential_Vendor] WHERE Category IS NOT NULL AND LTRIM(RTRIM(Category)) <> ''
            ORDER BY Category ASC
        `);

    const categories = result.recordset.map(row => row.Category);
    return res.json(categories);
  } catch (err) {
    console.error("Error fetching enquiry categories:", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// 1. Get Buying Enquiries (with optional Category filter & Mapped Email)
app.get('/api/buying', verifyAdminToken, async (req, res) => {
  try {
    const { category } = req.query;
    const pool = await poolPromise;
    let query = `
            SELECT b.*, u.username AS UserEmail 
            FROM [dbo].[BuyingEnquiryTbl] b
            LEFT JOIN [dbo].[HRM_UserTbl] u ON b.UID = u.id
            WHERE b.IsActive = 1
        `;

    const request = pool.request();
    if (category) {
      query += ` AND b.ProdCat = @category`;
      request.input('category', sql.VarChar, category);
    }

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Get Selling Enquiries (with optional Category filter & Mapped Email)
app.get('/api/selling', verifyAdminToken, async (req, res) => {
  try {
    const { category } = req.query;
    const pool = await poolPromise;
    let query = `
            SELECT s.*, u.username AS UserEmail 
            FROM [dbo].[SellingEnquiryTbl] s
            LEFT JOIN [dbo].[HRM_UserTbl] u ON s.UID = u.id
            WHERE s.IsActive = 1
        `;

    const request = pool.request();
    if (category) {
      query += ` AND s.ItemCat = @category`;
      request.input('category', sql.VarChar, category);
    }

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Potential Vendors filtered by Category (Robust against case, spaces, and null IsActive)
app.get('/api/potential-vendors', verifyAdminToken, async (req, res) => {
  try {
    const { category } = req.query;
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ error: "Database connection not available" });

    let query = `
            SELECT * FROM [dbo].[Potential_Vendor] 
            WHERE (IsActive = 1 OR IsActive IS NULL)
        `;

    const request = pool.request();
    if (category) {
      query += ` AND UPPER(LTRIM(RTRIM(Category))) = UPPER(LTRIM(RTRIM(@category)))`;
      request.input('category', sql.VarChar, category);
    }

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error("Error fetching potential vendors:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get Collective Buying Enquiries for EnquiryMapper (Submit Offer dispatch)
app.get('/api/collective-enquiries-for-vendors', verifyAdminToken, async (req, res) => {
  try {
    const { category } = req.query;
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ error: "Database connection not available" });

    let query = `
            SELECT 
                ce.Id,
                ce.ProductId,
                ce.ProductName,
                COALESCE(cp.Category, 'General Industrial') AS ProdCat,
                COALESCE(cp.Category, 'General Industrial') AS Category,
                cp.GradeVariant,
                ce.RequiredQuantity AS ReqQty,
                ce.RequiredQuantity,
                ce.Uom,
                ce.DeliveryLocation AS DelLoc,
                ce.DeliveryLocation,
                ce.TargetDeliveryDate AS ReqDelDate,
                ce.TargetDeliveryDate,
                ce.CompanyName,
                ce.ContactPerson,
                ce.Email,
                ce.Phone,
                ce.Comments,
                ce.Status,
                ce.CreatedAt
            FROM [dbo].[CollectiveEnquiries] ce
            LEFT JOIN [dbo].[CollectiveProducts] cp ON ce.ProductId = cp.Id
            WHERE (ce.Status = 'Submitted' OR ce.Status = 'In Review' OR ce.Status IS NULL OR ce.Status = 'Allocated to Pool')
        `;

    const request = pool.request();
    if (category) {
      query += ` AND UPPER(LTRIM(RTRIM(COALESCE(cp.Category, '')))) = UPPER(LTRIM(RTRIM(@category)))`;
      request.input('category', sql.VarChar, category);
    }

    query += ` ORDER BY ce.Id DESC`;

    const result = await request.query(query);
    return res.json(result.recordset || []);
  } catch (err) {
    console.error("Error fetching collective enquiries for vendors:", err);
    return res.status(500).json({ error: err.message });
  }
});
// Helper function for professional HTML email structure


// If using ES modules / React, or use require in Node.js: 

const generateStyledEmailHtml = (recipientName, enquiryTitle, detailsHtml, isBuyerLead, customIntro, customCtaUrl, customCtaText) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${enquiryTitle} - Synergy5M LLP</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #fff7ed; font-family: 'Inter', Helvetica, Arial, sans-serif; color: #334155;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fff7ed; padding: 30px 0;">
            <tr>
                <td align="center">
                    <table width="650" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(249, 115, 22, 0.08); border: 1px solid #fed7aa;">
                        
                        <!-- Top Orange & White Header Banner -->
                       <tr>
                            <td style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 22px 30px; text-align: left;">
                                <table width="100%" border="0" cellspacing="0" cellpadding="0">
                                    <tr>
                                        <td width="55" style="vertical-align: middle;">
                                            <div style="width: 48px; height: 48px; background: #ffffff; border-radius: 5%; box-shadow: 0 2px 8px rgba(0,0,0,0.15); border: 2px solid #ffffff; text-align: center; line-height: 48px; overflow: hidden;">
                                              <img src="https://synergy5m.com/static/media/synlogo.dec9f1f0bc07e146500b.png" alt="Synergy5M Logo" style="width: 65px; height: 65px; object-fit: contain; vertical-align: middle;" />
                                 </div>
                                        </td>
                                        <td style="vertical-align: middle; padding-left: 14px;">
                                            <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.5px; text-shadow: 0 1px 2px rgba(0,0,0,0.1);">Synergy5M LLP</h1>
                                            <p style="color: #ffedd5; margin: 2px 0 0 0; font-size: 12.5px; font-weight: 500;">Verified B2B Global Trade & Supply Chain</p>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>

                        <!-- Main Content Area -->
                        <tr>
                            <td style="padding: 20px 40px 30px 40px;">
                                <h2 style="color: #1e293b; font-size: 20px; margin-top: 5px; margin-bottom: 14px; font-weight: 600;">
                                    Hello ${recipientName || 'Valued Partner'},
                                </h2>
                                
                                <p style="font-size: 14.5px; line-height: 1.6; color: #475569; margin-bottom: 24px;">
                                    ${customIntro || (isBuyerLead
      ? `We have identified a new purchase requirement matching your business profile and product category. Please review the specifications below and submit your competitive quotation.`
      : `We have an active product offering available in your category. Please review the offer specifications below if interested in procurement.`
    )}
                                </p>

                                <!-- Specification Card Grid -->
                                <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fffaf5; border: 1px solid #fed7aa; border-radius: 12px; margin-bottom: 28px;">
                                    <tr>
                                        <td style="padding: 22px;">
                                            <table width="100%" border="0" cellspacing="0" cellpadding="8" style="font-size: 14px;">
                                                ${detailsHtml}
                                            </table>
                                        </td>
                                    </tr>
                                </table>

                                <!-- Call to Action Buttons -->
                                <table width="100%" border="0" cellspacing="0" cellpadding="0" style="text-align: center; margin-bottom: 28px;">
                                    <tr>
                                        <td>
                                            <a href="${customCtaUrl || 'https://synergy5m-business-4-profit-platform.azurewebsites.net/'}" target="_blank" style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); color: #ffffff; padding: 13px 26px; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(249, 115, 22, 0.35); margin-right: 12px;">
                                                ${customCtaText || '🚀 View & Respond Now'}
                                            </a>
                                            <a href="https://synergy5m.com/" target="_blank" style="background: linear-gradient(135deg, #334155 0%, #1e293b 100%); color: #ffffff; padding: 13px 26px; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(51, 65, 85, 0.35);">
                                                🌐 Synergy Web
                                            </a>
                                        </td>
                                    </tr>
                                </table>

                                <!-- Trade Safety Advisory -->
                                <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; margin-bottom: 20px;">
                                    <tr>
                                        <td style="padding: 14px 18px; font-size: 12.5px; color: #92400e; line-height: 1.5;">
                                            <strong>⚠️ Trade Safety Advisory:</strong> Stick to secure payment instruments such as Letter of Credit (LC) and complete due diligence on trading partners.
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>

                        <!-- Footer -->
                        <tr>
                            <td style="background-color: #fffaf5; padding: 22px 40px; border-top: 1px solid #fed7aa; text-align: center; font-size: 12px; color: #64748b; line-height: 1.5;">
                                <p style="margin: 0 0 4px 0; font-weight: 600; color: #334155;">Synergy5M LLP & Trade Network</p>
                                <p style="margin: 0; color: #94a3b8;">Pune, Maharashtra, India | sales@synergy5m.com</p>
                            </td>
                        </tr>

                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>
    `;
};

// Combined Email Dispatcher for Buying/Selling Enquiries to Potential Vendors
app.post('/api/send-enquiry-email', verifyAdminToken, async (req, res) => {
  const { buyerEnqIds, sellerEnqIds, collectiveEnqIds, vendorIds, mode, enquiriesData } = req.body;

  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ error: "Database connection not available" });

    // Clean and validate vendor IDs
    const cleanVendorIds = (Array.isArray(vendorIds) ? vendorIds : [])
      .map(v => parseInt(v, 10))
      .filter(v => !isNaN(v) && v > 0);

    if (cleanVendorIds.length === 0) {
      return res.status(400).json({ error: "Please select at least one vendor." });
    }

    // Fetch selected vendors in ONE bulk query
    const vReq = pool.request();
    cleanVendorIds.forEach((id, idx) => vReq.input(`vid_${idx}`, sql.Int, id));
    const vQuery = `SELECT * FROM [dbo].[Potential_Vendor] WHERE Id IN (${cleanVendorIds.map((_, idx) => `@vid_${idx}`).join(', ')})`;
    const vRes = await vReq.query(vQuery);
    const vendors = vRes.recordset.filter(v => v.Email && v.Email.includes('@'));

    if (vendors.length === 0) {
      return res.status(400).json({ error: "None of the selected vendors have a valid email address." });
    }

    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";

    // =========================================================================
    // Mode 1: Send Buying Enquiries to Selected Vendors
    // =========================================================================
    if (mode === 'vendor-buying' && buyerEnqIds) {
      const cleanBuyerIds = (Array.isArray(buyerEnqIds) ? buyerEnqIds : [])
        .map(b => parseInt(b, 10))
        .filter(b => !isNaN(b) && b > 0);

      if (cleanBuyerIds.length === 0) {
        return res.status(400).json({ error: "No valid buying enquiries selected." });
      }

      const bReq = pool.request();
      cleanBuyerIds.forEach((id, idx) => bReq.input(`bid_${idx}`, sql.Int, id));
      const bQuery = `
                SELECT b.*, u.username as UserEmail 
                FROM [dbo].[BuyingEnquiryTbl] b 
                LEFT JOIN [dbo].[HRM_UserTbl] u ON b.UID = u.id 
                WHERE b.Id IN (${cleanBuyerIds.map((_, idx) => `@bid_${idx}`).join(', ')})
            `;
      const bRes = await bReq.query(bQuery);
      const buyers = bRes.recordset;

      if (buyers.length === 0) {
        return res.status(400).json({ error: "Selected buying enquiries not found." });
      }

      const tasks = [];
      for (const buyer of buyers) {
        const detailsRows = `
                    <tr><td style="color: #ea580c; width: 35%; font-weight: 600;">Enquiry No:</td><td style="color: #1e293b; font-weight: 700;">${escapeHtml(buyer.EnqNo || 'N/A')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Product Name:</td><td style="color: #1e293b; font-weight: 700;">${escapeHtml(buyer.ProdName)}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Category:</td><td style="color: #334155;">${escapeHtml(buyer.ProdCat || 'N/A')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Grade / Specs:</td><td style="color: #334155;">${escapeHtml(buyer.Grade || 'Standard')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">HSN:</td><td style="color: #334155;">${escapeHtml(buyer.HSN || 'Standard')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Payment Terms:</td><td style="color: #334155;">${escapeHtml(buyer.PayTerms || 'Standard')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Required Qty:</td><td style="color: #ea580c; font-weight: 700;">${escapeHtml(buyer.ReqQty)} ${escapeHtml(buyer.UOM)}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Delivery Location:</td><td style="color: #334155;">${escapeHtml(buyer.DelLoc || 'CIF')} (${escapeHtml(buyer.ReqDelDate || 'Domestic')})</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Region:</td><td style="color: #334155;">${escapeHtml(buyer.DomImport || 'Standard')}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Enquiry Valid Till:</td><td style="color: #334155;">${escapeHtml(buyer.EnqValDate || 'Standard')}</td></tr>
                `;

        for (const vendor of vendors) {
          const mailHtml = generateStyledEmailHtml(
            vendor.Contact_Person || vendor.Company_Name,
            'Purchase Requirement Inquiry',
            detailsRows,
            true
          );

          const buyingCc = [salesEmail, buyer.UserEmail].filter(
            (em, idx, arr) => em && em.toLowerCase() !== (vendor.Email || '').toLowerCase() && arr.indexOf(em) === idx
          );

          tasks.push({
            to: vendor.Email,
            mailOptions: {
              from: process.env.SMTP_USER || "sales@synergy5m.com",
              to: vendor.Email,
              cc: buyingCc.length > 0 ? buyingCc : undefined,
              subject: `New Buy Lead: ${buyer.ProdName} (${buyer.ReqQty} ${buyer.UOM})`,
              html: mailHtml
            }
          });
        }
      }

      // Immediately send HTTP success response to prevent ANY gateway timeout
      res.json({
        success: true,
        totalVendors: vendors.length,
        totalEmails: tasks.length,
        message: `Buying enquiries successfully dispatched to ${vendors.length} selected vendor${vendors.length === 1 ? '' : 's'}!`
      });

      // Dispatch emails asynchronously in background
      dispatchEmailTasksInBackground(tasks, 'Vendor-Buying');
      return;
    }

    // =========================================================================
    // Mode 2: Send Selling Enquiries to Selected Vendors
    // =========================================================================
    if (mode === 'vendor-selling' && sellerEnqIds) {
      const cleanSellerIds = (Array.isArray(sellerEnqIds) ? sellerEnqIds : [])
        .map(s => parseInt(s, 10))
        .filter(s => !isNaN(s) && s > 0);

      if (cleanSellerIds.length === 0) {
        return res.status(400).json({ error: "No valid selling enquiries selected." });
      }

      const sReq = pool.request();
      cleanSellerIds.forEach((id, idx) => sReq.input(`sid_${idx}`, sql.Int, id));
      const sQuery = `
                SELECT s.*, u.username as UserEmail 
                FROM [dbo].[SellingEnquiryTbl] s 
                LEFT JOIN [dbo].[HRM_UserTbl] u ON s.UID = u.id 
                WHERE s.Id IN (${cleanSellerIds.map((_, idx) => `@sid_${idx}`).join(', ')})
            `;
      const sRes = await sReq.query(sQuery);
      const sellers = sRes.recordset;

      if (sellers.length === 0) {
        return res.status(400).json({ error: "Selected selling enquiries not found." });
      }

      const tasks = [];
      for (const seller of sellers) {
        const detailsRows = `
                    <tr><td style="color: #ea580c; width: 35%; font-weight: 600;">Offer No:</td><td style="color: #1e293b; font-weight: 700;">${seller.OfferNo || 'N/A'}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Product Name:</td><td style="color: #1e293b; font-weight: 700;">${seller.ProdName}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Category:</td><td style="color: #334155;">${seller.ItemCat || 'N/A'}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Grade:</td><td style="color: #334155;">${seller.Grade || 'Standard'}</td></tr>
                    <tr><td style="color: #ea580c; font-weight: 600;">Quantity Offered:</td><td style="color: #ea580c; font-weight: 700;">${seller.QuantityOffered} ${seller.UOM}</td></tr>
                `;

        for (const vendor of vendors) {
          const mailHtml = generateStyledEmailHtml(
            vendor.Contact_Person || vendor.Company_Name,
            'Product Offering Notice',
            detailsRows,
            false
          );

          const sellingCc = [salesEmail, seller.UserEmail].filter(
            (em, idx, arr) => em && em.toLowerCase() !== (vendor.Email || '').toLowerCase() && arr.indexOf(em) === idx
          );

          tasks.push({
            to: vendor.Email,
            mailOptions: {
              from: process.env.SMTP_USER || "sales@synergy5m.com",
              to: vendor.Email,
              cc: sellingCc.length > 0 ? sellingCc : undefined,
              subject: `New Selling Offer: ${seller.ProdName} (${seller.QuantityOffered} ${seller.UOM})`,
              html: mailHtml
            }
          });
        }
      }

      res.json({
        success: true,
        totalVendors: vendors.length,
        totalEmails: tasks.length,
        message: `Selling offers successfully dispatched to ${vendors.length} selected vendor${vendors.length === 1 ? '' : 's'}!`
      });

      dispatchEmailTasksInBackground(tasks, 'Vendor-Selling');
      return;
    }

    // =========================================================================
    // Mode 3: Send Collective Buying Enquiries to Selected Category Vendors to Submit Offer
    // =========================================================================
    if (mode === 'submit-offer' || mode === 'vendor-collective') {
      let enquiriesToProcess = [];

      // If full enquiry objects passed directly from frontend, use them
      if (Array.isArray(enquiriesData) && enquiriesData.length > 0) {
        enquiriesToProcess = enquiriesData;
      } else {
        const rawEnqIds = collectiveEnqIds || buyerEnqIds || [];
        const cleanEnqIds = (Array.isArray(rawEnqIds) ? rawEnqIds : [])
          .map(e => parseInt(e, 10))
          .filter(e => !isNaN(e) && e > 0);

        if (cleanEnqIds.length > 0) {
          const eReq = pool.request();
          cleanEnqIds.forEach((id, idx) => eReq.input(`eid_${idx}`, sql.Int, id));
          const eQuery = `
                        SELECT ce.*, cp.Category AS ProdCat, cp.GradeVariant 
                        FROM [dbo].[CollectiveEnquiries] ce 
                        LEFT JOIN [dbo].[CollectiveProducts] cp ON ce.ProductId = cp.Id 
                        WHERE ce.Id IN (${cleanEnqIds.map((_, idx) => `@eid_${idx}`).join(', ')})
                    `;
          const eRes = await eReq.query(eQuery);
          enquiriesToProcess = eRes.recordset;
        }
      }

      if (enquiriesToProcess.length === 0) {
        return res.status(400).json({ error: "No valid enquiry requirements selected." });
      }

      // 1. Calculate Aggregate Summary across all combined buyer requirements
      let totalAggregatedQuantity = 0;
      const uom = enquiriesToProcess[0]?.Uom || enquiriesToProcess[0]?.uom || 'MT';
      const prodName = enquiriesToProcess[0]?.ProductName || enquiriesToProcess[0]?.productName || 'Industrial Product';
      const prodCat = enquiriesToProcess[0]?.ProdCat || enquiriesToProcess[0]?.Category || enquiriesToProcess[0]?.category || 'Industrial';
      const grade = enquiriesToProcess[0]?.GradeVariant || enquiriesToProcess[0]?.Grade || enquiriesToProcess[0]?.grade || 'Commercial Grade';
      const prodId = enquiriesToProcess[0]?.ProductId || enquiriesToProcess[0]?.productId;

      const uniqueDestinations = new Set();
      enquiriesToProcess.forEach(e => {
        const q = parseFloat(e.RequiredQuantity || e.ReqQty || e.quantity || 0) || 0;
        totalAggregatedQuantity += q;
        const loc = e.DeliveryLocation || e.DelLoc || e.region;
        if (loc) uniqueDestinations.add(loc);
      });

      const deliveryDestinationsSummary = Array.from(uniqueDestinations).join(', ') || 'As per buyer network';

      // 2. Specific Itemized Table of all combined buyer requirements
      const buyerRowsHtml = enquiriesToProcess.map((enq, idx) => {
        const enqRef = enq.Id || enq.id ? `#CE-${enq.Id || enq.id}` : `Ref #${idx + 1}`;
        const buyerName = 'Verified  Buyer from ';
        const loc = enq.DeliveryLocation || enq.DelLoc || enq.region || 'Standard Dock';
        const q = enq.RequiredQuantity || enq.ReqQty || enq.quantity || '-';
        const targetDate = enq.TargetDeliveryDate || enq.targetDeliveryDate;
        const targetDateStr = targetDate
          ? new Date(targetDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : 'Open / Flexible';
        const remarks = enq.Comments || enq.comments;

        return `
                    <tr style="border-bottom: 1px solid #fed7aa; background-color: ${idx % 2 === 0 ? '#ffffff' : '#fffaf5'};">
                        <td style="padding: 10px; font-weight: 700; color: #ea580c; white-space: nowrap;">${enqRef}</td>
                        <td style="padding: 10px; color: #1e293b;">
                            <strong>${buyerName}</strong>
                            <div style="font-size: 11.5px; color: #64748b;">📍 ${loc}</div>
                            ${remarks ? `<div style="font-size: 11px; color: #94a3b8; font-style: italic;">Note: ${remarks}</div>` : ''}
                        </td>
                        <td style="padding: 10px; font-weight: 700; text-align: right; color: #0f172a; white-space: nowrap;">${q} ${uom}</td>
                        <td style="padding: 10px; color: #475569; font-size: 12px; white-space: nowrap;">${targetDateStr}</td>
                    </tr>
                `;
      }).join('');

      const detailsRows = `
                <tr><td style="color: #ea580c; width: 35%; font-weight: 600;">Product:</td><td style="color: #1e293b; font-weight: 700; font-size: 15px;">${prodName}</td></tr>
                <tr><td style="color: #ea580c; font-weight: 600;">Category:</td><td style="color: #334155;">${prodCat}</td></tr>
                <tr><td style="color: #ea580c; font-weight: 600;">Grade / Specs:</td><td style="color: #334155;">${grade}</td></tr>
                <tr>
                    <td style="color: #ea580c; font-weight: 600;">Total Aggregated Demand:</td>
                    <td style="color: #087f82; font-weight: 800; font-size: 16px;">
                        ${totalAggregatedQuantity > 0 ? totalAggregatedQuantity : 'Consolidated'} ${uom}
                        <span style="font-size: 12px; font-weight: normal; color: #64748b;">(${enquiriesToProcess.length} verified requirement${enquiriesToProcess.length === 1 ? '' : 's'} combined)</span>
                    </td>
                </tr>
                <tr><td style="color: #ea580c; font-weight: 600;">Delivery Destinations:</td><td style="color: #334155;">${deliveryDestinationsSummary}</td></tr>
                <tr>
                    <td colspan="2" style="padding-top: 16px;">
                        <div style="font-weight: 700; color: #0f172a; margin-bottom: 8px; font-size: 13.5px;">
                            📋 Consolidated Buyer Enquiries Breakdown (${enquiriesToProcess.length}):
                        </div>
                        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #fed7aa; border-radius: 8px; overflow: hidden; font-size: 12.5px;">
                            <thead>
                                <tr style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); color: #ffffff;">
                                    <th style="padding: 9px 10px; text-align: left; font-size: 12px;">Ref</th>
                                    <th style="padding: 9px 10px; text-align: left; font-size: 12px;">Buyer & Destination</th>
                                    <th style="padding: 9px 10px; text-align: right; font-size: 12px;">Demand Qty</th>
                                    <th style="padding: 9px 10px; text-align: left; font-size: 12px;">Target Schedule</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${buyerRowsHtml}
                            </tbody>
                        </table>
                    </td>
                </tr>
            `;

      const rfqRef = `RFQ-CB-${new Date().getFullYear()}-${String(prodId || '001').padStart(4, '0')}`;
      const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');
      const customIntro = `We have aggregated verified buyer demand in your product category (${prodCat}). Below is the consolidated opportunity combining all active buyer enquiries into this single RFQ. Please review the aggregate demand and specific breakdown, then submit your competitive supply quotation / offer.`;

      // SEND ONLY ONE EMAIL PER VENDOR (combining all offers & aggregate into one email)
      const tasks = [];
      const sentOfferRecords = [];

      for (const vendor of vendors) {
        const vendorDisplayName = vendor.Company_Name || vendor.Contact_Person || '';
        const vendorEmailAddress = vendor.Email || '';
        const submitOfferUrl = buildSignedSupplyOfferUrl(appBaseUrl, {
          rfq: rfqRef,
          prodId: prodId || '',
          vendor: vendorDisplayName,
          email: vendorEmailAddress,
          product: prodName || '',
          category: prodCat || '',
          grade: grade || '',
          demand: totalAggregatedQuantity || 0,
          uom: uom || 'MT',
          dest: deliveryDestinationsSummary || '',
        });

        const mailHtml = generateStyledEmailHtml(
          vendor.Contact_Person || vendor.Company_Name,
          'Consolidated Procurement Opportunity - Submit Supply Offer',
          detailsRows,
          true,
          customIntro,
          submitOfferUrl,
          '🚀 Submit Supply Offer Now'
        );

        const rfqMailOpts = {
          from: process.env.SMTP_USER || "sales@synergy5m.com",
          to: vendor.Email,
          subject: `RFQ: Consolidated Demand for ${prodName} (${totalAggregatedQuantity > 0 ? totalAggregatedQuantity + ' ' + uom : 'Aggregated'} across ${enquiriesToProcess.length} buyers)`,
          html: mailHtml
        };
        // Add Sales in CC when emailing Seller / Vendor
        if (salesEmail && vendor.Email && salesEmail.toLowerCase() !== vendor.Email.toLowerCase()) {
          rfqMailOpts.cc = salesEmail;
        }

        tasks.push({
          to: vendor.Email,
          mailOptions: rfqMailOpts
        });

        sentOfferRecords.push({
          rfqRef,
          prodId: String(prodId || ''),
          vendorId: vendor.Id ? parseInt(vendor.Id, 10) : null,
          vendorDisplayName,
          vendorEmailAddress,
          prodName,
          prodCat,
          grade,
          demand: Number(totalAggregatedQuantity) || 0,
          uom: uom || 'MT',
          destination: deliveryDestinationsSummary || '',
          enquiryCount: enquiriesToProcess.length || 1,
          submitOfferUrl
        });
      }

      // Record dispatched offers into database asynchronously
      (async () => {
        try {
          const pool = await poolPromise;
          if (pool && sentOfferRecords.length > 0) {
            await pool.request().query(`
              IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='SentSupplyOffers' AND xtype='U')
              CREATE TABLE [dbo].[SentSupplyOffers] (
                  [Id] INT IDENTITY(1,1) PRIMARY KEY,
                  [RfqReference] NVARCHAR(100) NOT NULL,
                  [OpportunityId] NVARCHAR(100) NULL,
                  [VendorId] INT NULL,
                  [VendorName] NVARCHAR(255) NOT NULL,
                  [VendorEmail] NVARCHAR(255) NOT NULL,
                  [ProductName] NVARCHAR(255) NOT NULL,
                  [Category] NVARCHAR(255) NULL,
                  [Grade] NVARCHAR(255) NULL,
                  [TotalDemand] DECIMAL(18, 2) NOT NULL,
                  [Uom] NVARCHAR(50) DEFAULT 'MT',
                  [Destination] NVARCHAR(255) NULL,
                  [BuyerEnquiriesCount] INT DEFAULT 1,
                  [SubmitOfferUrl] NVARCHAR(MAX) NOT NULL,
                  [Status] NVARCHAR(50) DEFAULT 'Sent',
                  [SentAt] DATETIME DEFAULT GETDATE(),
                  [CreatedAt] DATETIME DEFAULT GETDATE()
              );
            `);

            for (const rec of sentOfferRecords) {
              const req = pool.request();
              req.input('RfqReference', sql.NVarChar(100), rec.rfqRef);
              req.input('OpportunityId', sql.NVarChar(100), rec.prodId);
              req.input('VendorId', sql.Int, rec.vendorId);
              req.input('VendorName', sql.NVarChar(255), rec.vendorDisplayName);
              req.input('VendorEmail', sql.NVarChar(255), rec.vendorEmailAddress);
              req.input('ProductName', sql.NVarChar(255), rec.prodName);
              req.input('Category', sql.NVarChar(255), rec.prodCat);
              req.input('Grade', sql.NVarChar(255), rec.grade);
              req.input('TotalDemand', sql.Decimal(18, 2), rec.demand);
              req.input('Uom', sql.NVarChar(50), rec.uom);
              req.input('Destination', sql.NVarChar(255), rec.destination);
              req.input('BuyerEnquiriesCount', sql.Int, rec.enquiryCount);
              req.input('SubmitOfferUrl', sql.NVarChar(sql.MAX), rec.submitOfferUrl);

              await req.query(`
                IF EXISTS (
                  SELECT 1 FROM [dbo].[SentSupplyOffers]
                  WHERE RfqReference = @RfqReference
                    AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProductName)))
                    AND LOWER(LTRIM(RTRIM(VendorName))) = LOWER(LTRIM(RTRIM(@VendorName)))
                )
                BEGIN
                  UPDATE [dbo].[SentSupplyOffers]
                  SET OpportunityId = @OpportunityId,
                      VendorId = COALESCE(@VendorId, VendorId),
                      VendorEmail = @VendorEmail,
                      Category = @Category,
                      Grade = @Grade,
                      TotalDemand = @TotalDemand,
                      Uom = @Uom,
                      Destination = @Destination,
                      BuyerEnquiriesCount = @BuyerEnquiriesCount,
                      SubmitOfferUrl = @SubmitOfferUrl,
                      Status = 'Sent',
                      SentAt = GETDATE()
                  WHERE RfqReference = @RfqReference
                    AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProductName)))
                    AND LOWER(LTRIM(RTRIM(VendorName))) = LOWER(LTRIM(RTRIM(@VendorName)));
                END
                ELSE
                BEGIN
                  INSERT INTO [dbo].[SentSupplyOffers] (
                    RfqReference, OpportunityId, VendorId, VendorName, VendorEmail,
                    ProductName, Category, Grade, TotalDemand, Uom, Destination,
                    BuyerEnquiriesCount, SubmitOfferUrl, Status, SentAt, CreatedAt
                  ) VALUES (
                    @RfqReference, @OpportunityId, @VendorId, @VendorName, @VendorEmail,
                    @ProductName, @Category, @Grade, @TotalDemand, @Uom, @Destination,
                    @BuyerEnquiriesCount, @SubmitOfferUrl, 'Sent', GETDATE(), GETDATE()
                  );
                END
              `);
            }
          }
        } catch (dbErr) {
          console.error("SentSupplyOffers logging warning:", dbErr.message);
        }
      })().catch(() => { });


      // Immediately send HTTP success response: NO MORE 504 GATEWAY TIMEOUT!
      res.json({
        success: true,
        totalEnquiries: enquiriesToProcess.length,
        totalVendors: vendors.length,
        totalEmails: tasks.length,
        message: `Enquiry successfully dispatched to ${vendors.length} selected vendor${vendors.length === 1 ? '' : 's'} to submit offers!`
      });

      // Dispatch emails asynchronously in background
      dispatchEmailTasksInBackground(tasks, 'Submit-Offer');
      return;
    }

    return res.status(400).json({ error: "Invalid mode or parameters provided." });
  } catch (err) {
    console.error("Email dispatch error");
    res.status(500).json({ error: err.message });
  }
});



const vendorRoutes = require('./vendorRoutes');
app.use('/', vendorRoutes);
const WhatsappRoute = require('./WhatsappRoute');
app.use('/whatsapp', WhatsappRoute);
const collectiveProductRoutes = require('./collectiveProductRoutes');
app.use('/api', collectiveProductRoutes);

// Safe HTML escape helper for email templates
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Generate styled HTML quotation confirmation email sent to Seller and Sales
function generateSupplyOfferQuotationEmailHtml(data) {
  const currencySymbol = data.currency === 'USD' ? '$' : (data.currency === 'EUR' ? '€' : (data.currency === 'AED' ? 'AED ' : '₹'));
  const safeOfferRef = escapeHtml(data.offerReference);
  const safeQuotationNo = escapeHtml(data.vendorQuotationNo);
  const safeRfqRef = escapeHtml(data.rfqReference);
  const safeVendorName = escapeHtml(data.vendorName);
  const safeContact = escapeHtml(data.contactPerson);
  const safeEmail = escapeHtml(data.vendorEmail);
  const safeMobile = escapeHtml(data.mobileNumber);
  const safeProduct = escapeHtml(data.productName);
  const safeCategory = escapeHtml(data.category);
  const safeGrade = escapeHtml(data.grade);
  const safeUom = escapeHtml(data.uom || 'MT');
  const safeDest = escapeHtml(data.destination);
  const safePackaging = escapeHtml(data.packagingType);
  const safeAvailability = escapeHtml(data.productAvailability);
  const safePriceBasis = escapeHtml(data.priceBasis);
  const safePaymentTerms = escapeHtml(data.paymentTerms);
  const safeRemarks = escapeHtml(data.commercialRemarks);
  const safeViewUrl = data.viewOfferUrl;

  const qty = Math.max(0, Number(data.offeredQuantity || 0));
  const baseUnitPrice = Math.max(0, Number(data.offeredUnitPrice || 0));
  const totalBasicAmt = Number(data.totalBasicAmount || 0) > 0 ? Number(data.totalBasicAmount) : (baseUnitPrice * qty);

  // Determine entered Platform Fee rate/type + calculated total
  const rawFeeType = typeof data.otherChargesType === 'string' ? data.otherChargesType : '';
  const rawFeeValue = Number(data.otherChargesValue || 0);
  let otherChargesTotal = Math.max(0, Number(data.otherCharges || 0));
  let platformFeePerUnit = Number(data.otherChargesPerUnit || 0);

  if (rawFeeValue > 0 && rawFeeType === 'per_unit') {
    platformFeePerUnit = rawFeeValue;
    otherChargesTotal = otherChargesTotal > 0 ? otherChargesTotal : Math.round(qty * rawFeeValue * 100) / 100;
  } else if (rawFeeValue > 0 && rawFeeType === 'percentage') {
    otherChargesTotal = otherChargesTotal > 0 ? otherChargesTotal : Math.round(((totalBasicAmt * rawFeeValue) / 100) * 100) / 100;
    platformFeePerUnit = qty > 0 ? (otherChargesTotal / qty) : 0;
  } else if (rawFeeValue > 0 && rawFeeType === 'lump_sum') {
    otherChargesTotal = otherChargesTotal > 0 ? otherChargesTotal : rawFeeValue;
    platformFeePerUnit = qty > 0 ? (otherChargesTotal / qty) : 0;
  } else {
    platformFeePerUnit = qty > 0 ? (otherChargesTotal / qty) : 0;
  }

  const freightTotal = !data.freightIncluded ? Math.max(0, Number(data.freightCharges || 0)) : 0;
  const freightPerUnit = qty > 0 ? (freightTotal / qty) : 0;
  const taxableSubtotal = totalBasicAmt + otherChargesTotal + freightTotal;
  const effectiveUnitRate = baseUnitPrice + platformFeePerUnit + freightPerUnit;

  const fmtIn = (val) => `${currencySymbol}${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const formattedUnitPrice = fmtIn(baseUnitPrice);

  let formattedPlatformFeeRate = 'Nil';
  let platformFeeCalcNote = '';
  if (otherChargesTotal > 0 || rawFeeValue > 0) {
    if (rawFeeType === 'percentage' && rawFeeValue > 0) {
      formattedPlatformFeeRate = `${rawFeeValue}% (${fmtIn(platformFeePerUnit)}/${safeUom})`;
      platformFeeCalcNote = `Entered: ${rawFeeValue}% of ${fmtIn(totalBasicAmt)} = ${fmtIn(otherChargesTotal)}`;
    } else if (rawFeeType === 'lump_sum' && rawFeeValue > 0) {
      formattedPlatformFeeRate = `${fmtIn(platformFeePerUnit)}/${safeUom} (Lump Sum)`;
      platformFeeCalcNote = `Entered Lump Sum: ${fmtIn(otherChargesTotal)} (${qty} ${safeUom} × ${fmtIn(platformFeePerUnit)}/${safeUom})`;
    } else {
      formattedPlatformFeeRate = `${fmtIn(platformFeePerUnit)}/${safeUom}`;
      platformFeeCalcNote = `Entered: ${fmtIn(platformFeePerUnit)}/${safeUom} × ${qty} ${safeUom} = ${fmtIn(otherChargesTotal)}`;
    }
  }

  const formattedOtherChargesTotal = otherChargesTotal > 0 ? fmtIn(otherChargesTotal) : `${currencySymbol}0`;
  const formattedTaxableSubtotal = fmtIn(taxableSubtotal);
  const formattedEffectivePrice = fmtIn(effectiveUnitRate);
  const formattedBasic = fmtIn(totalBasicAmt);
  const formattedGst = data.currency === 'INR' ? `${fmtIn(data.gstAmount || 0)} (${escapeHtml(data.gstRate)})` : 'N/A';
  const formattedFreightRate = data.freightIncluded ? 'Included' : (freightTotal > 0 ? `+${fmtIn(freightPerUnit)}/${safeUom}` : 'Extra');
  const formattedFreight = data.freightIncluded ? `${currencySymbol}0 (Included)` : (freightTotal > 0 ? fmtIn(freightTotal) : 'To be billed extra at actuals');
  const formattedGrandTotal = fmtIn(data.estimatedTotalValue || (taxableSubtotal + Number(data.gstAmount || 0)));

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Quotation: ${safeOfferRef}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 30px 15px;">
        <tr>
          <td align="center">
            <table width="680" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 20px rgba(0,0,0,0.06);">
              
              <!-- Header -->
              <tr>
                <td style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 24px 32px; border-bottom: 3px solid #f97316;">
                  <table width="100%" border="0" cellspacing="0" cellpadding="0">
                    <tr>
                      <td>
                        <span style="display: inline-block; background: #f97316; color: #ffffff; font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 4px; letter-spacing: 0.5px; text-transform: uppercase;">
                          CollectiveBuy • Official Supply Offer
                        </span>
                        <h1 style="color: #ffffff; margin: 8px 0 2px 0; font-size: 22px; font-weight: 800; letter-spacing: -0.4px;">
                          Synergy5M Procurement Consortium
                        </h1>
                        <p style="color: #94a3b8; margin: 0; font-size: 12.5px;">
                          Demand Aggregation & Industrial B2B Sourcing
                        </p>
                      </td>
                      <td align="right" style="vertical-align: top;">
                        <div style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 14px; text-align: right;">
                          <div style="color: #f97316; font-size: 11px; font-weight: 700;">OFFER REFERENCE</div>
                          <div style="color: #ffffff; font-size: 13.5px; font-weight: 800; font-family: monospace;">${safeOfferRef}</div>
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Quotation Meta Strip -->
              <tr>
                <td style="background-color: #f1f5f9; padding: 14px 32px; border-bottom: 1px solid #e2e8f0;">
                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 12px; color: #475569;">
                    <tr>
                      <td width="25%"><strong>Quote No:</strong> <span style="font-family: monospace; color: #0f172a;">${safeQuotationNo}</span></td>
                      <td width="25%"><strong>Date:</strong> ${escapeHtml(data.quotationDate)}</td>
                      <td width="25%"><strong>Validity:</strong> ${escapeHtml(data.quotationValidUntil)}</td>
                      <td width="25%"><strong>RFQ Ref:</strong> <span style="font-family: monospace; color: #ea580c;">${safeRfqRef}</span></td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Main Content Body -->
              <tr>
                <td style="padding: 28px 32px;">
                  
                  <h2 style="color: #0f172a; font-size: 18px; margin: 0 0 8px 0;">Official Commercial Quotation Details</h2>
                  <p style="color: #475569; font-size: 14px; line-height: 1.5; margin: 0 0 24px 0;">
                    A formal supply quotation has been submitted by <strong>${safeVendorName}</strong> against RFQ <strong>${safeRfqRef}</strong>. Both the supplier and the Synergy5M procurement team have received this record.
                  </p>

                  <!-- 2-Column Vendor & Product Summary -->
                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 24px;">
                    <tr>
                      <td width="48%" style="vertical-align: top; background: #fffaf5; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px;">
                        <div style="color: #ea580c; font-size: 11.5px; font-weight: 800; text-transform: uppercase; margin-bottom: 8px;">
                          Supplier / Seller Details
                        </div>
                        <div style="font-size: 14px; font-weight: 700; color: #0f172a;">${safeVendorName}</div>
                        <div style="font-size: 12.5px; color: #475569; margin-top: 3px;">Contact Person: ${safeContact}</div>
                        <div style="font-size: 12.5px; color: #0ea5e9; margin-top: 2px;">✉ ${safeEmail}</div>
                        <div style="font-size: 12.5px; color: #475569; margin-top: 2px;">📞 ${safeMobile}</div>
                      </td>
                      <td width="4%"></td>
                      <td width="48%" style="vertical-align: top; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px;">
                        <div style="color: #16a34a; font-size: 11.5px; font-weight: 800; text-transform: uppercase; margin-bottom: 8px;">
                          Product & Supply Scope
                        </div>
                        <div style="font-size: 14px; font-weight: 700; color: #0f172a;">${safeProduct}</div>
                        <div style="font-size: 12.5px; color: #475569; margin-top: 3px;">Category / Grade: ${safeCategory} • ${safeGrade}</div>
                        <div style="font-size: 12.5px; color: #16a34a; font-weight: 700; margin-top: 2px;">
                          Offered Qty: ${data.offeredQuantity} ${safeUom} (${data.canSupplyFull ? 'Full Demand' : 'Partial Supply'})
                        </div>
                        <div style="font-size: 12.5px; color: #475569; margin-top: 2px;">Packaging: ${safePackaging} • ${safeAvailability}</div>
                      </td>
                    </tr>
                  </table>

                  <!-- Commercial Table -->
                  <div style="color: #0f172a; font-size: 13.5px; font-weight: 700; margin-bottom: 8px;">
                    💰 Commercial Valuation Breakdown
                  </div>
                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-bottom: 24px; font-size: 13px;">
                    <tr style="background: #0f172a; color: #ffffff;">
                      <th style="padding: 10px 14px; text-align: left; font-size: 12px;">Component</th>
                      <th style="padding: 10px 14px; text-align: right; font-size: 12px;">Rate / Parameter</th>
                      <th style="padding: 10px 14px; text-align: right; font-size: 12px;">Total Value</th>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0; background: #ffffff;">
                      <td style="padding: 10px 14px; font-weight: 600;">Offered Unit Price (${safePriceBasis})</td>
                      <td style="padding: 10px 14px; text-align: right; font-family: monospace;">${formattedUnitPrice} / ${safeUom} (${qty} ${safeUom})</td>
                      <td style="padding: 10px 14px; text-align: right; font-weight: 700; font-family: monospace;">${formattedBasic}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
                      <td style="padding: 10px 14px;">
                        <div>Platform Fee</div>
                        ${platformFeeCalcNote ? `<div style="font-size: 11.5px; color: #64748b; margin-top: 2px;">${platformFeeCalcNote}</div>` : ''}
                      </td>
                      <td style="padding: 10px 14px; text-align: right; font-family: monospace;">${formattedPlatformFeeRate}</td>
                      <td style="padding: 10px 14px; text-align: right; font-weight: 600; font-family: monospace;">${formattedOtherChargesTotal}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0; background: #ffffff;">
                      <td style="padding: 10px 14px;">Freight / Transportation</td>
                      <td style="padding: 10px 14px; text-align: right;">${formattedFreightRate}</td>
                      <td style="padding: 10px 14px; text-align: right; font-family: monospace;">${formattedFreight}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #cbd5e1; background: #f1f5f9;">
                      <td style="padding: 10px 14px; font-weight: 600;">Subtotal (Taxable Value — Excl. GST)</td>
                      <td style="padding: 10px 14px; text-align: right; font-family: monospace; color: #0f2a47;">Effective: ${formattedEffectivePrice}/${safeUom}</td>
                      <td style="padding: 10px 14px; text-align: right; font-weight: 700; font-family: monospace;">${formattedTaxableSubtotal}</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0; background: #ffffff;">
                      <td style="padding: 10px 14px;">GST / Taxes (${escapeHtml(data.gstRate)})</td>
                      <td style="padding: 10px 14px; text-align: right;">${escapeHtml(data.gstRate)} on ${formattedTaxableSubtotal}</td>
                      <td style="padding: 10px 14px; text-align: right; font-family: monospace;">${formattedGst}</td>
                    </tr>
                    <tr style="background: #fff7ed; color: #ea580c; font-weight: 800; font-size: 14.5px;">
                      <td style="padding: 12px 14px;">Grand Estimated Valuation</td>
                      <td style="padding: 12px 14px; text-align: right; font-size: 12px; color: #64748b;">Effective: ${formattedEffectivePrice}/${safeUom} (Excl. GST)</td>
                      <td style="padding: 12px 14px; text-align: right; font-family: monospace; font-size: 16px;">${formattedGrandTotal}</td>
                    </tr>
                  </table>

                  <!-- Logistics & Payment Terms -->
                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 24px; font-size: 12.5px;">
                    <tr>
                      <td width="50%" style="padding-bottom: 8px;">
                        <span style="color: #64748b;">Delivery Lead Time:</span> <strong>${escapeHtml(String(data.deliveryLeadTimeDays || '7-14'))} Days</strong>
                      </td>
                      <td width="50%" style="padding-bottom: 8px;">
                        <span style="color: #64748b;">Payment Terms:</span> <strong>${safePaymentTerms}</strong>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <span style="color: #64748b;">Transport Scope:</span> <strong>${escapeHtml(data.transportationResponsibility)}</strong>
                      </td>
                      <td>
                        <span style="color: #64748b;">Destination:</span> <strong>${safeDest}</strong>
                      </td>
                    </tr>
                    ${safeRemarks ? `
                    <tr>
                      <td colspan="2" style="padding-top: 8px; border-top: 1px dashed #cbd5e1; color: #475569; font-style: italic;">
                        Remarks: "${safeRemarks}"
                      </td>
                    </tr>` : ''}
                  </table>

                  <!-- Action CTA Button -->
                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="text-align: center; margin-bottom: 24px;">
                    <tr>
                      <td>
                        <a href="${safeViewUrl}" target="_blank" style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); color: #ffffff; padding: 14px 28px; font-size: 14px; font-weight: 700; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 14px rgba(249, 115, 22, 0.4);">
                          📄 View Official Quotation & Print PDF
                        </a>
                      </td>
                    </tr>
                  </table>

                  <!-- Non-Liability Platform Disclaimer -->
                  <div style="background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 14px; font-size: 11.5px; color: #92400e; line-height: 1.45;">
                    <strong>⚖️ Platform Notice & Non-Liability Clause:</strong>
                    Synergy5M operates strictly as a B2B demand pooling, aggregation, and facilitation technology platform. Synergy5M is not a contracting principal, buyer, reseller, or guarantor. Synergy5M shall not be liable for any direct, indirect, or consequential commercial or financial losses, default in payments, or delivery failure. All commercial agreements are executed directly between matched buyers and suppliers.
                  </div>

                </td>
              </tr>

              <!-- Footer -->
              <tr>
                <td style="background-color: #f1f5f9; padding: 18px 32px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #64748b;">
                  <div>Synergy5M LLP — B2B Collective Procurement Portal</div>
                  <div style="font-size: 11px; color: #94a3b8; margin-top: 3px;">Pune, Maharashtra, India • sales@synergy5m.com</div>
                </td>
              </tr>

            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}

// -------------------------------------------------------------
// Vendor Supply Offer Submission Endpoint -> SupplyOfffertbl
// -------------------------------------------------------------
app.post('/api/supply-offer/submit', publicFormLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const adminCheck = isValidAdminRequest(req);

    // Enforce signed RFQ link or authenticated Admin session so forged/tampered vendor offers are blocked
    if (!adminCheck.valid) {
      const lp = body.linkParams || {};
      if (!verifyRfqLinkParams(lp)) {
        return res.status(403).json({
          success: false,
          notFound: true,
          message: 'Invalid or tampered quotation link signature. Submission rejected.'
        });
      }
      if (lp.rfq && body.rfqReference && String(lp.rfq).trim() !== String(body.rfqReference).trim()) {
        return res.status(403).json({
          success: false,
          notFound: true,
          message: 'RFQ reference mismatch with signed quotation link.'
        });
      }
      if (lp.vendor && body.vendorName && String(lp.vendor).trim().toLowerCase() !== String(body.vendorName).trim().toLowerCase()) {
        return res.status(403).json({
          success: false,
          notFound: true,
          message: 'Vendor identity mismatch with signed quotation link.'
        });
      }
    }

    // Server-Side Input Validation (Allow-list, length, format & range checks)
    if (!body.vendorQuotationNo || typeof body.vendorQuotationNo !== 'string' || body.vendorQuotationNo.trim().length === 0 || body.vendorQuotationNo.length > 100) {
      return res.status(400).json({ success: false, message: 'Valid Vendor Quotation Number is required (max 100 characters).' });
    }
    if (!body.vendorEmail || typeof body.vendorEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.vendorEmail) || body.vendorEmail.length > 255) {
      return res.status(400).json({ success: false, message: 'A valid email address is required (max 255 characters).' });
    }
    const numericOfferedQty = Number(body.offeredQuantity);
    if (isNaN(numericOfferedQty) || numericOfferedQty <= 0 || numericOfferedQty > 100000000) {
      return res.status(400).json({ success: false, message: 'Offered quantity must be a positive number up to 100,000,000.' });
    }
    const numericUnitPrice = Number(body.offeredUnitPrice);
    if (isNaN(numericUnitPrice) || numericUnitPrice <= 0 || numericUnitPrice > 1000000000) {
      return res.status(400).json({ success: false, message: 'Offered unit price must be a positive number up to 1,000,000,000.' });
    }
    const numericMoq = Number(body.moq);
    if (isNaN(numericMoq) || numericMoq < 0) {
      return res.status(400).json({ success: false, message: 'MOQ must be a non-negative number.' });
    }
    if (!body.declarationConfirmed || !body.platformDisclaimerConfirmed) {
      return res.status(400).json({ success: false, message: 'Declaration and acceptance of Synergy5M non-liability platform terms are required.' });
    }

    // Allow-list checks for enumerated selections
    const allowedCurrencies = ['INR', 'USD', 'EUR', 'AED', 'Other'];
    const safeCurrency = allowedCurrencies.includes(body.currency) ? body.currency : 'INR';

    const allowedPriceBases = ['FOR Destination', 'Ex-Works', 'FOB', 'CIF', 'Delivered'];
    const safePriceBasis = allowedPriceBases.includes(body.priceBasis) ? body.priceBasis : 'FOR Destination';

    const allowedGstRates = ['0%', '5%', '12%', '18%', '28%', 'Other', 'Not Applicable'];
    const safeGstRate = (safeCurrency === 'INR') ? (allowedGstRates.includes(body.gstRate) ? body.gstRate : '18%') : '0%';

    const allowedAvailabilities = ['Ready Stock', 'Made to Order'];
    const safeAvailability = allowedAvailabilities.includes(body.productAvailability) ? body.productAvailability : 'Ready Stock';

    const allowedSchedules = ['Single', 'Partial', 'Multiple'];
    const safeSchedule = allowedSchedules.includes(body.deliverySchedule) ? body.deliverySchedule : 'Single';
    const {
      offerReference,
      rfqReference,
      opportunityId,
      vendorQuotationNo,
      quotationDate,
      quotationValidUntil,
      vendorName,
      contactPerson,
      vendorEmail,
      mobileNumber,
      productName,
      category,
      grade,
      totalRequiredDemand,
      uom,
      destination,
      canSupplyFull,
      offeredQuantity,
      moq,
      maxSupplyCapacity,
      productAvailability,
      packagingType,
      offeredUnitPrice,
      currency,
      priceBasis,
      gstRate,
      gstAmount,
      freightIncluded,
      freightCharges,
      otherCharges,
      totalBasicAmount,
      estimatedTotalValue,
      deliveryLeadTimeDays,
      expectedDispatchDate,
      expectedDeliveryDate,
      deliverySchedule,
      transportationResponsibility,
      paymentTerms,
      advancePaymentPercentage,
      creditPeriodDays,
      enquiryAllocationsJson,
      staggeredScheduleJson,
      attachmentsJson,
      commercialRemarks,
      specialConditions,
      declarationConfirmed,
      status
    } = body;

    const pool = await poolPromise;
    if (pool) {
      try {
        const insertQuery = `
                    INSERT INTO [dbo].[SupplyOfffertbl] (
                        OfferReference, RfqReference, OpportunityId, VendorQuotationNo, QuotationDate, QuotationValidUntil,
                        VendorName, ContactPerson, VendorEmail, MobileNumber,
                        ProductName, Category, Grade, TotalRequiredDemand, Uom, Destination,
                        CanSupplyFull, OfferedQuantity, Moq, MaxSupplyCapacity, ProductAvailability, PackagingType,
                        OfferedUnitPrice, Currency, PriceBasis, GstRate, GstAmount, FreightIncluded, FreightCharges, OtherCharges,
                        TotalBasicAmount, EstimatedTotalValue,
                        DeliveryLeadTimeDays, ExpectedDispatchDate, ExpectedDeliveryDate, DeliverySchedule, TransportationResponsibility,
                        PaymentTerms, AdvancePaymentPercentage, CreditPeriodDays,
                        EnquiryAllocationsJson, StaggeredScheduleJson, AttachmentsJson,
                        CommercialRemarks, SpecialConditions, DeclarationConfirmed, Status, CreatedAt, UpdatedAt
                    ) VALUES (
                        @OfferReference, @RfqReference, @OpportunityId, @VendorQuotationNo, @QuotationDate, @QuotationValidUntil,
                        @VendorName, @ContactPerson, @VendorEmail, @MobileNumber,
                        @ProductName, @Category, @Grade, @TotalRequiredDemand, @Uom, @Destination,
                        @CanSupplyFull, @OfferedQuantity, @Moq, @MaxSupplyCapacity, @ProductAvailability, @PackagingType,
                        @OfferedUnitPrice, @Currency, @PriceBasis, @GstRate, @GstAmount, @FreightIncluded, @FreightCharges, @OtherCharges,
                        @TotalBasicAmount, @EstimatedTotalValue,
                        @DeliveryLeadTimeDays, @ExpectedDispatchDate, @ExpectedDeliveryDate, @DeliverySchedule, @TransportationResponsibility,
                        @PaymentTerms, @AdvancePaymentPercentage, @CreditPeriodDays,
                        @EnquiryAllocationsJson, @StaggeredScheduleJson, @AttachmentsJson,
                        @CommercialRemarks, @SpecialConditions, @DeclarationConfirmed, @Status, GETDATE(), GETDATE()
                    )
                `;

        const request = pool.request();
        request.input('OfferReference', sql.NVarChar(100), offerReference || `OFFER-CB-${Date.now()}`);
        request.input('RfqReference', sql.NVarChar(100), rfqReference || '');
        request.input('OpportunityId', sql.NVarChar(100), String(opportunityId || ''));
        request.input('VendorQuotationNo', sql.NVarChar(100), vendorQuotationNo || '');
        request.input('QuotationDate', sql.Date, quotationDate ? new Date(quotationDate) : new Date());
        request.input('QuotationValidUntil', sql.Date, quotationValidUntil ? new Date(quotationValidUntil) : new Date());
        request.input('VendorName', sql.NVarChar(255), vendorName || '');
        request.input('ContactPerson', sql.NVarChar(255), contactPerson || '');
        request.input('VendorEmail', sql.NVarChar(255), vendorEmail || '');
        request.input('MobileNumber', sql.NVarChar(50), mobileNumber || '');
        request.input('ProductName', sql.NVarChar(255), productName || '');
        request.input('Category', sql.NVarChar(255), category || '');
        request.input('Grade', sql.NVarChar(255), grade || '');
        request.input('TotalRequiredDemand', sql.Decimal(18, 2), Number(totalRequiredDemand) || 0);
        request.input('Uom', sql.NVarChar(50), uom || 'MT');
        request.input('Destination', sql.NVarChar(255), destination || '');
        request.input('CanSupplyFull', sql.Bit, canSupplyFull ? 1 : 0);
        request.input('OfferedQuantity', sql.Decimal(18, 2), Number(offeredQuantity) || 0);
        request.input('Moq', sql.Decimal(18, 2), Number(moq) || 1);
        request.input('MaxSupplyCapacity', sql.Decimal(18, 2), maxSupplyCapacity ? Number(maxSupplyCapacity) : null);
        request.input('ProductAvailability', sql.NVarChar(100), safeAvailability);
        request.input('PackagingType', sql.NVarChar(255), String(packagingType || '').slice(0, 255));
        request.input('OfferedUnitPrice', sql.Decimal(18, 2), numericUnitPrice);
        request.input('Currency', sql.NVarChar(20), safeCurrency);
        request.input('PriceBasis', sql.NVarChar(100), safePriceBasis);
        request.input('GstRate', sql.NVarChar(50), safeGstRate);
        // Authoritative server-side breakdown calculation so DB + email always reconcile
        const feeType = ['per_unit', 'percentage', 'lump_sum'].includes(body.otherChargesType)
          ? body.otherChargesType
          : '';
        const feeEnteredVal = Number(body.otherChargesValue) || 0;
        const verifiedBasicAmount = Math.round(numericUnitPrice * numericOfferedQty * 100) / 100;
        const verifiedFreightTotal = freightIncluded ? 0 : Math.max(0, Number(freightCharges) || 0);

        let verifiedOtherChargesTotal = Math.max(0, Number(otherCharges) || 0);
        let verifiedOtherChargesPerUnit = numericOfferedQty > 0 ? (verifiedOtherChargesTotal / numericOfferedQty) : 0;
        if (feeEnteredVal > 0 && feeType === 'per_unit') {
          verifiedOtherChargesPerUnit = feeEnteredVal;
          verifiedOtherChargesTotal = Math.round(numericOfferedQty * feeEnteredVal * 100) / 100;
        } else if (feeEnteredVal > 0 && feeType === 'percentage') {
          verifiedOtherChargesTotal = Math.round(((verifiedBasicAmount * feeEnteredVal) / 100) * 100) / 100;
          verifiedOtherChargesPerUnit = (numericUnitPrice * feeEnteredVal) / 100;
        } else if (feeEnteredVal > 0 && feeType === 'lump_sum') {
          verifiedOtherChargesTotal = Math.round(feeEnteredVal * 100) / 100;
          verifiedOtherChargesPerUnit = numericOfferedQty > 0 ? (verifiedOtherChargesTotal / numericOfferedQty) : 0;
        }

        const verifiedSubtotal = verifiedBasicAmount + verifiedFreightTotal + verifiedOtherChargesTotal;
        let verifiedGstPct = 0;
        if (safeCurrency === 'INR') {
          if (safeGstRate.includes('18')) verifiedGstPct = 0.18;
          else if (safeGstRate.includes('12')) verifiedGstPct = 0.12;
          else if (safeGstRate.includes('5')) verifiedGstPct = 0.05;
          else if (safeGstRate.includes('28')) verifiedGstPct = 0.28;
        }
        const verifiedGstAmount = safeCurrency === 'INR'
          ? Math.round((verifiedSubtotal * verifiedGstPct) * 100) / 100
          : 0;
        const verifiedGrandTotal = Math.round((verifiedSubtotal + verifiedGstAmount) * 100) / 100;

        request.input('GstAmount', sql.Decimal(18, 2), verifiedGstAmount);
        request.input('FreightIncluded', sql.Bit, freightIncluded ? 1 : 0);
        request.input('FreightCharges', sql.Decimal(18, 2), verifiedFreightTotal);
        request.input('OtherCharges', sql.Decimal(18, 2), verifiedOtherChargesTotal);
        request.input('TotalBasicAmount', sql.Decimal(18, 2), verifiedBasicAmount);
        request.input('EstimatedTotalValue', sql.Decimal(18, 2), verifiedGrandTotal);
        request.input('DeliveryLeadTimeDays', sql.Int, deliveryLeadTimeDays ? Number(deliveryLeadTimeDays) : null);
        request.input('ExpectedDispatchDate', sql.Date, expectedDispatchDate ? new Date(expectedDispatchDate) : null);
        request.input('ExpectedDeliveryDate', sql.Date, expectedDeliveryDate ? new Date(expectedDeliveryDate) : null);
        request.input('DeliverySchedule', sql.NVarChar(100), safeSchedule);
        request.input('TransportationResponsibility', sql.NVarChar(100), transportationResponsibility || 'Vendor');
        request.input('PaymentTerms', sql.NVarChar(255), paymentTerms || '');
        request.input('AdvancePaymentPercentage', sql.Decimal(5, 2), Number(advancePaymentPercentage) || 0);
        request.input('CreditPeriodDays', sql.Int, Number(creditPeriodDays) || 0);
        request.input('EnquiryAllocationsJson', sql.NVarChar(sql.MAX), typeof enquiryAllocationsJson === 'string' ? enquiryAllocationsJson : JSON.stringify(enquiryAllocationsJson || []));
        request.input('StaggeredScheduleJson', sql.NVarChar(sql.MAX), typeof staggeredScheduleJson === 'string' ? staggeredScheduleJson : JSON.stringify(staggeredScheduleJson || []));
        request.input('AttachmentsJson', sql.NVarChar(sql.MAX), typeof attachmentsJson === 'string' ? attachmentsJson : JSON.stringify(attachmentsJson || []));
        request.input('CommercialRemarks', sql.NVarChar(sql.MAX), commercialRemarks || '');
        request.input('SpecialConditions', sql.NVarChar(sql.MAX), specialConditions || '');
        request.input('DeclarationConfirmed', sql.Bit, (declarationConfirmed && body.platformDisclaimerConfirmed) ? 1 : 0);
        request.input('Status', sql.NVarChar(50), status || 'Quotation Received');

        await request.query(insertQuery);

        const finalOfferRef = offerReference || `OFFER-CB-${Date.now()}`;
        const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');
        const viewOfferUrl = buildSignedOfferViewUrl(appBaseUrl, finalOfferRef);
        const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";

        // If this submission is a seller revision against a negotiated offer, sync matching BuyerAllocations & notify buyer(s) to re-verify
        const revisingRef = body.revisingOfferRef ? String(body.revisingOfferRef).trim() : '';
        const targetAllocRef = body.allocRef ? String(body.allocRef).trim() : '';
        const buyerRevisionEmails = [];

        if (revisingRef || targetAllocRef) {
          try {
            await ensureBuyerAllocationsTable(pool);
            const baQueryReq = pool.request();
            let baWhere = '';
            if (targetAllocRef) {
              baQueryReq.input('AllocRef', sql.NVarChar(100), targetAllocRef);
              baWhere = `AllocationRef = @AllocRef`;
            } else {
              baQueryReq.input('RevOfferRef', sql.NVarChar(100), revisingRef);
              baWhere = `OfferReference = @RevOfferRef AND Status IN ('Negotiation Requested', 'Negotiation Accepted', 'Offer Sent', 'Allocated')`;
            }

            const matchingAllocRes = await baQueryReq.query(`
              SELECT * FROM [dbo].[BuyerAllocations] WHERE ${baWhere};
            `);
            const matchingAllocs = matchingAllocRes.recordset || [];

            if (matchingAllocs.length > 0) {
              const otherChargesVal = Number(otherCharges) || 0;
              const platformFeePerUnit = numericOfferedQty > 0 ? (otherChargesVal / numericOfferedQty) : 0;
              const revisedCombinedRate = Math.round((numericUnitPrice + platformFeePerUnit) * 100) / 100;
              const gstNum = parseFloat(String(safeGstRate || '18%').replace(/[^0-9.]/g, '')) || 18;

              for (const ba of matchingAllocs) {
                const qtyVal = parseFloat(ba.AllocatedQuantity) || parseFloat(ba.RequestedQuantity) || 0;
                const totalBasicVal = Math.round(qtyVal * revisedCombinedRate);
                const totalFreightVal = freightIncluded ? 0 : Math.round((Number(freightCharges) || 0) * qtyVal);
                const totalGstVal = safeCurrency === 'INR' ? Math.round((totalBasicVal * gstNum) / 100) : 0;
                const totalEstVal = totalBasicVal + totalFreightVal + totalGstVal;
                const prevRate = Number(ba.OfferedUnitPrice || 0);
                const revMsg = `Supplier submitted revised quotation at ₹${revisedCombinedRate.toLocaleString('en-IN')}/${uom || ba.Uom || 'MT'} (previous: ₹${prevRate.toLocaleString('en-IN')}). Ready for buyer verification.`;

                await pool.request()
                  .input('Id', sql.Int, ba.Id)
                  .input('NewOfferRef', sql.NVarChar(100), finalOfferRef)
                  .input('UnitPrice', sql.Decimal(18, 2), revisedCombinedRate)
                  .input('Currency', sql.NVarChar(20), safeCurrency)
                  .input('FreightInc', sql.Bit, freightIncluded ? 1 : 0)
                  .input('FreightCharges', sql.Decimal(18, 2), Number(freightCharges) || 0)
                  .input('GstRate', sql.NVarChar(50), safeGstRate)
                  .input('GstAmount', sql.Decimal(18, 2), totalGstVal)
                  .input('TotalBasic', sql.Decimal(18, 2), totalBasicVal)
                  .input('TotalEst', sql.Decimal(18, 2), totalEstVal)
                  .input('LeadDays', sql.Int, deliveryLeadTimeDays ? Number(deliveryLeadTimeDays) : null)
                  .input('PayTerms', sql.NVarChar(255), paymentTerms || ba.SupplierPaymentTerms || 'Standard Terms')
                  .input('VendorSnap', sql.NVarChar(255), vendorName || ba.VendorNameSnapshot || '')
                  .input('RevMsg', sql.NVarChar(sql.MAX), revMsg)
                  .query(`
                    UPDATE [dbo].[BuyerAllocations]
                    SET OfferReference = @NewOfferRef,
                        OfferedUnitPrice = @UnitPrice,
                        Currency = @Currency,
                        FreightIncluded = @FreightInc,
                        FreightCharges = @FreightCharges,
                        GstRate = @GstRate,
                        GstAmount = @GstAmount,
                        TotalBasicAmount = @TotalBasic,
                        TotalEstimatedValue = @TotalEst,
                        DeliveryLeadTimeDays = @LeadDays,
                        SupplierPaymentTerms = @PayTerms,
                        VendorNameSnapshot = @VendorSnap,
                        Status = 'Offer Sent',
                        NegotiationStatus = 'Revised Offer Ready',
                        AdminNegotiationResponse = @RevMsg,
                        OfferEmailSentAt = GETDATE(),
                        OfferValidUntil = DATEADD(hour, 48, GETDATE()),
                        UpdatedAt = GETDATE()
                    WHERE Id = @Id;
                  `);

                if (ba.BuyerEmail) {
                  const verifyUrl = buildSignedBuyerOfferUrl(appBaseUrl, ba.AllocationRef);
                  const currencySym = safeCurrency === 'USD' ? '$' : '₹';
                  const revBuyerMail = {
                    from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
                    to: ba.BuyerEmail,
                    subject: `🔄 Revised Quotation Ready for Verification: ${ba.ProductName} (${ba.AllocationRef})`,
                    html: `
                      <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden;">
                        <div style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); padding: 22px 26px; color: #ffffff;">
                          <h2 style="margin: 0; font-size: 20px;">🔄 Revised Supplier Quotation Ready for Your Verification</h2>
                          <p style="margin: 4px 0 0; font-size: 13px; color: #ccfbf1;">Synergy5M Consortium • Supplier Option #${ba.OfferSequence || 1} (${ba.AllocationRef})</p>
                        </div>
                        <div style="padding: 24px 28px; color: #1e293b; font-size: 14px; line-height: 1.6;">
                          <p>Dear <strong>${ba.BuyerCompanyName || ba.BuyerContactPerson || 'Partner'}</strong>,</p>
                          <p>In response to the negotiation on <strong>${ba.ProductName}</strong>, our shortlisted supplier (<strong>Supplier Option #${ba.OfferSequence || 1}</strong>) has submitted a <strong>Revised Quotation</strong> for your verification.</p>
                          <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 10px 14px; margin: 14px 0; font-size: 12.5px; color: #0f766e;">
                            🔒 Seller identity and contact details remain strictly confidential with Synergy5M LLP.
                          </div>
                          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin: 16px 0;">
                            <ul style="margin: 0; padding-left: 18px; font-size: 13.5px;">
                              <li><strong>Previous Rate:</strong> ${currencySym}${prevRate.toLocaleString('en-IN')}/${uom || ba.Uom || 'MT'}</li>
                              <li><strong>New Revised Rate:</strong> <b style="color: #047857; font-size: 15px;">${currencySym}${revisedCombinedRate.toLocaleString('en-IN')}/${uom || ba.Uom || 'MT'}</b></li>
                              <li><strong>Allocated Quantity:</strong> ${qtyVal} ${uom || ba.Uom || 'MT'}</li>
                              <li><strong>New Landed Total (incl. GST &amp; Freight):</strong> <b style="color: #047857;">${currencySym}${totalEstVal.toLocaleString('en-IN')}</b></li>
                              <li><strong>Lead Time &amp; Terms:</strong> ${deliveryLeadTimeDays || 'Standard'} Days • ${paymentTerms || 'Standard Terms'}</li>
                            </ul>
                          </div>
                          <p>Please open your confidential portal to verify the revised pricing and <strong>Approve</strong>, <strong>Request Further Negotiation</strong>, or <strong>Decline</strong>:</p>
                          <div style="text-align: center; margin: 24px 0;">
                            <a href="${verifyUrl}" target="_blank" style="background: #0e7c86; color: #ffffff; padding: 13px 26px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
                              👉 Verify &amp; Confirm Revised Quotation
                            </a>
                          </div>
                        </div>
                      </div>
                    `
                  };
                  if (salesEmail && salesEmail.toLowerCase() !== ba.BuyerEmail.toLowerCase()) {
                    revBuyerMail.cc = salesEmail;
                  }
                  buyerRevisionEmails.push({ to: ba.BuyerEmail, mailOptions: revBuyerMail });
                }
              }

              // Annotate superseded seller offer
              if (revisingRef) {
                await pool.request()
                  .input('RevOfferRef', sql.NVarChar(100), revisingRef)
                  .input('RevNote', sql.NVarChar(sql.MAX), `[REVISED BY ${finalOfferRef} ON ${new Date().toISOString().split('T')[0]}]`)
                  .query(`
                    UPDATE [dbo].[SupplyOfffertbl]
                    SET Status = CASE WHEN Status = 'Under Negotiation' THEN 'Revised' ELSE Status END,
                        CommercialRemarks = ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + @RevNote,
                        UpdatedAt = GETDATE()
                    WHERE OfferReference = @RevOfferRef;
                  `);
              }
            }
          } catch (revErr) {
            console.error('Error syncing revised offer to buyer allocations:', revErr.message);
          }
        }

        // Asynchronously dispatch quotation emails to both Vendor and Sales
        (async () => {
          try {
            const quotationEmailHtml = generateSupplyOfferQuotationEmailHtml({
              offerReference: finalOfferRef,
              rfqReference: rfqReference || 'N/A',
              vendorQuotationNo: vendorQuotationNo || 'N/A',
              quotationDate: quotationDate || new Date().toISOString().split('T')[0],
              quotationValidUntil: quotationValidUntil || '15 Days',
              vendorName: vendorName || 'Registered Vendor',
              contactPerson: contactPerson || 'N/A',
              vendorEmail: vendorEmail || '',
              mobileNumber: mobileNumber || 'N/A',
              productName: productName || 'Industrial Product',
              category: category || 'Industrial',
              grade: grade || 'Commercial Grade',
              totalRequiredDemand: totalRequiredDemand || 0,
              uom: uom || 'MT',
              destination: destination || 'As per RFQ',
              canSupplyFull: Boolean(canSupplyFull),
              offeredQuantity: numericOfferedQty,
              moq: numericMoq,
              packagingType: packagingType || 'Standard',
              productAvailability: safeAvailability,
              offeredUnitPrice: numericUnitPrice,
              currency: safeCurrency,
              priceBasis: safePriceBasis,
              gstRate: safeGstRate,
              gstAmount: verifiedGstAmount,
              freightIncluded: Boolean(freightIncluded),
              freightCharges: verifiedFreightTotal,
              otherCharges: verifiedOtherChargesTotal,
              otherChargesType: feeType,
              otherChargesValue: feeEnteredVal,
              otherChargesPerUnit: verifiedOtherChargesPerUnit,
              totalBasicAmount: verifiedBasicAmount,
              estimatedTotalValue: verifiedGrandTotal,
              deliveryLeadTimeDays: deliveryLeadTimeDays || '7-14',
              expectedDispatchDate: expectedDispatchDate || 'As per schedule',
              expectedDeliveryDate: expectedDeliveryDate || 'As per schedule',
              deliverySchedule: safeSchedule,
              transportationResponsibility: transportationResponsibility || 'Supplier Scope',
              paymentTerms: paymentTerms || 'Standard Terms',
              advancePaymentPercentage: advancePaymentPercentage || 0,
              creditPeriodDays: creditPeriodDays || 0,
              commercialRemarks: commercialRemarks || '',
              viewOfferUrl
            });

            const emailTasks = [...buyerRevisionEmails];

            // Dispatch ONLY to Seller / Vendor with Sales in CC (not vice versa)
            if (vendorEmail) {
              const sellerMailOpts = {
                from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
                to: vendorEmail,
                subject: `Quotation Confirmation: Supply Offer Submitted for ${productName} (${finalOfferRef})`,
                html: quotationEmailHtml
              };
              if (salesEmail && salesEmail.toLowerCase() !== vendorEmail.toLowerCase()) {
                sellerMailOpts.cc = salesEmail;
              }
              emailTasks.push({
                to: vendorEmail,
                mailOptions: sellerMailOpts
              });
            }

            dispatchEmailTasksInBackground(emailTasks);
          } catch (mailErr) {
            console.error("Supply offer email notification error:", mailErr.message);
          }
        })().catch(() => { });

        return res.json({
          success: true,
          offerReference: finalOfferRef,
          vendorQuotationNo,
          submittedAt: new Date().toISOString(),
          offeredQuantity,
          status: 'Quotation Received',
          viewOfferUrl,
          message: 'Offer successfully registered and confirmation emails dispatched.'
        });
      } catch (dbErr) {
        console.error("Database error saving to SupplyOfffertbl:", dbErr.message);
        return res.status(500).json({
          success: false,
          message: "An internal database error occurred while registering your offer. Please try again later."
        });
      }
    }

    return res.status(500).json({
      success: false,
      message: 'Database connection pool unavailable.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Server error processing supply offer.' });
  }
});

// -------------------------------------------------------------
// GET /api/supply-offer/view/:offerRef - Fetch single specific supply offer
// -------------------------------------------------------------
app.get('/api/supply-offer/view/:offerRef', async (req, res) => {
  try {
    const rawRef = req.params.offerRef;
    if (!rawRef || typeof rawRef !== 'string') {
      return res.status(404).json({ success: false, notFound: true, message: 'Nothing to show.' });
    }

    const adminCheck = isValidAdminRequest(req);
    const sig = req.query.sig;
    if (!adminCheck.valid && !verifyOfferViewRef(rawRef.trim(), sig)) {
      return res.status(404).json({ success: false, notFound: true, message: 'Nothing to show.' });
    }

    const pool = await poolPromise;
    if (!pool) {
      return res.status(500).json({ success: false, message: 'Database connection unavailable.' });
    }

    const request = pool.request();
    request.input('OfferRef', sql.NVarChar(100), rawRef.trim());

    const result = await request.query(`
      SELECT TOP 1 *
      FROM [dbo].[SupplyOfffertbl]
      WHERE OfferReference = @OfferRef OR VendorQuotationNo = @OfferRef
      ORDER BY Id DESC;
    `);

    if (!result.recordset || result.recordset.length === 0) {
      return res.status(404).json({ success: false, notFound: true, message: 'Quotation not found for the specified reference.' });
    }

    const quoteRow = result.recordset[0];
    const demandVal = quoteRow.TotalRequiredDemand || quoteRow.OfferedQuantity || 0;
    let counterRate = '';
    if (quoteRow.CommercialRemarks && String(quoteRow.CommercialRemarks).includes('Proposed Rate:')) {
      const m = String(quoteRow.CommercialRemarks).match(/Proposed Rate:\s*₹?([0-9.]+)/i);
      if (m) counterRate = m[1];
    }
    const reviseOfferUrl = buildSignedSupplyOfferUrl('', {
      mode: 'revise',
      rfq: quoteRow.RfqReference || '',
      offerRef: quoteRow.OfferReference || '',
      prodId: quoteRow.OpportunityId || '',
      vendor: quoteRow.VendorName || '',
      email: quoteRow.VendorEmail || '',
      product: quoteRow.ProductName || '',
      category: quoteRow.Category || '',
      grade: quoteRow.Grade || '',
      demand: demandVal,
      uom: quoteRow.Uom || 'MT',
      dest: quoteRow.Destination || '',
      prevRate: quoteRow.OfferedUnitPrice || '',
      counterRate
    }, '/vendor/supply-offer');

    return res.json({ success: true, data: { ...quoteRow, ReviseOfferUrl: reviseOfferUrl } });
  } catch (err) {
    console.error("Error fetching single offer:", err.message);
    return res.status(500).json({ success: false, message: 'Server error retrieving quotation.' });
  }
});

// -------------------------------------------------------------
// GET /api/supply-offer/rfq-context - Retrieve live RFQ & product context for vendor offer submission
// -------------------------------------------------------------
app.get('/api/supply-offer/rfq-context', async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(500).json({ success: false, message: 'Database connection unavailable.' });
    }

    const adminCheck = isValidAdminRequest(req);
    const { rfq, vendor, email, product, offerRef } = req.query;

    // Strict Security Check: External/vendor access requires valid HMAC signature over URL params
    if (!adminCheck.valid && !verifyRfqLinkParams(req.query)) {
      return res.status(404).json({
        success: false,
        notFound: true,
        message: 'We have nothing to show here.'
      });
    }

    let rfqData = null;
    let prevOffer = null;
    let buyerBreakdown = [];

    // 1. If offerRef is provided, check SupplyOfffertbl (strictly matching signed vendor/rfq if non-admin)
    if (offerRef && String(offerRef).trim()) {
      const qReq = pool.request().input('OfferRef', sql.NVarChar(100), String(offerRef).trim());
      let offerSql = `
        SELECT TOP 1 *
        FROM [dbo].[SupplyOfffertbl]
        WHERE (OfferReference = @OfferRef OR VendorQuotationNo = @OfferRef)
      `;
      if (!adminCheck.valid) {
        if (rfq && String(rfq).trim()) {
          qReq.input('RfqCheck', sql.NVarChar(100), String(rfq).trim());
          offerSql += ` AND RfqReference = @RfqCheck`;
        }
        if (email && String(email).trim()) {
          qReq.input('EmailCheck', sql.NVarChar(255), String(email).trim());
          offerSql += ` AND LOWER(LTRIM(RTRIM(VendorEmail))) = LOWER(LTRIM(RTRIM(@EmailCheck)))`;
        } else if (vendor && String(vendor).trim()) {
          qReq.input('VendorCheck', sql.NVarChar(255), String(vendor).trim());
          offerSql += ` AND LOWER(LTRIM(RTRIM(VendorName))) = LOWER(LTRIM(RTRIM(@VendorCheck)))`;
        }
      }
      offerSql += ` ORDER BY Id DESC`;

      const qCheck = await qReq.query(offerSql);
      if (qCheck.recordset && qCheck.recordset.length > 0) {
        prevOffer = qCheck.recordset[0];
        rfqData = {
          rfqReference: prevOffer.RfqReference || rfq || '',
          opportunityId: prevOffer.OpportunityId || '',
          productName: prevOffer.ProductName || '',
          category: prevOffer.Category || '',
          grade: prevOffer.Grade || '',
          totalDemand: Number(prevOffer.TotalRequiredDemand || prevOffer.OfferedQuantity || 0),
          uom: prevOffer.Uom || 'MT',
          destination: prevOffer.Destination || '',
          vendorName: prevOffer.VendorName || vendor || '',
          vendorEmail: prevOffer.VendorEmail || '',
          contactPerson: prevOffer.ContactPerson || '',
          mobileNumber: prevOffer.MobileNumber || ''
        };
      }
    }

    // 2. If not found by offerRef or no offerRef, check SentSupplyOffers
    if (!rfqData && rfq && String(rfq).trim()) {
      const sentReq = pool.request();
      sentReq.input('RfqRef', sql.NVarChar(100), String(rfq).trim());

      let queryStr = `
        SELECT TOP 1 *
        FROM [dbo].[SentSupplyOffers]
        WHERE RfqReference = @RfqRef
      `;
      const vendorLookup = String(email || vendor || '').trim();
      if (!adminCheck.valid && !vendorLookup) {
        return res.status(404).json({ success: false, notFound: true, message: 'We have nothing to show here.' });
      }
      if (vendor && String(vendor).trim() && email && String(email).trim()) {
        sentReq.input('Vendor', sql.NVarChar(255), String(vendor).trim());
        sentReq.input('Email', sql.NVarChar(255), String(email).trim());
        queryStr += ` AND (LOWER(LTRIM(RTRIM(VendorName))) = LOWER(LTRIM(RTRIM(@Vendor))) AND LOWER(LTRIM(RTRIM(VendorEmail))) = LOWER(LTRIM(RTRIM(@Email))))`;
      } else if (vendorLookup) {
        sentReq.input('VendorOrEmail', sql.NVarChar(255), vendorLookup);
        queryStr += ` AND (LOWER(LTRIM(RTRIM(VendorName))) = LOWER(LTRIM(RTRIM(@VendorOrEmail))) OR LOWER(LTRIM(RTRIM(VendorEmail))) = LOWER(LTRIM(RTRIM(@VendorOrEmail))))`;
      }
      if (product && String(product).trim()) {
        sentReq.input('Product', sql.NVarChar(255), String(product).trim());
        queryStr += ` AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@Product)))`;
      }
      queryStr += ` ORDER BY Id DESC;`;

      const sentResult = await sentReq.query(queryStr);
      if (sentResult.recordset && sentResult.recordset.length > 0) {
        const s = sentResult.recordset[0];
        rfqData = {
          rfqReference: s.RfqReference,
          opportunityId: s.OpportunityId || '',
          productName: s.ProductName,
          category: s.Category || '',
          grade: s.Grade || '',
          totalDemand: Number(s.TotalDemand || 0),
          uom: s.Uom || 'MT',
          destination: s.Destination || '',
          vendorName: s.VendorName,
          vendorEmail: s.VendorEmail || '',
          buyerEnquiriesCount: s.BuyerEnquiriesCount || 1
        };
      }
    }

    // Never allow unverified fallback construction from tampered URL params
    if (!rfqData) {
      if (adminCheck.valid && (product || rfq)) {
        rfqData = {
          rfqReference: rfq || '',
          opportunityId: req.query.prodId || '',
          productName: product || '',
          category: req.query.category || '',
          grade: req.query.grade || '',
          totalDemand: Number(req.query.demand) || 0,
          uom: req.query.uom || 'MT',
          destination: req.query.dest || '',
          vendorName: vendor || '',
          vendorEmail: email || '',
          buyerEnquiriesCount: 1
        };
      } else {
        return res.status(404).json({
          success: false,
          notFound: true,
          message: 'We have nothing to show here.'
        });
      }
    }

    // 3. If rfqData found, look up anonymous buyer breakdown
    if (rfqData && rfqData.productName) {
      try {
        const bReq = pool.request();
        bReq.input('Product', sql.NVarChar(255), rfqData.productName);
        const buyerRes = await bReq.query(`
          SELECT 
            ce.Id,
            ce.RequiredQuantity,
            ce.Uom,
            ce.DeliveryLocation,
            ce.TargetDeliveryDate,
            ce.Status
          FROM [dbo].[CollectiveEnquiries] ce
          WHERE LOWER(LTRIM(RTRIM(ce.ProductName))) = LOWER(LTRIM(RTRIM(@Product)))
            AND (ce.Status IS NULL OR (ce.Status <> 'Cancelled' AND ce.Status <> 'Rejected'))
          ORDER BY ce.Id ASC
        `);
        if (buyerRes.recordset && buyerRes.recordset.length > 0) {
          buyerBreakdown = buyerRes.recordset.map((b, idx) => ({
            enquiryRef: `#CE-${b.Id}`,
            buyerName: `Verified Buyer from 📍 ${b.DeliveryLocation || rfqData.destination || 'Consortium'}`,
            requiredQty: Number(b.RequiredQuantity || 0),
            destination: b.DeliveryLocation || rfqData.destination || '',
            targetDeliveryDate: b.TargetDeliveryDate
              ? new Date(b.TargetDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
              : 'Open / Flexible'
          }));
          rfqData.buyerEnquiriesCount = buyerBreakdown.length;
          const totalEnqDemand = buyerBreakdown.reduce((sum, b) => sum + (Number(b.requiredQty) || 0), 0);
          if (totalEnqDemand > 0) {
            rfqData.totalDemand = totalEnqDemand;
          }
        }
      } catch (beErr) {
        console.error("Error fetching buyer breakdown:", beErr);
      }
    }

    // If still no breakdown but totalDemand > 0, provide synthetic anonymous breakdown
    if (buyerBreakdown.length === 0 && rfqData && rfqData.totalDemand > 0) {
      const destParts = (rfqData.destination || '').split(',').map(s => s.trim()).filter(Boolean);
      if (destParts.length > 1) {
        const eachDemand = Math.round((rfqData.totalDemand / destParts.length) * 100) / 100;
        buyerBreakdown = destParts.map((dest, idx) => ({
          enquiryRef: `#CE-${idx + 1}`,
          buyerName: `Verified Buyer from 📍 ${dest}`,
          requiredQty: eachDemand,
          destination: dest,
          targetDeliveryDate: 'Open / Flexible'
        }));
      } else {
        buyerBreakdown = [
          {
            enquiryRef: `#CE-1`,
            buyerName: `Verified Buyer from 📍 ${rfqData.destination || 'Consortium'}`,
            requiredQty: rfqData.totalDemand,
            destination: rfqData.destination || '',
            targetDeliveryDate: 'Open / Flexible'
          }
        ];
      }
    }

    return res.json({
      success: true,
      rfqData,
      prevOffer,
      buyerBreakdown
    });
  } catch (err) {
    console.error("Error fetching RFQ context:", err.message);
    return res.status(500).json({ success: false, message: 'Server error retrieving RFQ context.' });
  }
});

// -------------------------------------------------------------
// GET /api/supply-offers/sent - Fetch all dispatched RFQ offers with submitted count
// -------------------------------------------------------------
app.get('/api/supply-offers/sent', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json({ success: true, data: [] });
    }

    // Ensure SentSupplyOffers table exists
    await pool.request().query(`
      IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='SentSupplyOffers' AND xtype='U')
      CREATE TABLE [dbo].[SentSupplyOffers] (
          [Id] INT IDENTITY(1,1) PRIMARY KEY,
          [RfqReference] NVARCHAR(100) NOT NULL,
          [OpportunityId] NVARCHAR(100) NULL,
          [VendorId] INT NULL,
          [VendorName] NVARCHAR(255) NOT NULL,
          [VendorEmail] NVARCHAR(255) NOT NULL,
          [ProductName] NVARCHAR(255) NOT NULL,
          [Category] NVARCHAR(255) NULL,
          [Grade] NVARCHAR(255) NULL,
          [TotalDemand] DECIMAL(18, 2) NOT NULL,
          [Uom] NVARCHAR(50) DEFAULT 'MT',
          [Destination] NVARCHAR(255) NULL,
          [BuyerEnquiriesCount] INT DEFAULT 1,
          [SubmitOfferUrl] NVARCHAR(MAX) NOT NULL,
          [Status] NVARCHAR(50) DEFAULT 'Sent',
          [SentAt] DATETIME DEFAULT GETDATE(),
          [CreatedAt] DATETIME DEFAULT GETDATE()
      );
    `);

    const result = await pool.request().query(`
      WITH DedupSent AS (
        SELECT 
          s.*,
          ROW_NUMBER() OVER (
            PARTITION BY s.RfqReference, LOWER(LTRIM(RTRIM(s.ProductName))), LOWER(LTRIM(RTRIM(s.VendorName)))
            ORDER BY s.SentAt DESC, s.Id DESC
          ) AS rn
        FROM [dbo].[SentSupplyOffers] s
      )
      SELECT 
        s.Id,
        s.RfqReference,
        s.OpportunityId,
        s.VendorId,
        s.VendorName,
        s.VendorEmail,
        s.ProductName,
        s.Category,
        s.Grade,
        s.TotalDemand,
        s.Uom,
        s.Destination,
        s.SubmitOfferUrl,
        s.Status AS SendStatus,
        s.SentAt,
        COUNT(o.Id) AS SubmittedOffersCount,
        latest.OfferReference AS LatestOfferRef,
        latest.VendorQuotationNo AS LatestQuotationNo,
        latest.OfferedUnitPrice AS LatestUnitPrice,
        latest.OfferedQuantity AS LatestOfferedQty,
        latest.EstimatedTotalValue AS LatestTotalValue,
        latest.Currency AS LatestCurrency,
        latest.CreatedAt AS LastSubmittedAt
      FROM DedupSent s
      LEFT JOIN [dbo].[SupplyOfffertbl] o 
        ON (s.RfqReference = o.RfqReference 
            AND LOWER(LTRIM(RTRIM(s.ProductName))) = LOWER(LTRIM(RTRIM(o.ProductName)))
            AND (
              LOWER(LTRIM(RTRIM(s.VendorName))) = LOWER(LTRIM(RTRIM(o.VendorName)))
              OR (LOWER(LTRIM(RTRIM(s.VendorEmail))) = LOWER(LTRIM(RTRIM(o.VendorEmail))) 
                  AND (s.VendorName IS NULL OR o.VendorName IS NULL OR s.VendorName = '' OR o.VendorName = ''))
            ))
      OUTER APPLY (
        SELECT TOP 1 
          sub.OfferReference,
          sub.VendorQuotationNo,
          sub.OfferedUnitPrice,
          sub.OfferedQuantity,
          sub.EstimatedTotalValue,
          sub.Currency,
          sub.CreatedAt
        FROM [dbo].[SupplyOfffertbl] sub
        WHERE sub.RfqReference = s.RfqReference
          AND LOWER(LTRIM(RTRIM(sub.ProductName))) = LOWER(LTRIM(RTRIM(s.ProductName)))
          AND (
            LOWER(LTRIM(RTRIM(s.VendorName))) = LOWER(LTRIM(RTRIM(sub.VendorName)))
            OR (LOWER(LTRIM(RTRIM(s.VendorEmail))) = LOWER(LTRIM(RTRIM(sub.VendorEmail))) 
                AND (s.VendorName IS NULL OR sub.VendorName IS NULL OR s.VendorName = '' OR sub.VendorName = ''))
          )
        ORDER BY sub.CreatedAt DESC, sub.Id DESC
      ) latest
      WHERE s.rn = 1
      GROUP BY 
        s.Id, s.RfqReference, s.OpportunityId, s.VendorId, s.VendorName, s.VendorEmail,
        s.ProductName, s.Category, s.Grade, s.TotalDemand, s.Uom, s.Destination,
        s.SubmitOfferUrl, s.Status, s.SentAt,
        latest.OfferReference, latest.VendorQuotationNo, latest.OfferedUnitPrice, latest.OfferedQuantity,
        latest.EstimatedTotalValue, latest.Currency, latest.CreatedAt
      ORDER BY s.SentAt DESC;
    `);

    const records = (result.recordset || []).map((row) => ({
      ...row,
      SubmitOfferUrl: buildSignedSupplyOfferUrl('', {
        rfq: row.RfqReference || '',
        prodId: row.OpportunityId || '',
        vendor: row.VendorName || '',
        email: row.VendorEmail || '',
        product: row.ProductName || '',
        category: row.Category || '',
        grade: row.Grade || '',
        demand: Number(row.TotalDemand || 0),
        uom: row.Uom || 'MT',
        dest: row.Destination || ''
      })
    }));
    res.json({ success: true, data: records });
  } catch (err) {
    console.error("Error fetching sent supply offers:", err.message);
    res.status(500).json({ success: false, message: "Error fetching sent supply offers." });
  }
});

// -------------------------------------------------------------
// GET /api/supply-offers/submitted - Fetch all submitted quotations from SupplyOfffertbl
// -------------------------------------------------------------
app.get('/api/supply-offers/submitted', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.json({ success: true, data: [] });
    }

    const result = await pool.request().query(`
      SELECT 
        s.Id,
        s.OfferReference,
        s.RfqReference,
        s.OpportunityId,
        s.VendorQuotationNo,
        s.QuotationDate,
        s.QuotationValidUntil,
        s.VendorName,
        s.ContactPerson,
        s.VendorEmail,
        s.MobileNumber,
        s.ProductName,
        s.Category,
        s.Grade,
        s.TotalRequiredDemand,
        s.Uom,
        s.Destination,
        s.CanSupplyFull,
        s.OfferedQuantity,
        s.Moq,
        s.MaxSupplyCapacity,
        s.ProductAvailability,
        s.PackagingType,
        s.OfferedUnitPrice,
        s.Currency,
        s.PriceBasis,
        s.GstRate,
        s.GstAmount,
        s.FreightIncluded,
        s.FreightCharges,
        s.OtherCharges,
        s.TotalBasicAmount,
        s.EstimatedTotalValue,
        s.DeliveryLeadTimeDays,
        s.ExpectedDispatchDate,
        s.ExpectedDeliveryDate,
        s.DeliverySchedule,
        s.TransportationResponsibility,
        s.PaymentTerms,
        s.AdvancePaymentPercentage,
        s.CreditPeriodDays,
        s.EnquiryAllocationsJson,
        s.StaggeredScheduleJson,
        s.CommercialRemarks,
        s.SpecialConditions,
        s.Status,
        s.CreatedAt,
        COALESCE(NULLIF(LTRIM(RTRIM(pv.Source)), ''), 'DOMESTIC') AS Source,
        COALESCE(NULLIF(LTRIM(RTRIM(pv.Country)), ''), 'INDIA') AS Country
      FROM [dbo].[SupplyOfffertbl] s
      OUTER APPLY (
        SELECT TOP 1 Source, Country
        FROM [dbo].[Potential_Vendor] v
        WHERE (v.Email IS NOT NULL AND LTRIM(RTRIM(v.Email)) <> '' AND LOWER(LTRIM(RTRIM(v.Email))) = LOWER(LTRIM(RTRIM(s.VendorEmail))))
           OR (v.Company_Name IS NOT NULL AND LTRIM(RTRIM(v.Company_Name)) <> '' AND LOWER(LTRIM(RTRIM(v.Company_Name))) = LOWER(LTRIM(RTRIM(s.VendorName))))
      ) pv
      ORDER BY s.CreatedAt DESC;
    `);

    res.json({ success: true, data: result.recordset || [] });
  } catch (err) {
    console.error("Error fetching submitted supply offers:", err.message);
    res.status(500).json({ success: false, message: "Error fetching submitted supply offers." });
  }
});

// -------------------------------------------------------------
// POST /api/supply-offers/evaluate - Step 5: Commercial Evaluation & Awarding
// Handles:
// - Option A: 'award' (Approve Quotation -> sets Status = 'Awarded', competing offers = 'Not Selected', SentSupplyOffers = 'Closed / Won')
// - Option B: 'counter-offer' (Request Price Revision -> sets Status = 'Under Negotiation', updates remarks, emails vendor)
// - Option C: 'multi-source-split' (Award %/MT volume across multiple vendors -> sets Status = 'Split Awarded', SentSupplyOffers = 'Closed / Won')
// - Option D: 'reset' (Reopens evaluation -> sets Status = 'Quotation Received', SentSupplyOffers = 'Sent')
// -------------------------------------------------------------
app.post('/api/supply-offers/evaluate', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) {
      return res.status(500).json({ success: false, message: 'Database connection unavailable.' });
    }

    const {
      action,
      offerRef,
      rfqReference,
      productName,
      counterUnitPrice,
      counterRemarks,
      splits,
      awardRemarks
    } = req.body;

    if (!action) {
      return res.status(400).json({ success: false, message: 'Evaluation action is required.' });
    }

    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";
    const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');

    // ---------------------------------------------------------
    // ACTION A: AWARD & APPROVE QUOTATION
    // ---------------------------------------------------------
    if (action === 'award') {
      if (!offerRef || !rfqReference || !productName) {
        return res.status(400).json({ success: false, message: 'offerRef, rfqReference, and productName are required to award.' });
      }

      // Fetch the winning quote details for email notification
      const winCheck = await pool.request()
        .input('OfferRef', sql.NVarChar(100), offerRef)
        .query(`SELECT TOP 1 * FROM [dbo].[SupplyOfffertbl] WHERE OfferReference = @OfferRef`);

      const winningQuote = winCheck.recordset[0];
      if (!winningQuote) {
        return res.status(404).json({ success: false, message: 'Selected quotation not found.' });
      }

      // 1. Mark selected offer as 'Awarded'
      const awardReq = pool.request();
      awardReq.input('OfferRef', sql.NVarChar(100), offerRef);
      awardReq.input('AwardRemarks', sql.NVarChar(sql.MAX), awardRemarks || '');
      await awardReq.query(`
        UPDATE [dbo].[SupplyOfffertbl]
        SET Status = 'Awarded',
            CommercialRemarks = CASE 
              WHEN @AwardRemarks IS NOT NULL AND LEN(LTRIM(RTRIM(@AwardRemarks))) > 0 
              THEN ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + '[AWARD CONFIRMED ' + CONVERT(NVARCHAR, GETDATE(), 120) + ']: ' + @AwardRemarks 
              ELSE CommercialRemarks 
            END,
            UpdatedAt = GETDATE()
        WHERE OfferReference = @OfferRef;
      `);

      // 2. Mark competing offers for this specific product under this RFQ as 'Not Selected'
      const compReq = pool.request();
      compReq.input('OfferRef', sql.NVarChar(100), offerRef);
      compReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      compReq.input('ProdName', sql.NVarChar(255), productName);
      await compReq.query(`
        UPDATE [dbo].[SupplyOfffertbl]
        SET Status = 'Not Selected',
            UpdatedAt = GETDATE()
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
          AND OfferReference <> @OfferRef
          AND Status = 'Quotation Received';
      `);

      // 3. Mark SentSupplyOffers for this product as 'Closed / Won'
      const sentReq = pool.request();
      sentReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      sentReq.input('ProdName', sql.NVarChar(255), productName);
      await sentReq.query(`
        UPDATE [dbo].[SentSupplyOffers]
        SET Status = 'Closed / Won'
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)));
      `);

      // Asynchronously send congratulations & award email to winning vendor
      if (winningQuote.VendorEmail) {
        (async () => {
          try {
            const viewDocUrl = buildSignedOfferViewUrl(appBaseUrl, offerRef);
            const awardEmailHtml = `
              <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); padding: 24px; color: #ffffff; text-align: center;">
                  <h2 style="margin: 0; font-size: 22px;">🎉 Quotation Award Notification</h2>
                  <p style="margin: 6px 0 0; font-size: 14px; opacity: 0.9;">Synergy5M B2B Procurement Consortium</p>
                </div>
                <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
                  <p>Dear <strong>${winningQuote.VendorName || 'Partner'}</strong>,</p>
                  <p>We are pleased to inform you that your quotation (<strong>#${winningQuote.VendorQuotationNo || offerRef}</strong>) for <strong>${productName}</strong> has been officially <strong>AWARDED & APPROVED</strong> by the Synergy5M Sourcing Committee.</p>
                  
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 20px 0;">
                    <h3 style="margin: 0 0 10px; color: #166534; font-size: 15px;">Awarded Commercial Summary:</h3>
                    <ul style="margin: 0; padding-left: 20px; color: #15803d; font-size: 14px;">
                      <li><strong>Product:</strong> ${productName} (${winningQuote.Grade || 'Standard'})</li>
                      <li><strong>Awarded Quantity:</strong> ${winningQuote.OfferedQuantity} ${winningQuote.Uom || 'MT'}</li>
                      <li><strong>Awarded Unit Price:</strong> ₹${Number(winningQuote.OfferedUnitPrice).toLocaleString('en-IN')}/${winningQuote.Uom || 'MT'}</li>
                      <li><strong>Estimated Total Value:</strong> ₹${Number(winningQuote.EstimatedTotalValue || 0).toLocaleString('en-IN')}</li>
                      <li><strong>RFQ Reference:</strong> ${rfqReference}</li>
                    </ul>
                  </div>

                  <p>Our operations team is now coordinating buyer quota allocations and escrow settlements. You will receive the official Master Purchase Order shortly.</p>

                  <div style="text-align: center; margin: 30px 0;">
                    <a href="${viewDocUrl}" style="background-color: #0e7c86; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block;">
                      📄 View Official Awarded Quotation
                    </a>
                  </div>
                </div>
              </div>
            `;

            const mailOpts = {
              from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
              to: winningQuote.VendorEmail,
              subject: `🎉 Award Notification: Your Supply Offer for ${productName} has been Selected! (${offerRef})`,
              html: awardEmailHtml
            };
            if (salesEmail && salesEmail.toLowerCase() !== winningQuote.VendorEmail.toLowerCase()) {
              mailOpts.cc = salesEmail;
            }
            dispatchEmailTasksInBackground([{ to: winningQuote.VendorEmail, mailOptions: mailOpts }]);
          } catch (mErr) {
            console.error("Award email error:", mErr.message);
          }
        })().catch(() => { });
      }

      return res.json({
        success: true,
        action: 'award',
        offerRef,
        message: `Quotation ${winningQuote.VendorQuotationNo || offerRef} has been officially awarded! Competing quotes marked as Not Selected and RFQ status updated to Closed / Won.`
      });
    }

    // ---------------------------------------------------------
    // ACTION B: REQUEST PRICE REVISION / COUNTER-OFFER
    // ---------------------------------------------------------
    if (action === 'counter-offer') {
      if (!offerRef || !counterUnitPrice) {
        return res.status(400).json({ success: false, message: 'offerRef and counterUnitPrice are required.' });
      }

      const qCheck = await pool.request()
        .input('OfferRef', sql.NVarChar(100), offerRef)
        .query(`SELECT TOP 1 * FROM [dbo].[SupplyOfffertbl] WHERE OfferReference = @OfferRef`);

      const quote = qCheck.recordset[0];
      if (!quote) {
        return res.status(404).json({ success: false, message: 'Quotation not found.' });
      }

      const noteText = `[COUNTER-OFFER ${new Date().toISOString().split('T')[0]}]: Proposed Rate: ₹${counterUnitPrice}/${quote.Uom || 'MT'} | Note: ${counterRemarks || 'Please review and confirm revised pricing.'}`;

      const revReq = pool.request();
      revReq.input('OfferRef', sql.NVarChar(100), offerRef);
      revReq.input('Note', sql.NVarChar(sql.MAX), noteText);
      await revReq.query(`
        UPDATE [dbo].[SupplyOfffertbl]
        SET Status = 'Under Negotiation',
            CommercialRemarks = ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + @Note,
            UpdatedAt = GETDATE()
        WHERE OfferReference = @OfferRef;
      `);

      // Asynchronously dispatch counter-offer / negotiation email
      if (quote.VendorEmail) {
        (async () => {
          try {
            const demandVal = quote.TotalRequiredDemand || quote.OfferedQuantity || 0;
            const reSubmitUrl = buildSignedSupplyOfferUrl(appBaseUrl, {
              mode: 'revise',
              rfq: quote.RfqReference || '',
              offerRef: quote.OfferReference || '',
              prodId: quote.OpportunityId || '',
              vendor: quote.VendorName || '',
              email: quote.VendorEmail || '',
              product: quote.ProductName || '',
              category: quote.Category || '',
              grade: quote.Grade || '',
              demand: demandVal,
              uom: quote.Uom || 'MT',
              dest: quote.Destination || '',
              counterRate: counterUnitPrice,
              prevRate: quote.OfferedUnitPrice || ''
            }, '/vendor/supply-offer');
            const viewDocUrl = buildSignedOfferViewUrl(appBaseUrl, quote.OfferReference);
            const counterHtml = `
              <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 24px; color: #ffffff; text-align: center;">
                  <h2 style="margin: 0; font-size: 22px;">💬 Price Revision Request</h2>
                  <p style="margin: 6px 0 0; font-size: 14px; opacity: 0.9;">Synergy5M B2B Procurement Consortium</p>
                </div>
                <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
                  <p>Dear <strong>${quote.VendorName || 'Partner'}</strong>,</p>
                  <p>Thank you for submitting your quotation (<strong>#${quote.VendorQuotationNo || offerRef}</strong>) for <strong>${quote.ProductName}</strong>.</p>
                  <p>Your quotation is actively shortlisted for the aggregated consortium demand. However, to match the target budget and award the full pooled volume, we request your best price revision:</p>
                  
                  <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; margin: 20px 0;">
                    <ul style="margin: 0; padding-left: 20px; color: #c2410c; font-size: 14px;">
                      <li><strong>Product:</strong> ${quote.ProductName} (${quote.Grade || 'Standard'})</li>
                      <li><strong>Current Offered Rate:</strong> ₹${quote.OfferedUnitPrice}/${quote.Uom || 'MT'}</li>
                      <li><strong>Consortium Target Counter-Rate:</strong> <b style="font-size: 16px; color: #ea580c;">₹${counterUnitPrice}/${quote.Uom || 'MT'}</b></li>
                      <li><strong>Consortium Notes:</strong> ${counterRemarks || 'Immediate order placement upon confirmation.'}</li>
                    </ul>
                  </div>

                  <p>Please review your current quotation PDF document or submit your updated revised offer using the options below:</p>

                  <div style="text-align: center; margin: 30px 0;">
                    <a href="${reSubmitUrl}" style="background-color: #ea580c; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin: 6px 8px; box-shadow: 0 4px 12px rgba(234, 88, 12, 0.3);">
                      🔄 Send Revised Quotation
                    </a>
                    <a href="${viewDocUrl}" target="_blank" style="background-color: #0e7c86; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin: 6px 8px; box-shadow: 0 4px 12px rgba(14, 124, 134, 0.3);">
                      📄 Open Quotation PDF
                    </a>
                  </div>
                </div>
              </div>
            `;

            const mailOpts = {
              from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
              to: quote.VendorEmail,
              subject: `Negotiation / Price Revision Request: Supply Offer for ${quote.ProductName} (${offerRef})`,
              html: counterHtml
            };
            if (salesEmail && salesEmail.toLowerCase() !== quote.VendorEmail.toLowerCase()) {
              mailOpts.cc = salesEmail;
            }
            dispatchEmailTasksInBackground([{ to: quote.VendorEmail, mailOptions: mailOpts }]);
          } catch (mErr) {
            console.error("Counter-offer email error:", mErr.message);
          }
        })().catch(() => { });
      }

      return res.json({
        success: true,
        action: 'counter-offer',
        offerRef,
        message: `Quotation marked 'Under Negotiation'. Price revision request (₹${counterUnitPrice}/${quote.Uom || 'MT'}) dispatched to vendor.`
      });
    }

    // ---------------------------------------------------------
    // ACTION C: MULTI-SOURCE SPLIT ALLOCATION
    // ---------------------------------------------------------
    if (action === 'multi-source-split') {
      if (!rfqReference || !productName || !Array.isArray(splits) || splits.length === 0) {
        return res.status(400).json({ success: false, message: 'rfqReference, productName, and splits array are required.' });
      }

      const splitRefs = splits.map(s => s.offerRef).filter(Boolean);
      for (const sp of splits) {
        if (!sp.offerRef) continue;
        const note = `[SPLIT ALLOCATION]: Awarded Split: ${sp.allocatedQty || ''} MT (${sp.splitPercent || ''}%) | Note: ${sp.remarks || ''}`;
        const sReq = pool.request();
        sReq.input('OfferRef', sql.NVarChar(100), sp.offerRef);
        sReq.input('Note', sql.NVarChar(sql.MAX), note);
        await sReq.query(`
          UPDATE [dbo].[SupplyOfffertbl]
          SET Status = 'Split Awarded',
              CommercialRemarks = ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + @Note,
              UpdatedAt = GETDATE()
          WHERE OfferReference = @OfferRef;
        `);
      }

      // Mark other non-split quotes as Not Selected
      const nonSplitReq = pool.request();
      nonSplitReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      nonSplitReq.input('ProdName', sql.NVarChar(255), productName);
      splitRefs.forEach((ref, idx) => nonSplitReq.input(`sref_${idx}`, sql.NVarChar(100), ref));
      const notInClause = splitRefs.length > 0 ? `AND OfferReference NOT IN (${splitRefs.map((_, idx) => `@sref_${idx}`).join(', ')})` : '';

      await nonSplitReq.query(`
        UPDATE [dbo].[SupplyOfffertbl]
        SET Status = 'Not Selected',
            UpdatedAt = GETDATE()
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
          ${notInClause}
          AND Status = 'Quotation Received';
      `);

      // Update SentSupplyOffers to Closed / Won
      const sentReq = pool.request();
      sentReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      sentReq.input('ProdName', sql.NVarChar(255), productName);
      await sentReq.query(`
        UPDATE [dbo].[SentSupplyOffers]
        SET Status = 'Closed / Won'
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)));
      `);

      return res.json({
        success: true,
        action: 'multi-source-split',
        message: `Multi-source split successfully awarded across ${splits.length} vendors! RFQ status set to Closed / Won.`
      });
    }

    // ---------------------------------------------------------
    // ACTION D: RESET EVALUATION STATUS
    // ---------------------------------------------------------
    if (action === 'reset') {
      if (!rfqReference || !productName) {
        return res.status(400).json({ success: false, message: 'rfqReference and productName are required to reset.' });
      }

      const resetReq = pool.request();
      resetReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      resetReq.input('ProdName', sql.NVarChar(255), productName);
      await resetReq.query(`
        UPDATE [dbo].[SupplyOfffertbl]
        SET Status = 'Quotation Received',
            UpdatedAt = GETDATE()
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)));

        UPDATE [dbo].[SentSupplyOffers]
        SET Status = 'Sent'
        WHERE RfqReference = @RfqRef
          AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)));
      `);

      return res.json({
        success: true,
        action: 'reset',
        message: 'Evaluation status reset back to Quotation Received.'
      });
    }

    return res.status(400).json({ success: false, message: `Unknown evaluation action: ${action}` });
  } catch (err) {
    console.error("Error in supply-offers evaluate:", err.message);
    return res.status(500).json({ success: false, message: "Server error processing evaluation action." });
  }
});

// -------------------------------------------------------------
// STAGE 7: BUYER ALLOCATION ENGINE & BUYER-SPECIFIC OFFERS
// -------------------------------------------------------------

async function ensureBuyerAllocationsTable(pool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='BuyerAllocations' AND xtype='U')
    CREATE TABLE [dbo].[BuyerAllocations] (
      [Id] INT IDENTITY(1,1) PRIMARY KEY,
      [AllocationRef] NVARCHAR(100) NOT NULL UNIQUE,
      [EnquiryId] INT NOT NULL,
      [OfferReference] NVARCHAR(100) NOT NULL,
      [RfqReference] NVARCHAR(100) NOT NULL,
      [OpportunityId] NVARCHAR(100) NULL,
      [ProductId] NVARCHAR(100) NULL,
      [ProductName] NVARCHAR(255) NOT NULL,
      [Category] NVARCHAR(255) NULL,
      [Grade] NVARCHAR(255) NULL,
      [BuyerCompanyName] NVARCHAR(255) NOT NULL,
      [BuyerContactPerson] NVARCHAR(255) NULL,
      [BuyerEmail] NVARCHAR(255) NOT NULL,
      [BuyerPhone] NVARCHAR(50) NULL,
      [DeliveryLocation] NVARCHAR(255) NULL,
      [Region] NVARCHAR(100) DEFAULT 'Domestic',
      [TotalPoolDemand] DECIMAL(18, 2) NOT NULL,
      [RequestedQuantity] DECIMAL(18, 2) NOT NULL,
      [AllocatedQuantity] DECIMAL(18, 2) NOT NULL,
      [Uom] NVARCHAR(50) DEFAULT 'MT',
      [OfferedUnitPrice] DECIMAL(18, 2) NOT NULL,
      [Currency] NVARCHAR(20) DEFAULT 'INR',
      [PriceBasis] NVARCHAR(100) DEFAULT 'FOR Destination',
      [FreightIncluded] BIT DEFAULT 1,
      [FreightCharges] DECIMAL(18, 2) DEFAULT 0,
      [GstRate] NVARCHAR(50) DEFAULT '18%',
      [GstAmount] DECIMAL(18, 2) DEFAULT 0,
      [OtherCharges] DECIMAL(18, 2) DEFAULT 0,
      [TotalBasicAmount] DECIMAL(18, 2) NOT NULL,
      [TotalEstimatedValue] DECIMAL(18, 2) NOT NULL,
      [DeliveryLeadTimeDays] INT NULL,
      [ExpectedDispatchDate] DATE NULL,
      [ExpectedDeliveryDate] DATE NULL,
      [DeliverySchedule] NVARCHAR(100) NULL,
      [TransportationResponsibility] NVARCHAR(100) NULL,
      [SupplierPaymentTerms] NVARCHAR(255) NULL,
      [AdvancePaymentPercentage] DECIMAL(5, 2) DEFAULT 0,
      [CreditPeriodDays] INT DEFAULT 0,
      [OfferValidityHours] INT DEFAULT 48,
      [OfferValidUntil] DATETIME NULL,
      [Status] NVARCHAR(50) DEFAULT 'Allocated',
      [BuyerRemarks] NVARCHAR(MAX) NULL,
      [OfferEmailSentAt] DATETIME NULL,
      [BuyerAcceptedAt] DATETIME NULL,
      [BuyerPoNumber] NVARCHAR(100) NULL,
      [BuyerPoFileUrl] NVARCHAR(MAX) NULL,
      [VendorNameSnapshot] NVARCHAR(255) NULL,
      [OfferSequence] INT DEFAULT 1,
      [PreviousAllocationRef] NVARCHAR(100) NULL,
      [BuyerNegotiatedPrice] DECIMAL(18, 2) NULL,
      [BuyerNegotiatedTerms] NVARCHAR(MAX) NULL,
      [BuyerNegotiatedAt] DATETIME NULL,
      [AdminNegotiationResponse] NVARCHAR(MAX) NULL,
      [NegotiationStatus] NVARCHAR(50) NULL,
      [CreatedAt] DATETIME DEFAULT GETDATE(),
      [UpdatedAt] DATETIME DEFAULT GETDATE()
    );

    IF COL_LENGTH('dbo.BuyerAllocations', 'VendorNameSnapshot') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [VendorNameSnapshot] NVARCHAR(255) NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'OfferSequence') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [OfferSequence] INT DEFAULT 1;
    IF COL_LENGTH('dbo.BuyerAllocations', 'PreviousAllocationRef') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [PreviousAllocationRef] NVARCHAR(100) NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'BuyerNegotiatedPrice') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [BuyerNegotiatedPrice] DECIMAL(18, 2) NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'BuyerNegotiatedTerms') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [BuyerNegotiatedTerms] NVARCHAR(MAX) NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'BuyerNegotiatedAt') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [BuyerNegotiatedAt] DATETIME NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'AdminNegotiationResponse') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [AdminNegotiationResponse] NVARCHAR(MAX) NULL;
    IF COL_LENGTH('dbo.BuyerAllocations', 'NegotiationStatus') IS NULL
      ALTER TABLE [dbo].[BuyerAllocations] ADD [NegotiationStatus] NVARCHAR(50) NULL;
  `);
}

// Purge orphaned BuyerAllocations whose parent CollectiveEnquiries or SupplyOfffertbl row was deleted
async function cleanupOrphanedBuyerAllocations(pool) {
  await pool.request().query(`
    DELETE ba
    FROM [dbo].[BuyerAllocations] ba
    WHERE NOT EXISTS (
      SELECT 1 FROM [dbo].[CollectiveEnquiries] ce WHERE ce.Id = ba.EnquiryId
    )
    OR NOT EXISTS (
      SELECT 1 FROM [dbo].[SupplyOfffertbl] s WHERE s.OfferReference = ba.OfferReference
    );
  `);
}

// Shared upsert helper for BuyerAllocations across a single (buyer enquiry, seller quote) pair
async function upsertBuyerAllocationForQuoteAndEnquiry({ pool, quote, enq, rfqReference, productName, totalPoolDemand }) {
  const offeredQuantity = parseFloat(quote.OfferedQuantity) || totalPoolDemand;
  const baseUnitPrice = parseFloat(quote.OfferedUnitPrice) || 0;
  const gstRateStr = String(quote.GstRate || '18%');
  const gstRateNum = parseFloat(gstRateStr.replace(/[^0-9.]/g, '')) || 18;
  const freightIncluded = Boolean(quote.FreightIncluded);
  const freightCharges = parseFloat(quote.FreightCharges) || 0;
  const otherCharges = parseFloat(quote.OtherCharges) || 0;

  // Roll Platform Fee into product unit price so buyer sees an all-inclusive rate
  const platformFeePerUnit = offeredQuantity > 0 ? (otherCharges / offeredQuantity) : 0;
  const combinedUnitPrice = Math.round((baseUnitPrice + platformFeePerUnit) * 100) / 100;

  const reqQty = parseFloat(enq.RequiredQuantity) || 0;
  let allocatedQty = reqQty;
  if (offeredQuantity < totalPoolDemand && totalPoolDemand > 0) {
    allocatedQty = Math.round(((reqQty / totalPoolDemand) * offeredQuantity) * 100) / 100;
  }

  const totalBasic = Math.round(allocatedQty * combinedUnitPrice);
  const totalFreight = freightIncluded ? 0 : Math.round(freightCharges * allocatedQty);
  const totalGst = Math.round((totalBasic * gstRateNum) / 100);
  const totalEstimated = totalBasic + totalFreight + totalGst;

  // Check existing allocations for this buyer enquiry + RFQ across ALL seller offers
  const existingCheckReq = pool.request();
  existingCheckReq.input('EnquiryId', sql.Int, enq.Id);
  existingCheckReq.input('RfqReference', sql.NVarChar(100), String(rfqReference || '').trim());
  const existingRes = await existingCheckReq.query(`
    SELECT Id, AllocationRef, OfferReference, ISNULL(OfferSequence, 1) AS OfferSequence, PreviousAllocationRef
    FROM [dbo].[BuyerAllocations]
    WHERE EnquiryId = @EnquiryId AND LOWER(LTRIM(RTRIM(RfqReference))) = LOWER(LTRIM(RTRIM(@RfqReference)))
    ORDER BY ISNULL(OfferSequence, 1) ASC, Id ASC
  `);
  const existingList = existingRes.recordset || [];
  const matchingExisting = existingList.find(
    (r) => String(r.OfferReference || '').trim().toLowerCase() === String(quote.OfferReference || '').trim().toLowerCase()
  );

  const quoteSuffix = quote.Id
    ? String(quote.Id)
    : String(quote.OfferReference || Date.now()).replace(/[^a-zA-Z0-9]/g, '').slice(-6);
  const baseRef = `ALLOC-${new Date().getFullYear()}-${enq.Id.toString().padStart(4, '0')}-${quoteSuffix}`;

  let allocRef = matchingExisting ? matchingExisting.AllocationRef : baseRef;
  if (!matchingExisting) {
    // Ensure global uniqueness of AllocationRef across the entire BuyerAllocations table
    const collisionRes = await pool.request()
      .input('BasePattern', sql.NVarChar(110), `${baseRef}%`)
      .query(`SELECT AllocationRef FROM [dbo].[BuyerAllocations] WHERE AllocationRef LIKE @BasePattern`);
    const takenRefs = new Set((collisionRes.recordset || []).map((r) => String(r.AllocationRef || '').trim().toLowerCase()));
    if (takenRefs.has(allocRef.toLowerCase())) {
      const offerTag = String(quote.OfferReference || '').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
      let candidate = offerTag ? `${baseRef}-${offerTag}` : `${baseRef}-${existingList.length + 1}`;
      let counter = 2;
      while (takenRefs.has(candidate.toLowerCase())) {
        candidate = `${baseRef}-${counter}`;
        counter += 1;
      }
      allocRef = candidate;
    }
  }

  const offerSequence = matchingExisting
    ? matchingExisting.OfferSequence
    : existingList.length + 1;
  const previousAllocRef = matchingExisting
    ? matchingExisting.PreviousAllocationRef
    : (existingList.length > 0 ? existingList[0].AllocationRef : null);

  const insReq = pool.request();
  insReq.input('ExistingId', sql.Int, matchingExisting ? matchingExisting.Id : 0);
  insReq.input('AllocationRef', sql.NVarChar(100), allocRef);
  insReq.input('EnquiryId', sql.Int, enq.Id);
  insReq.input('OfferReference', sql.NVarChar(100), quote.OfferReference);
  insReq.input('RfqReference', sql.NVarChar(100), rfqReference);
  insReq.input('OpportunityId', sql.NVarChar(100), quote.OpportunityId || enq.ProductId || '');
  insReq.input('ProductId', sql.NVarChar(100), enq.ProductId || '');
  insReq.input('ProductName', sql.NVarChar(255), productName);
  insReq.input('Category', sql.NVarChar(255), quote.Category || '');
  insReq.input('Grade', sql.NVarChar(255), quote.Grade || '');
  insReq.input('BuyerCompanyName', sql.NVarChar(255), enq.CompanyName || 'Valued Buyer');
  insReq.input('BuyerContactPerson', sql.NVarChar(255), enq.ContactPerson || '');
  insReq.input('BuyerEmail', sql.NVarChar(255), enq.Email || '');
  insReq.input('BuyerPhone', sql.NVarChar(50), enq.Phone || '');
  insReq.input('DeliveryLocation', sql.NVarChar(255), enq.DeliveryLocation || quote.Destination || '');
  insReq.input('Region', sql.NVarChar(100), enq.Region || 'Domestic');
  insReq.input('TotalPoolDemand', sql.Decimal(18, 2), totalPoolDemand);
  insReq.input('RequestedQuantity', sql.Decimal(18, 2), reqQty);
  insReq.input('AllocatedQuantity', sql.Decimal(18, 2), allocatedQty);
  insReq.input('Uom', sql.NVarChar(50), quote.Uom || enq.Uom || 'MT');
  insReq.input('OfferedUnitPrice', sql.Decimal(18, 2), combinedUnitPrice);
  insReq.input('Currency', sql.NVarChar(20), quote.Currency || 'INR');
  insReq.input('PriceBasis', sql.NVarChar(100), quote.PriceBasis || 'FOR Destination');
  insReq.input('FreightIncluded', sql.Bit, freightIncluded ? 1 : 0);
  insReq.input('FreightCharges', sql.Decimal(18, 2), freightCharges);
  insReq.input('GstRate', sql.NVarChar(50), gstRateStr);
  insReq.input('GstAmount', sql.Decimal(18, 2), totalGst);
  insReq.input('OtherCharges', sql.Decimal(18, 2), 0);
  insReq.input('TotalBasicAmount', sql.Decimal(18, 2), totalBasic);
  insReq.input('TotalEstimatedValue', sql.Decimal(18, 2), totalEstimated);
  insReq.input('DeliveryLeadTimeDays', sql.Int, quote.DeliveryLeadTimeDays ? Number(quote.DeliveryLeadTimeDays) : null);
  insReq.input('ExpectedDispatchDate', sql.Date, quote.ExpectedDispatchDate ? new Date(quote.ExpectedDispatchDate) : null);
  insReq.input('ExpectedDeliveryDate', sql.Date, quote.ExpectedDeliveryDate ? new Date(quote.ExpectedDeliveryDate) : null);
  insReq.input('DeliverySchedule', sql.NVarChar(100), quote.DeliverySchedule || 'As per Schedule');
  insReq.input('TransportationResponsibility', sql.NVarChar(100), quote.TransportationResponsibility || 'Supplier Scope');
  insReq.input('SupplierPaymentTerms', sql.NVarChar(255), quote.PaymentTerms || 'Standard Terms');
  insReq.input('AdvancePaymentPercentage', sql.Decimal(5, 2), Number(quote.AdvancePaymentPercentage) || 0);
  insReq.input('CreditPeriodDays', sql.Int, Number(quote.CreditPeriodDays) || 0);
  insReq.input('VendorNameSnapshot', sql.NVarChar(255), quote.VendorName || '');
  insReq.input('OfferSequence', sql.Int, offerSequence);
  insReq.input('PreviousAllocationRef', sql.NVarChar(100), previousAllocRef);

  if (matchingExisting) {
    await insReq.query(`
      UPDATE [dbo].[BuyerAllocations]
      SET AllocatedQuantity = @AllocatedQuantity,
          OfferedUnitPrice = @OfferedUnitPrice,
          OtherCharges = @OtherCharges,
          GstAmount = @GstAmount,
          TotalBasicAmount = @TotalBasicAmount,
          TotalEstimatedValue = @TotalEstimatedValue,
          DeliveryLeadTimeDays = @DeliveryLeadTimeDays,
          ExpectedDispatchDate = @ExpectedDispatchDate,
          ExpectedDeliveryDate = @ExpectedDeliveryDate,
          SupplierPaymentTerms = @SupplierPaymentTerms,
          AdvancePaymentPercentage = @AdvancePaymentPercentage,
          CreditPeriodDays = @CreditPeriodDays,
          VendorNameSnapshot = COALESCE(NULLIF(@VendorNameSnapshot, ''), VendorNameSnapshot),
          OfferValidUntil = DATEADD(hour, 48, GETDATE()),
          UpdatedAt = GETDATE()
      WHERE Id = @ExistingId;
    `);
  } else {
    await insReq.query(`
      INSERT INTO [dbo].[BuyerAllocations] (
        AllocationRef, EnquiryId, OfferReference, RfqReference, OpportunityId, ProductId,
        ProductName, Category, Grade, BuyerCompanyName, BuyerContactPerson, BuyerEmail,
        BuyerPhone, DeliveryLocation, Region, TotalPoolDemand, RequestedQuantity,
        AllocatedQuantity, Uom, OfferedUnitPrice, Currency, PriceBasis, FreightIncluded,
        FreightCharges, GstRate, GstAmount, OtherCharges, TotalBasicAmount, TotalEstimatedValue,
        DeliveryLeadTimeDays, ExpectedDispatchDate, ExpectedDeliveryDate, DeliverySchedule,
        TransportationResponsibility, SupplierPaymentTerms, AdvancePaymentPercentage,
        CreditPeriodDays, OfferValidityHours, OfferValidUntil, Status,
        VendorNameSnapshot, OfferSequence, PreviousAllocationRef, CreatedAt, UpdatedAt
      ) VALUES (
        @AllocationRef, @EnquiryId, @OfferReference, @RfqReference, @OpportunityId, @ProductId,
        @ProductName, @Category, @Grade, @BuyerCompanyName, @BuyerContactPerson, @BuyerEmail,
        @BuyerPhone, @DeliveryLocation, @Region, @TotalPoolDemand, @RequestedQuantity,
        @AllocatedQuantity, @Uom, @OfferedUnitPrice, @Currency, @PriceBasis, @FreightIncluded,
        @FreightCharges, @GstRate, @GstAmount, @OtherCharges, @TotalBasicAmount, @TotalEstimatedValue,
        @DeliveryLeadTimeDays, @ExpectedDispatchDate, @ExpectedDeliveryDate, @DeliverySchedule,
        @TransportationResponsibility, @SupplierPaymentTerms, @AdvancePaymentPercentage,
        @CreditPeriodDays, 48, DATEADD(hour, 48, GETDATE()), 'Allocated',
        @VendorNameSnapshot, @OfferSequence, @PreviousAllocationRef, GETDATE(), GETDATE()
      );
    `);
  }

  return {
    allocationRef: allocRef,
    offerSequence,
    previousAllocationRef: previousAllocRef,
    offerReference: quote.OfferReference,
    buyerCompanyName: enq.CompanyName,
    buyerEmail: enq.Email,
    allocatedQuantity: allocatedQty,
    unitPrice: combinedUnitPrice,
    totalEstimated
  };
}

// Strict zero-seller-disclosure consolidated email when Admin sends 1 or more received quotations to a registered buyer
function buildConsolidatedBuyerQuotesEmailHtml({ buyer, productName, rfqReference, options = [], appBaseUrl = 'https://synergy5m.com', customMessage = '' }) {
  const primaryRef = options[0]?.AllocationRef || '';
  const portalUrl = buildSignedBuyerOfferUrl(appBaseUrl, primaryRef);

  const rowsHtml = options.map((opt, idx) => {
    const seq = opt.OfferSequence || idx + 1;
    const rate = opt.Currency === 'USD'
      ? `$${opt.OfferedUnitPrice}`
      : `₹${Number(opt.OfferedUnitPrice).toLocaleString('en-IN')}`;
    const total = opt.Currency === 'USD'
      ? `$${opt.TotalEstimatedValue}`
      : `₹${Number(opt.TotalEstimatedValue).toLocaleString('en-IN')}`;
    const optionUrl = buildSignedBuyerOfferUrl(appBaseUrl, opt.AllocationRef);

    return `
      <tr style="border-bottom: 1px solid #e2e8f0; background-color: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="padding: 12px 10px; font-size: 13px; color: #0f172a;">
          <strong style="color: #0e7c86;">Supplier Option #${seq}</strong>
          <div style="font-size: 11px; color: #64748b; font-family: monospace;">${opt.AllocationRef}</div>
        </td>
        <td style="padding: 12px 10px; font-size: 13.5px; font-weight: 800; color: #0f172a;">
          ${rate} / ${opt.Uom || 'MT'}
          <div style="font-size: 11px; font-weight: 500; color: #64748b;">
            ${opt.FreightIncluded ? 'Freight Included' : `+₹${opt.FreightCharges || 0} Freight`} · +${opt.GstRate || '18%'} GST
          </div>
        </td>
        <td style="padding: 12px 10px; font-size: 13px; font-weight: 700; color: #047857;">
          ${total}
          <div style="font-size: 11px; font-weight: 500; color: #64748b;">For ${opt.AllocatedQuantity} ${opt.Uom || 'MT'}</div>
        </td>
        <td style="padding: 12px 10px; font-size: 12px; color: #334155;">
          ${opt.DeliveryLeadTimeDays ? `${opt.DeliveryLeadTimeDays} Days` : 'Standard'}
          <div style="font-size: 11px; color: #64748b;">${opt.SupplierPaymentTerms || 'Standard Terms'}</div>
        </td>
        <td style="padding: 12px 10px; text-align: right;">
          <a href="${optionUrl}" target="_blank" style="display: inline-block; background-color: #0e7c86; color: #ffffff; padding: 7px 12px; font-size: 11.5px; font-weight: 700; text-decoration: none; border-radius: 6px;">
            Review / Select
          </a>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Quotations Received for Your Enquiry: ${productName}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Inter', Helvetica, Arial, sans-serif; color: #334155;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 28px 0;">
        <tr>
          <td align="center">
            <table width="680" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.06);">
              <tr>
                <td style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); padding: 22px 28px;">
                  <table width="100%" border="0" cellspacing="0" cellpadding="0">
                    <tr>
                      <td width="48">
                        <div style="width: 44px; height: 44px; background: #ffffff; border-radius: 8px; text-align: center; line-height: 44px; font-weight: 800; color: #0e7c86; font-size: 17px;">S5</div>
                      </td>
                      <td style="padding-left: 12px;">
                        <h1 style="color: #ffffff; margin: 0; font-size: 19px; font-weight: 700;">Synergy5M Procurement Consortium</h1>
                        <p style="color: #ccfbf1; margin: 2px 0 0; font-size: 12px;">Mediated Supplier Quotations • RFQ: ${rfqReference}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <tr>
                <td style="padding: 28px 32px;">
                  <div style="display: inline-block; background-color: #ecfdf5; color: #047857; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 6px; text-transform: uppercase; margin-bottom: 12px;">
                    📋 ${options.length} Verified Supplier ${options.length === 1 ? 'Quotation' : 'Quotations'} Received
                  </div>

                  <h2 style="color: #0f172a; font-size: 20px; margin: 0 0 12px 0; font-weight: 700;">
                    Dear ${buyer.CompanyName || buyer.ContactPerson || 'Valued Partner'},
                  </h2>

                  <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 14px 0;">
                    We have received <strong>${options.length} ${options.length === 1 ? 'quotation' : 'quotations'}</strong> against your enquiry for <strong>${productName}</strong> (${buyer.RequiredQuantity} ${buyer.Uom || 'MT'} · Delivery: ${buyer.DeliveryLocation || 'Registered Plant'}).
                  </p>

                  <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 18px 0;">
                    Please review the supplier options below and select your <strong>good-fit quotation(s)</strong>. You can <strong>Approve (Award) one or more quotations</strong>, <strong>Request Negotiation</strong> on pricing/terms, or <strong>Decline</strong> any option directly from your portal.
                  </p>

                  ${customMessage ? `
                    <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 12px 14px; margin-bottom: 18px; font-size: 13px; color: #9a3412;">
                      <strong>Sourcing Desk Note:</strong> ${escapeHtml(customMessage)}
                    </div>
                  ` : ''}

                  <div style="background-color: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 11px 14px; margin-bottom: 20px; font-size: 12.5px; color: #0f766e;">
                    🔒 <strong>Confidential Facilitated Trade:</strong> Supplier identities and contact details remain strictly confidential with Synergy5M LLP. All negotiations, approvals, and fulfillment are coordinated solely through Synergy5M.
                  </div>

                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin-bottom: 24px; border-collapse: collapse;">
                    <thead>
                      <tr style="background-color: #f1f5f9;">
                        <th align="left" style="padding: 10px; font-size: 11.5px; color: #475569; text-transform: uppercase;">Supplier Option</th>
                        <th align="left" style="padding: 10px; font-size: 11.5px; color: #475569; text-transform: uppercase;">Unit Rate</th>
                        <th align="left" style="padding: 10px; font-size: 11.5px; color: #475569; text-transform: uppercase;">Landed Total</th>
                        <th align="left" style="padding: 10px; font-size: 11.5px; color: #475569; text-transform: uppercase;">Delivery &amp; Terms</th>
                        <th align="right" style="padding: 10px; font-size: 11.5px; color: #475569; text-transform: uppercase;">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rowsHtml}
                    </tbody>
                  </table>

                  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="text-align: center; margin-bottom: 20px;">
                    <tr>
                      <td>
                        <a href="${portalUrl}" target="_blank" style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); color: #ffffff; padding: 14px 28px; font-size: 14.5px; font-weight: 700; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(14, 124, 134, 0.3);">
                          👉 Compare All Options &amp; Approve Good-Fit Seller(s)
                        </a>
                      </td>
                    </tr>
                  </table>

                  <p style="font-size: 12px; color: #94a3b8; text-align: center; margin: 0;">
                    Need assistance negotiating terms? Use the Request Negotiation button inside the portal or write to <a href="mailto:sales@synergy5m.com" style="color: #0e7c86;">sales@synergy5m.com</a>.
                  </p>
                </td>
              </tr>

              <tr>
                <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 28px; text-align: center; font-size: 12px; color: #64748b;">
                  Synergy5M LLP • Pune, Maharashtra, India • <a href="https://synergy5m.com/" style="color: #0e7c86; text-decoration: none;">https://synergy5m.com/</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}

// Helper to build a clean buyer offer email with optional multi-offer cross-link & negotiation acceptance notice
function buildBuyerOfferEmailHtml({ alloc, firstOffer = null, offerNumber = 1, appBaseUrl = 'https://synergy5m.com', isRevisedNegotiation = false }) {
  const viewOfferUrl = buildSignedBuyerOfferUrl(appBaseUrl, alloc.AllocationRef);
  const unitPriceDisplay = alloc.Currency === 'USD' ? `$${alloc.OfferedUnitPrice}` : `₹${Number(alloc.OfferedUnitPrice).toLocaleString('en-IN')}`;
  const totalEstDisplay = alloc.Currency === 'USD' ? `$${alloc.TotalEstimatedValue}` : `₹${Number(alloc.TotalEstimatedValue).toLocaleString('en-IN')}`;

  let linkedOfferBlockHtml = '';
  if (firstOffer && firstOffer.AllocationRef) {
    const firstOfferUrl = buildSignedBuyerOfferUrl(appBaseUrl, firstOffer.AllocationRef);
    const firstPriceDisplay = firstOffer.Currency === 'USD'
      ? `$${firstOffer.OfferedUnitPrice}`
      : `₹${Number(firstOffer.OfferedUnitPrice).toLocaleString('en-IN')}`;
    const firstTotalDisplay = firstOffer.Currency === 'USD'
      ? `$${firstOffer.TotalEstimatedValue}`
      : `₹${Number(firstOffer.TotalEstimatedValue).toLocaleString('en-IN')}`;

    linkedOfferBlockHtml = `
      <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 16px; margin-bottom: 22px;">
        <div style="font-size: 12px; font-weight: 800; color: #1d4ed8; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 6px;">
          🔗 Additional Supply Option Found (Offer #${offerNumber} · Linked to Offer #1)
        </div>
        <p style="font-size: 13.5px; color: #1e3a8a; line-height: 1.55; margin: 0 0 12px 0;">
          You already received an earlier consortium offer (<strong>#${firstOffer.AllocationRef}</strong> at <strong>${firstPriceDisplay}/${firstOffer.Uom || alloc.Uom}</strong>) for <strong>${alloc.ProductName}</strong>. However, we have secured <strong>another supply option (Offer #${offerNumber})</strong> for your review so you can compare and choose the best fit—or Accept, Decline, or Request Negotiation on this offer below:
        </p>
        <table width="100%" border="0" cellspacing="0" cellpadding="6" style="background-color: #ffffff; border: 1px solid #dbeafe; border-radius: 8px; font-size: 12.5px; margin-bottom: 12px;">
          <tr style="background-color: #f8fafc;">
            <th align="left" style="color: #475569; font-weight: 700;">Offer Reference</th>
            <th align="left" style="color: #475569; font-weight: 700;">Unit Rate</th>
            <th align="left" style="color: #475569; font-weight: 700;">Landed Total</th>
            <th align="left" style="color: #475569; font-weight: 700;">Lead Time</th>
          </tr>
          <tr>
            <td style="color: #1e293b;"><strong>Offer #1:</strong> ${firstOffer.AllocationRef}</td>
            <td style="color: #0f172a; font-weight: 700;">${firstPriceDisplay}/${firstOffer.Uom || alloc.Uom}</td>
            <td style="color: #334155;">${firstTotalDisplay}</td>
            <td style="color: #475569;">${firstOffer.DeliveryLeadTimeDays ? `${firstOffer.DeliveryLeadTimeDays} Days` : 'Standard'}</td>
          </tr>
          <tr style="background-color: #f0fdfa;">
            <td style="color: #0e7c86;"><strong>Offer #${offerNumber} (New):</strong> ${alloc.AllocationRef}</td>
            <td style="color: #0e7c86; font-weight: 800;">${unitPriceDisplay}/${alloc.Uom}</td>
            <td style="color: #047857; font-weight: 700;">${totalEstDisplay}</td>
            <td style="color: #0f172a;">${alloc.DeliveryLeadTimeDays ? `${alloc.DeliveryLeadTimeDays} Days` : 'Standard'}</td>
          </tr>
        </table>
        <div style="text-align: left;">
          <a href="${firstOfferUrl}" target="_blank" style="display: inline-block; background-color: #ffffff; border: 1px solid #2563eb; color: #1d4ed8; padding: 8px 14px; font-size: 12.5px; font-weight: 700; text-decoration: none; border-radius: 6px;">
            🔗 Revisit Your 1st Offer (#${firstOffer.AllocationRef})
          </a>
        </div>
      </div>
    `;
  }

  let negotiationBannerHtml = '';
  if (isRevisedNegotiation || alloc.Status === 'Negotiation Accepted') {
    negotiationBannerHtml = `
      <div style="background-color: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 14px 16px; margin-bottom: 20px;">
        <div style="font-size: 12px; font-weight: 800; color: #166534; text-transform: uppercase; margin-bottom: 4px;">
          ✅ Accepted for Negotiation — Forwarded Confidentially to Supplier
        </div>
        <p style="font-size: 13px; color: #15803d; margin: 0; line-height: 1.5;">
          Your negotiation request has been approved by the Synergy5M Consortium sourcing desk and confidentially communicated to the supplier (your company name, email, and contact details remain strictly undisclosed).
          ${alloc.AdminNegotiationResponse ? `<br/><strong>Consortium Response:</strong> ${escapeHtml(alloc.AdminNegotiationResponse)}` : ''}
        </p>
      </div>
    `;
  }

  const badgeLabel = firstOffer
    ? `✨ Additional Consortium Option (Offer #${offerNumber})`
    : isRevisedNegotiation || alloc.Status === 'Negotiation Accepted'
      ? '🤝 Revised Negotiated Offer'
      : '🎉 Bulk Discount Secured';

  return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Consortium Offer Ready: ${escapeHtml(alloc.ProductName)}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #fff7ed; font-family: 'Inter', Helvetica, Arial, sans-serif; color: #334155;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fff7ed; padding: 30px 0;">
          <tr>
            <td align="center">
              <table width="650" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(249, 115, 22, 0.08); border: 1px solid #fed7aa;">
                <!-- Header -->
                <tr>
                  <td style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); padding: 24px 30px; text-align: left;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="55" style="vertical-align: middle;">
                          <div style="width: 48px; height: 48px; background: #ffffff; border-radius: 8px; text-align: center; line-height: 48px; font-weight: 800; color: #0e7c86; font-size: 18px;">
                            S5
                          </div>
                        </td>
                        <td style="vertical-align: middle; padding-left: 14px;">
                          <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">Synergy5M Consortium</h1>
                          <p style="color: #ccfbf1; margin: 2px 0 0 0; font-size: 12.5px;">B2B Collective Procurement &amp; Sourcing • Ref: ${alloc.AllocationRef}</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Content -->
                <tr>
                  <td style="padding: 30px 40px;">
                    <div style="display: inline-block; background-color: #ecfdf5; color: #047857; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 6px; text-transform: uppercase; margin-bottom: 12px;">
                      ${badgeLabel}
                    </div>
                    
                    <h2 style="color: #0f172a; font-size: 20px; margin: 0 0 14px 0; font-weight: 700;">
                      Great News, ${escapeHtml(alloc.BuyerCompanyName || alloc.BuyerContactPerson || 'Partner')}!
                    </h2>

                    ${negotiationBannerHtml}
                    ${linkedOfferBlockHtml}

                    <p style="font-size: 14.5px; line-height: 1.6; color: #475569; margin: 0 0 20px 0;">
                      Your purchase requirement for <strong>${escapeHtml(alloc.ProductName)}</strong> was aggregated with compatible industrial buyers in the Synergy5M Consortium pool (${escapeHtml(alloc.TotalPoolDemand)} ${escapeHtml(alloc.Uom)} total pooled demand).
                    </p>

                    <p style="font-size: 14.5px; line-height: 1.6; color: #475569; margin: 0 0 24px 0;">
                      We have secured an exclusive, audited factory bulk rate. Your allocated quota and pricing breakdown are ready for review (you can <strong>Accept</strong>, <strong>Request Negotiation</strong>, or <strong>Decline</strong> directly on the offer page &amp; PDF):
                    </p>

                    <!-- Commercial Summary Card -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 24px;">
                      <tr>
                        <td style="padding: 20px;">
                          <table width="100%" border="0" cellspacing="0" cellpadding="6" style="font-size: 13.5px;">
                            <tr>
                              <td style="color: #64748b; width: 40%; font-weight: 600;">Product:</td>
                              <td style="color: #0f172a; font-weight: 700;">${escapeHtml(alloc.ProductName)} (${escapeHtml(alloc.Grade || 'Standard Grade')})</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Your Allocated Volume:</td>
                              <td style="color: #047857; font-weight: 800; font-size: 15px;">${alloc.AllocatedQuantity} ${alloc.Uom}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Consortium Unit Rate:</td>
                              <td style="color: #0f172a; font-weight: 800; font-size: 16px;">${unitPriceDisplay} / ${alloc.Uom}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Freight Terms:</td>
                              <td style="color: #334155;">${alloc.FreightIncluded ? 'Freight Included in Rate (Door Delivery)' : `Freight Extra (+₹${alloc.FreightCharges}/${alloc.Uom})`}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">GST / Taxes:</td>
                              <td style="color: #334155;">+${alloc.GstRate} (₹${Number(alloc.GstAmount).toLocaleString('en-IN')})</td>
                            </tr>
                            <tr style="border-top: 1px solid #cbd5e1;">
                              <td style="color: #0f172a; font-weight: 700; padding-top: 10px;">Total Landed Order Value:</td>
                              <td style="color: #047857; font-weight: 800; font-size: 17px; padding-top: 10px;">${totalEstDisplay}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Payment Terms:</td>
                              <td style="color: #334155;">${escapeHtml(alloc.SupplierPaymentTerms || 'Direct Supplier Terms')}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Turnaround / Lead Time:</td>
                              <td style="color: #334155;">${alloc.DeliveryLeadTimeDays ? `${escapeHtml(alloc.DeliveryLeadTimeDays)} Days` : 'Standard Ready Dispatch'}</td>
                            </tr>
                            <tr>
                              <td style="color: #64748b; font-weight: 600;">Delivery Destination:</td>
                              <td style="color: #334155;">📍 ${escapeHtml(alloc.DeliveryLocation)}</td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>

                    <!-- Validity Alert -->
                    <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 12px 16px; margin-bottom: 26px; font-size: 13px; color: #9a3412;">
                      ⏳ <strong>Validity Notice:</strong> This pooled bulk quotation rate is reserved for your account for <strong>48 Hours</strong>. Please review to <strong>Accept</strong>, <strong>Submit Negotiation</strong>, or <strong>Decline</strong>.
                    </div>

                    <!-- CTA Button -->
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="text-align: center; margin-bottom: 24px;">
                      <tr>
                        <td>
                          <a href="${viewOfferUrl}" target="_blank" style="background: linear-gradient(135deg, #0e7c86 0%, #065e66 100%); color: #ffffff; padding: 14px 32px; font-size: 14.5px; font-weight: 700; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 14px rgba(14, 124, 134, 0.35);">
                            👉 Review Offer (Accept / Negotiate / Decline)
                          </a>
                        </td>
                      </tr>
                    </table>

                    <p style="font-size: 12px; color: #94a3b8; text-align: center; margin: 0;">
                      Questions or need assistance? Reply to this email or reach us at <a href="mailto:sales@synergy5m.com" style="color: #0e7c86;">sales@synergy5m.com</a>.
                    </p>
                  </td>
                </tr>

                <!-- Footer -->
                <tr>
                  <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 30px; text-align: center; font-size: 12px; color: #64748b;">
                    Synergy5M LLP • Pune, Maharashtra, India • <a href="https://synergy5m.com/" style="color: #0e7c86; text-decoration: none;">https://synergy5m.com/</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
  `;
}

// Generate or refresh buyer allocations for an awarded or selected quote (supports multiple seller offers per buyer/RFQ)
app.post('/api/buyer-allocations/generate', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);
    await cleanupOrphanedBuyerAllocations(pool);

    const { offerRef, rfqReference, productName } = req.body;
    if (!rfqReference || !productName) {
      return res.status(400).json({ success: false, message: 'rfqReference and productName are required.' });
    }

    // 1. Fetch target quote (specific offerRef when supplied, otherwise awarded/split/latest)
    let quoteQuery = `
      SELECT TOP 1 * FROM [dbo].[SupplyOfffertbl]
      WHERE RfqReference = @RfqRef 
        AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
    `;
    if (offerRef) {
      quoteQuery += ` AND OfferReference = @OfferRef`;
    } else {
      quoteQuery += ` AND (Status = 'Awarded' OR Status = 'Split Awarded' OR Status = 'Quotation Received' OR Status = 'Under Negotiation') ORDER BY CASE WHEN Status = 'Awarded' THEN 1 WHEN Status = 'Split Awarded' THEN 2 WHEN Status = 'Under Negotiation' THEN 3 ELSE 4 END, CreatedAt DESC`;
    }

    const qReq = pool.request();
    qReq.input('RfqRef', sql.NVarChar(100), rfqReference);
    qReq.input('ProdName', sql.NVarChar(255), productName);
    if (offerRef) qReq.input('OfferRef', sql.NVarChar(100), offerRef);

    const qRes = await qReq.query(quoteQuery);
    const quote = qRes.recordset[0];

    if (!quote) {
      return res.status(404).json({ success: false, message: 'No quotation found to generate allocations from.' });
    }

    // 2. Fetch all participating buyer enquiries for this product
    const bReq = pool.request();
    bReq.input('ProdName', sql.NVarChar(255), productName);
    const bRes = await bReq.query(`
      SELECT ce.* 
      FROM [dbo].[CollectiveEnquiries] ce
      WHERE LOWER(LTRIM(RTRIM(ce.ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
        AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      ORDER BY ce.Id ASC
    `);

    const enquiries = bRes.recordset || [];
    if (enquiries.length === 0) {
      return res.status(404).json({ success: false, message: `No buyer enquiries found for ${productName}.` });
    }

    const totalPoolDemand = enquiries.reduce((sum, e) => sum + (parseFloat(e.RequiredQuantity) || 0), 0) || 1;
    const allocationsGenerated = [];

    for (const enq of enquiries) {
      const allocResult = await upsertBuyerAllocationForQuoteAndEnquiry({
        pool,
        quote,
        enq,
        rfqReference,
        productName,
        totalPoolDemand
      });
      allocationsGenerated.push(allocResult);
    }

    const linkedCount = allocationsGenerated.filter((a) => a.offerSequence > 1).length;
    return res.json({
      success: true,
      message: linkedCount > 0
        ? `Generated ${allocationsGenerated.length} buyer allocation records for Offer #${allocationsGenerated[0].offerSequence} (linked to earlier Offer #1). Click "Send Offer Email" to dispatch with the 1st offer reference link.`
        : `Successfully generated ${allocationsGenerated.length} buyer allocation records. Offers are in Allocated status. You can now click "Send Offer Email" for each buyer when ready.`,
      allocations: allocationsGenerated
    });
  } catch (err) {
    console.error('Error generating buyer allocations:', err);
    return res.status(500).json({ success: false, message: `Server error generating buyer allocations: ${err.message}` });
  }
});

// Fetch allocations for admin view (strictly excludes orphaned or cancelled parent enquiries / deleted seller quotes)
app.get('/api/buyer-allocations', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.json({ success: true, data: [] });

    await ensureBuyerAllocationsTable(pool);
    await cleanupOrphanedBuyerAllocations(pool);

    const { rfqReference, productName } = req.query;
    let query = `
      SELECT ba.*,
             COALESCE(NULLIF(ba.VendorNameSnapshot, ''), s.VendorName, '') AS VendorName
      FROM [dbo].[BuyerAllocations] ba
      INNER JOIN [dbo].[SupplyOfffertbl] s ON s.OfferReference = ba.OfferReference
      INNER JOIN [dbo].[CollectiveEnquiries] ce ON ce.Id = ba.EnquiryId AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      WHERE 1=1
    `;
    const request = pool.request();

    if (rfqReference) {
      query += ` AND ba.RfqReference = @RfqRef`;
      request.input('RfqRef', sql.NVarChar(100), rfqReference);
    }
    if (productName) {
      query += ` AND LOWER(LTRIM(RTRIM(ba.ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))`;
      request.input('ProdName', sql.NVarChar(255), productName);
    }

    query += ` ORDER BY ba.BuyerCompanyName ASC, ISNULL(ba.OfferSequence, 1) ASC, ba.Id DESC`;
    const result = await request.query(query);

    return res.json({ success: true, data: result.recordset || [] });
  } catch (err) {
    console.error('Error fetching buyer allocations:', err.message);
    return res.status(500).json({ success: false, message: 'Server error fetching buyer allocations.' });
  }
});

// Delete a specific buyer allocation record manually from Stage 7
app.delete('/api/buyer-allocations/:ref', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);
    const ref = req.params.ref;
    if (!ref) {
      return res.status(400).json({ success: false, message: 'Allocation reference is required.' });
    }

    const delReq = pool.request();
    delReq.input('Ref', sql.NVarChar(100), ref);
    const delRes = await delReq.query(`
      DELETE FROM [dbo].[BuyerAllocations]
      WHERE AllocationRef = @Ref OR CAST(Id AS NVARCHAR(50)) = @Ref;
    `);

    return res.json({
      success: true,
      deletedCount: delRes.rowsAffected?.[0] || 0,
      message: `Allocation ${ref} removed.`
    });
  } catch (err) {
    console.error('Error deleting buyer allocation:', err.message);
    return res.status(500).json({ success: false, message: 'Server error deleting buyer allocation.' });
  }
});

// Fetch single buyer allocation for public/buyer offer view (STRICT PRIVACY: Seller info masked)
// Also returns linkedOffers for the same EnquiryId + RfqReference so Offer #2 links cleanly back to Offer #1
app.get('/api/buyer-allocations/view/:ref', publicFormLimiter, async (req, res) => {
  try {
    const ref = String(req.params.ref || '').trim();
    const adminCheck = isValidAdminRequest(req);
    if (!ref || (!adminCheck.valid && !verifyBuyerOfferRef(ref, req.query.sig))) {
      return res.status(404).json({ success: false, notFound: true, message: 'Allocation offer not found or link has expired.' });
    }

    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);
    await cleanupOrphanedBuyerAllocations(pool);

    const request = pool.request();
    request.input('Ref', sql.NVarChar(100), ref);
    const refWhereSql = adminCheck.valid
      ? '(ba.AllocationRef = @Ref OR CAST(ba.Id AS NVARCHAR(50)) = @Ref)'
      : 'ba.AllocationRef = @Ref';

    const result = await request.query(`
      SELECT 
        ba.Id,
        ba.AllocationRef,
        ba.EnquiryId,
        ba.RfqReference,
        ba.ProductName,
        ba.Category,
        ba.Grade,
        ba.BuyerCompanyName,
        ba.BuyerContactPerson,
        ba.DeliveryLocation,
        ba.Region,
        ba.TotalPoolDemand,
        ba.RequestedQuantity,
        ba.AllocatedQuantity,
        ba.Uom,
        ba.OfferedUnitPrice,
        ba.Currency,
        ba.PriceBasis,
        ba.FreightIncluded,
        ba.FreightCharges,
        ba.GstRate,
        ba.GstAmount,
        ba.OtherCharges,
        ba.TotalBasicAmount,
        ba.TotalEstimatedValue,
        ba.DeliveryLeadTimeDays,
        ba.ExpectedDispatchDate,
        ba.ExpectedDeliveryDate,
        ba.DeliverySchedule,
        ba.TransportationResponsibility,
        ba.SupplierPaymentTerms,
        ba.AdvancePaymentPercentage,
        ba.CreditPeriodDays,
        ba.OfferValidityHours,
        ba.OfferValidUntil,
        ba.Status,
        ba.OfferEmailSentAt,
        ba.BuyerAcceptedAt,
        ba.BuyerRemarks,
        ba.OfferSequence,
        ba.PreviousAllocationRef,
        ba.BuyerNegotiatedPrice,
        ba.BuyerNegotiatedTerms,
        ba.BuyerNegotiatedAt,
        ba.AdminNegotiationResponse,
        ba.NegotiationStatus,
        ba.CreatedAt
      FROM [dbo].[BuyerAllocations] ba
      INNER JOIN [dbo].[SupplyOfffertbl] s ON s.OfferReference = ba.OfferReference
      INNER JOIN [dbo].[CollectiveEnquiries] ce ON ce.Id = ba.EnquiryId AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      WHERE ${refWhereSql}
    `);

    const record = result.recordset[0];
    if (!record) {
      return res.status(404).json({ success: false, message: 'Allocation offer not found or link has expired.' });
    }

    // STRICT PRIVACY: Seller name is intentionally masked
    record.SourcingPartner = "Verified Synergy5M Consortium Partner";

    // Fetch all linked offers for this same buyer enquiry & RFQ (seller identity strictly masked)
    const linkedReq = pool.request();
    linkedReq.input('EnquiryId', sql.Int, record.EnquiryId);
    linkedReq.input('RfqReference', sql.NVarChar(100), record.RfqReference);
    const linkedRes = await linkedReq.query(`
      SELECT 
        ba.Id,
        ba.AllocationRef,
        ISNULL(ba.OfferSequence, 1) AS OfferSequence,
        ba.PreviousAllocationRef,
        ba.OfferedUnitPrice,
        ba.Currency,
        ba.Uom,
        ba.FreightIncluded,
        ba.FreightCharges,
        ba.GstRate,
        ba.TotalEstimatedValue,
        ba.DeliveryLeadTimeDays,
        ba.SupplierPaymentTerms,
        ba.Status,
        ba.OfferValidUntil,
        ba.OfferEmailSentAt,
        ba.BuyerNegotiatedPrice,
        ba.NegotiationStatus,
        ba.CreatedAt
      FROM [dbo].[BuyerAllocations] ba
      INNER JOIN [dbo].[SupplyOfffertbl] s ON s.OfferReference = ba.OfferReference
      INNER JOIN [dbo].[CollectiveEnquiries] ce ON ce.Id = ba.EnquiryId AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      WHERE ba.EnquiryId = @EnquiryId AND ba.RfqReference = @RfqReference
      ORDER BY ISNULL(ba.OfferSequence, 1) ASC, ba.Id ASC
    `);

    const linkedOffers = (linkedRes.recordset || []).map((item, idx) => ({
      ...item,
      OfferSequence: item.OfferSequence || idx + 1,
      SourcingPartner: `Verified Consortium Supplier #${item.OfferSequence || idx + 1}`,
      sig: signBuyerOfferRef(item.AllocationRef),
    }));

    return res.json({ success: true, data: record, linkedOffers });
  } catch (err) {
    console.error('Error fetching buyer offer view:', err.message);
    return res.status(500).json({ success: false, message: 'Server error loading offer details.' });
  }
});

// GET /api/commercial-evaluation/registered-buyers
// Fetches ALL registered buyers for a product (from CollectiveEnquiries) and maps their sent quotations
app.get('/api/commercial-evaluation/registered-buyers', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.json({ success: true, buyers: [] });

    await ensureBuyerAllocationsTable(pool);
    await cleanupOrphanedBuyerAllocations(pool);

    const { productName, rfqReference } = req.query;
    if (!productName) {
      return res.json({ success: true, buyers: [] });
    }

    const bReq = pool.request();
    bReq.input('ProdName', sql.NVarChar(255), productName);
    const bRes = await bReq.query(`
      SELECT
        ce.Id,
        ce.ProductId,
        ce.ProductName,
        ce.CompanyName,
        ce.ContactPerson,
        ce.Email,
        ce.Phone,
        ce.RequiredQuantity,
        ce.Uom,
        ce.DeliveryLocation,
        ISNULL(ce.Region, 'Domestic') AS Region,
        ce.TargetDeliveryDate,
        ce.Comments,
        ISNULL(ce.Status, 'Submitted') AS Status,
        ce.CreatedAt
      FROM [dbo].[CollectiveEnquiries] ce
      WHERE LOWER(LTRIM(RTRIM(ce.ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
        AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      ORDER BY ce.Id ASC
    `);

    const enquiries = bRes.recordset || [];

    const aReq = pool.request();
    aReq.input('ProdName', sql.NVarChar(255), productName);
    let allocSql = `
      SELECT
        ba.*,
        COALESCE(NULLIF(ba.VendorNameSnapshot, ''), s.VendorName, '') AS VendorName
      FROM [dbo].[BuyerAllocations] ba
      INNER JOIN [dbo].[SupplyOfffertbl] s ON s.OfferReference = ba.OfferReference
      INNER JOIN [dbo].[CollectiveEnquiries] ce ON ce.Id = ba.EnquiryId AND (ce.Status IS NULL OR ce.Status <> 'Cancelled')
      WHERE LOWER(LTRIM(RTRIM(ba.ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
    `;
    if (rfqReference) {
      aReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      allocSql += ` AND ba.RfqReference = @RfqRef`;
    }
    allocSql += ` ORDER BY ISNULL(ba.OfferSequence, 1) ASC, ba.Id ASC`;

    const aRes = await aReq.query(allocSql);
    const allocList = aRes.recordset || [];

    const buyers = enquiries.map((enq) => ({
      ...enq,
      allocations: allocList.filter((a) => Number(a.EnquiryId) === Number(enq.Id))
    }));

    return res.json({ success: true, buyers });
  } catch (err) {
    console.error('Error fetching registered buyers for commercial evaluation:', err.message);
    return res.status(500).json({ success: false, message: 'Server error fetching registered buyers.' });
  }
});

// POST /api/buyer-allocations/send-quotations-to-buyer
// Admin dispatches 1 or more anonymized seller quotations to selected (or all) registered buyers
app.post('/api/buyer-allocations/send-quotations-to-buyer', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);
    await cleanupOrphanedBuyerAllocations(pool);

    const { rfqReference, productName, enquiryId, enquiryIds, offerRefs, customMessage } = req.body;
    if (!rfqReference || !productName) {
      return res.status(400).json({ success: false, message: 'rfqReference and productName are required.' });
    }

    const targetEnquiryIds = Array.isArray(enquiryIds) && enquiryIds.length > 0
      ? enquiryIds.map((id) => parseInt(id, 10)).filter(Boolean)
      : (enquiryId ? [parseInt(enquiryId, 10)] : []);

    // 1. Load all active enquiries for this product (for pool demand math & filtering)
    const allEnqReq = pool.request();
    allEnqReq.input('ProdName', sql.NVarChar(255), productName);
    const allEnqRes = await allEnqReq.query(`
      SELECT * FROM [dbo].[CollectiveEnquiries]
      WHERE LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
        AND (Status IS NULL OR Status <> 'Cancelled')
      ORDER BY Id ASC
    `);
    const allEnquiries = allEnqRes.recordset || [];
    if (allEnquiries.length === 0) {
      return res.status(404).json({ success: false, message: `No active buyer enquiries found for ${productName}.` });
    }

    const targetEnquiries = targetEnquiryIds.length > 0
      ? allEnquiries.filter((e) => targetEnquiryIds.includes(Number(e.Id)))
      : allEnquiries;

    if (targetEnquiries.length === 0) {
      return res.status(404).json({ success: false, message: 'Selected buyer enquiry could not be found.' });
    }

    // 2. Load selected seller quotations (or all received quotes for this product & RFQ)
    const qReq = pool.request();
    qReq.input('RfqRef', sql.NVarChar(100), rfqReference);
    qReq.input('ProdName', sql.NVarChar(255), productName);
    const qRes = await qReq.query(`
      SELECT * FROM [dbo].[SupplyOfffertbl]
      WHERE RfqReference = @RfqRef
        AND LOWER(LTRIM(RTRIM(ProductName))) = LOWER(LTRIM(RTRIM(@ProdName)))
      ORDER BY CreatedAt ASC, Id ASC
    `);
    let quotes = qRes.recordset || [];
    if (Array.isArray(offerRefs) && offerRefs.length > 0) {
      const wanted = new Set(offerRefs.map((r) => String(r).trim().toLowerCase()));
      quotes = quotes.filter((q) => wanted.has(String(q.OfferReference || '').trim().toLowerCase()));
    }

    if (quotes.length === 0) {
      return res.status(404).json({ success: false, message: 'No matching seller quotations found to send.' });
    }

    const totalPoolDemand = allEnquiries.reduce((sum, e) => sum + (parseFloat(e.RequiredQuantity) || 0), 0) || 1;
    const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');
    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";

    const emailTasks = [];
    const dispatchedBuyers = [];

    for (const enq of targetEnquiries) {
      if (!enq.Email) continue;

      const ensuredRefs = [];
      for (const quote of quotes) {
        const alloc = await upsertBuyerAllocationForQuoteAndEnquiry({
          pool,
          quote,
          enq,
          rfqReference,
          productName,
          totalPoolDemand
        });
        ensuredRefs.push(alloc.allocationRef);

        const markReq = pool.request();
        markReq.input('Ref', sql.NVarChar(100), alloc.allocationRef);
        await markReq.query(`
          UPDATE [dbo].[BuyerAllocations]
          SET Status = CASE WHEN Status IN ('Accepted', 'Negotiation Requested', 'Negotiation Accepted') THEN Status ELSE 'Offer Sent' END,
              OfferEmailSentAt = GETDATE(),
              OfferValidUntil = DATEADD(hour, 48, GETDATE()),
              UpdatedAt = GETDATE()
          WHERE AllocationRef = @Ref;
        `);
      }

      // Fetch all anonymized allocations for this buyer & RFQ (for email comparison table)
      const optReq = pool.request();
      optReq.input('EnquiryId', sql.Int, enq.Id);
      optReq.input('RfqRef', sql.NVarChar(100), rfqReference);
      const optRes = await optReq.query(`
        SELECT
          ba.AllocationRef,
          ISNULL(ba.OfferSequence, 1) AS OfferSequence,
          ba.OfferedUnitPrice,
          ba.Currency,
          ba.Uom,
          ba.FreightIncluded,
          ba.FreightCharges,
          ba.GstRate,
          ba.AllocatedQuantity,
          ba.TotalEstimatedValue,
          ba.DeliveryLeadTimeDays,
          ba.SupplierPaymentTerms,
          ba.Status
        FROM [dbo].[BuyerAllocations] ba
        INNER JOIN [dbo].[SupplyOfffertbl] s ON s.OfferReference = ba.OfferReference
        WHERE ba.EnquiryId = @EnquiryId AND ba.RfqReference = @RfqRef
        ORDER BY ISNULL(ba.OfferSequence, 1) ASC, ba.Id ASC
      `);
      const options = optRes.recordset || [];
      if (options.length === 0) continue;

      const emailHtml = buildConsolidatedBuyerQuotesEmailHtml({
        buyer: enq,
        productName,
        rfqReference,
        options,
        appBaseUrl,
        customMessage
      });

      const mailOptions = {
        from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: enq.Email,
        subject: `${options.length} Quotations Received for ${productName} — Select Your Good-Fit Supplier(s) (${rfqReference})`,
        html: emailHtml
      };
      if (salesEmail && salesEmail.toLowerCase() !== String(enq.Email).toLowerCase()) {
        mailOptions.cc = salesEmail;
      }

      emailTasks.push({ to: enq.Email, mailOptions });
      dispatchedBuyers.push({
        enquiryId: enq.Id,
        companyName: enq.CompanyName,
        email: enq.Email,
        quotesCount: options.length
      });
    }

    if (emailTasks.length === 0) {
      return res.status(400).json({ success: false, message: 'No buyer email addresses found for selected enquiries.' });
    }

    dispatchEmailTasksInBackground(emailTasks);

    return res.json({
      success: true,
      dispatchedCount: dispatchedBuyers.length,
      dispatchedBuyers,
      message: `Confidential multi-quotation email dispatched to ${dispatchedBuyers.length} registered ${dispatchedBuyers.length === 1 ? 'buyer' : 'buyers'} (seller identities strictly hidden).`
    });
  } catch (err) {
    console.error('Error dispatching quotations to buyer:', err.message);
    return res.status(500).json({ success: false, message: `Server error sending quotations to buyer: ${err.message}` });
  }
});

// Dispatch offer email to buyer ONLY when triggered from UI click (NEVER automatically)
app.post('/api/buyer-allocations/send-email', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);

    const { allocationRef } = req.body;
    if (!allocationRef) {
      return res.status(400).json({ success: false, message: 'allocationRef is required.' });
    }

    const request = pool.request();
    request.input('Ref', sql.NVarChar(100), allocationRef);
    const result = await request.query(`
      SELECT * FROM [dbo].[BuyerAllocations] WHERE AllocationRef = @Ref OR CAST(Id AS NVARCHAR(50)) = @Ref
    `);

    const alloc = result.recordset[0];
    if (!alloc) {
      return res.status(404).json({ success: false, message: 'Allocation record not found.' });
    }

    if (!alloc.BuyerEmail) {
      return res.status(400).json({ success: false, message: 'Buyer email address is missing for this allocation.' });
    }

    // Look for earlier offers sent/created for the same buyer enquiry + RFQ so the 2nd offer email links to the 1st offer
    const earlierReq = pool.request();
    earlierReq.input('EnquiryId', sql.Int, alloc.EnquiryId);
    earlierReq.input('RfqReference', sql.NVarChar(100), alloc.RfqReference);
    earlierReq.input('CurrentRef', sql.NVarChar(100), alloc.AllocationRef);
    earlierReq.input('CurrentId', sql.Int, alloc.Id);
    const earlierRes = await earlierReq.query(`
      SELECT *
      FROM [dbo].[BuyerAllocations]
      WHERE EnquiryId = @EnquiryId
        AND RfqReference = @RfqReference
        AND AllocationRef <> @CurrentRef
        AND (OfferEmailSentAt IS NOT NULL OR Id < @CurrentId)
      ORDER BY ISNULL(OfferSequence, 1) ASC, Id ASC
    `);

    const earlierOffers = earlierRes.recordset || [];
    const firstOffer = earlierOffers.length > 0 ? earlierOffers[0] : null;
    const offerNumber = alloc.OfferSequence && alloc.OfferSequence > 1
      ? alloc.OfferSequence
      : earlierOffers.length + 1;

    const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');
    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";

    const emailHtml = buildBuyerOfferEmailHtml({
      alloc,
      firstOffer,
      offerNumber,
      appBaseUrl,
      isRevisedNegotiation: alloc.Status === 'Negotiation Accepted'
    });

    const subject = firstOffer
      ? `Additional Consortium Offer #${offerNumber} Ready: ${alloc.ProductName} (Linked to Offer #${firstOffer.AllocationRef})`
      : alloc.Status === 'Negotiation Accepted'
        ? `Negotiation Accepted — Updated Offer Ready: ${alloc.ProductName} (${alloc.AllocationRef})`
        : `Consortium Offer Ready: ${alloc.ProductName} - Review Your Allocated Bulk Rate`;

    const mailOptions = {
      from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
      to: alloc.BuyerEmail,
      subject,
      html: emailHtml
    };

    if (salesEmail && salesEmail.toLowerCase() !== alloc.BuyerEmail.toLowerCase()) {
      mailOptions.cc = salesEmail;
    }

    dispatchEmailTasksInBackground([{ to: alloc.BuyerEmail, mailOptions }]);

    const upReq = pool.request();
    upReq.input('Ref', sql.NVarChar(100), alloc.AllocationRef);
    upReq.input('PrevRef', sql.NVarChar(100), firstOffer ? firstOffer.AllocationRef : (alloc.PreviousAllocationRef || null));
    upReq.input('Seq', sql.Int, offerNumber);
    await upReq.query(`
      UPDATE [dbo].[BuyerAllocations]
      SET Status = CASE WHEN Status = 'Negotiation Accepted' THEN 'Negotiation Accepted' ELSE 'Offer Sent' END,
          OfferEmailSentAt = GETDATE(),
          OfferValidUntil = DATEADD(hour, 48, GETDATE()),
          OfferSequence = COALESCE(OfferSequence, @Seq),
          PreviousAllocationRef = COALESCE(PreviousAllocationRef, @PrevRef),
          UpdatedAt = GETDATE()
      WHERE AllocationRef = @Ref;
    `);

    return res.json({
      success: true,
      message: firstOffer
        ? `Offer #${offerNumber} email dispatched to ${alloc.BuyerEmail} with direct reference link to Offer #1 (${firstOffer.AllocationRef}).`
        : `Consortium offer email successfully dispatched to ${alloc.BuyerEmail}. 48-hour validity countdown started.`
    });
  } catch (err) {
    console.error('Error dispatching buyer offer email:', err.message);
    return res.status(500).json({ success: false, message: 'Server error sending buyer offer email.' });
  }
});

// Helper: sanitize buyer commercial remarks before forwarding to seller (strips email/phone PII)
function sanitizeCommercialNoteForCounterparty(text) {
  return String(text || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/(?:\+?\d[\d\s-]{7,}\d)/g, '[redacted-contact]')
    .trim();
}

// Buyer response endpoint: Accept, Decline, or Request Negotiation
// Sends confidential status emails to BOTH Buyer (seller masked) and Seller (buyer masked), plus Admin alert
app.post('/api/buyer-allocations/respond', publicFormLimiter, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);

    const { allocationRef, response, remarks, negotiatedPrice, negotiatedTerms, approvedQuantity, sig } = req.body;
    if (!allocationRef || !response) {
      return res.status(400).json({ success: false, message: 'allocationRef and response are required.' });
    }

    const adminCheck = isValidAdminRequest(req);
    if (!adminCheck.valid && !verifyBuyerOfferRef(String(allocationRef).trim(), sig)) {
      return res.status(403).json({ success: false, message: 'Invalid or missing offer authorization signature.' });
    }

    const allowedResponses = ['accept', 'decline', 'negotiate'];
    if (!allowedResponses.includes(response)) {
      return res.status(400).json({ success: false, message: 'Invalid response action. Use accept, decline, or negotiate.' });
    }

    // Fetch existing record for context & email alert
    const curReq = pool.request();
    curReq.input('Ref', sql.NVarChar(100), String(allocationRef).trim());
    const curRes = await curReq.query(
      adminCheck.valid
        ? `SELECT TOP 1 * FROM [dbo].[BuyerAllocations] WHERE AllocationRef = @Ref OR CAST(Id AS NVARCHAR(50)) = @Ref`
        : `SELECT TOP 1 * FROM [dbo].[BuyerAllocations] WHERE AllocationRef = @Ref`
    );
    const alloc = curRes.recordset[0];
    if (!alloc) {
      return res.status(404).json({ success: false, message: 'Allocation offer not found.' });
    }

    const parsedNegPrice = negotiatedPrice !== undefined && negotiatedPrice !== null && String(negotiatedPrice).trim() !== ''
      ? parseFloat(negotiatedPrice)
      : null;

    const parsedApprovedQty = approvedQuantity !== undefined && approvedQuantity !== null && String(approvedQuantity).trim() !== ''
      ? parseFloat(approvedQuantity)
      : null;

    if (response === 'negotiate' && (!parsedNegPrice || parsedNegPrice <= 0) && !String(remarks || negotiatedTerms || '').trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a target unit price or negotiation terms.' });
    }

    const newStatus = response === 'accept'
      ? 'Accepted'
      : response === 'negotiate'
        ? 'Negotiation Requested'
        : 'Declined';

    const combinedNegTerms = [negotiatedTerms, remarks].filter(Boolean).join(' — ');
    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";
    const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');

    let finalQty = parseFloat(alloc.AllocatedQuantity) || 0;
    let finalEstimated = parseFloat(alloc.TotalEstimatedValue) || 0;
    const unitPrice = parseFloat(alloc.OfferedUnitPrice) || 0;
    const currencySym = alloc.Currency === 'USD' ? '$' : '₹';

    const upReq = pool.request();
    upReq.input('Ref', sql.NVarChar(100), alloc.AllocationRef);
    upReq.input('Status', sql.NVarChar(50), newStatus);
    upReq.input('Remarks', sql.NVarChar(sql.MAX), remarks || combinedNegTerms || '');
    upReq.input('NegPrice', sql.Decimal(18, 2), Number.isFinite(parsedNegPrice) ? parsedNegPrice : null);
    upReq.input('NegTerms', sql.NVarChar(sql.MAX), combinedNegTerms || '');

    if (response === 'negotiate') {
      await upReq.query(`
        UPDATE [dbo].[BuyerAllocations]
        SET Status = @Status,
            BuyerRemarks = @Remarks,
            BuyerNegotiatedPrice = @NegPrice,
            BuyerNegotiatedTerms = @NegTerms,
            BuyerNegotiatedAt = GETDATE(),
            NegotiationStatus = 'Pending Review',
            UpdatedAt = GETDATE()
        WHERE AllocationRef = @Ref;
      `);
    } else if (response === 'accept' && Number.isFinite(parsedApprovedQty) && parsedApprovedQty > 0) {
      finalQty = parsedApprovedQty;
      const gstRateNum = parseFloat(String(alloc.GstRate || '18%').replace(/[^0-9.]/g, '')) || 18;
      const totalBasic = Math.round(parsedApprovedQty * unitPrice);
      const totalFreight = alloc.FreightIncluded ? 0 : Math.round((parseFloat(alloc.FreightCharges) || 0) * parsedApprovedQty);
      const totalGst = Math.round((totalBasic * gstRateNum) / 100);
      finalEstimated = totalBasic + totalFreight + totalGst;

      upReq.input('AppQty', sql.Decimal(18, 2), parsedApprovedQty);
      upReq.input('TotalBasic', sql.Decimal(18, 2), totalBasic);
      upReq.input('GstAmount', sql.Decimal(18, 2), totalGst);
      upReq.input('TotalEstimated', sql.Decimal(18, 2), finalEstimated);
      await upReq.query(`
        UPDATE [dbo].[BuyerAllocations]
        SET Status = 'Accepted',
            AllocatedQuantity = @AppQty,
            TotalBasicAmount = @TotalBasic,
            GstAmount = @GstAmount,
            TotalEstimatedValue = @TotalEstimated,
            BuyerRemarks = @Remarks,
            BuyerAcceptedAt = GETDATE(),
            UpdatedAt = GETDATE()
        WHERE AllocationRef = @Ref;
      `);
    } else {
      await upReq.query(`
        UPDATE [dbo].[BuyerAllocations]
        SET Status = @Status,
            BuyerRemarks = @Remarks,
            BuyerAcceptedAt = CASE WHEN @Status = 'Accepted' THEN GETDATE() ELSE BuyerAcceptedAt END,
            UpdatedAt = GETDATE()
        WHERE AllocationRef = @Ref;
      `);
    }

    // Look up matching seller quote for Seller email dispatch (Buyer identity remains strictly hidden)
    let sellerQuote = null;
    if (alloc.OfferReference) {
      const qRes = await pool.request()
        .input('OfferRef', sql.NVarChar(100), alloc.OfferReference)
        .query(`SELECT TOP 1 * FROM [dbo].[SupplyOfffertbl] WHERE OfferReference = @OfferRef`);
      sellerQuote = qRes.recordset[0] || null;
    }

    const emailTasks = [];
    const portalUrl = buildSignedBuyerOfferUrl(appBaseUrl, alloc.AllocationRef);
    const optionLabel = `Supplier Option #${alloc.OfferSequence || 1}`;
    const maskedBuyerLabel = `Verified Consortium Buyer #BUYER-${alloc.EnquiryId}`;
    const maskedBuyerDest = alloc.DeliveryLocation || alloc.Region || 'Domestic';
    const safeBuyerNoteForSeller = sanitizeCommercialNoteForCounterparty(combinedNegTerms || remarks);

    // 1. Always notify Synergy5M Admin (full details for mediation)
    emailTasks.push({
      to: salesEmail,
      mailOptions: {
        from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: salesEmail,
        subject: response === 'accept'
          ? `✅ Buyer Approved ${optionLabel}: ${alloc.BuyerCompanyName} (${alloc.AllocationRef})`
          : response === 'negotiate'
            ? `💬 Buyer Negotiation Request: ${alloc.BuyerCompanyName} (${alloc.AllocationRef})`
            : `❌ Buyer Declined ${optionLabel}: ${alloc.BuyerCompanyName} (${alloc.AllocationRef})`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden;">
            <div style="background: ${response === 'accept' ? '#059669' : response === 'negotiate' ? '#ea580c' : '#e11d48'}; color: #ffffff; padding: 16px 22px;">
              <h3 style="margin: 0;">Buyer Response: ${newStatus}</h3>
              <p style="margin: 4px 0 0; font-size: 12.5px;">Ref: ${alloc.AllocationRef} • RFQ: ${alloc.RfqReference}</p>
            </div>
            <div style="padding: 20px 22px; font-size: 13.5px; color: #1e293b; line-height: 1.6;">
              <p><strong>Buyer:</strong> ${alloc.BuyerCompanyName} (${alloc.BuyerEmail})</p>
              <p><strong>Selected Offer:</strong> ${optionLabel} (Seller: <strong>${sellerQuote?.VendorName || alloc.VendorNameSnapshot || alloc.OfferReference}</strong>)</p>
              <p><strong>Product &amp; Volume:</strong> ${alloc.ProductName} · ${finalQty} ${alloc.Uom} @ ${currencySym}${unitPrice.toLocaleString('en-IN')}/${alloc.Uom}</p>
              ${response === 'negotiate' ? `<p><strong>Buyer Target Rate:</strong> ${Number.isFinite(parsedNegPrice) ? `${currencySym}${Number(parsedNegPrice).toLocaleString('en-IN')}/${alloc.Uom}` : 'Terms Revision'}</p>` : ''}
              <p><strong>Notes / Reason:</strong> ${combinedNegTerms || remarks || 'None provided'}</p>
              <a href="${appBaseUrl}/commercial-evaluation" style="display: inline-block; background: #0e7c86; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold;">Open Commercial Evaluation</a>
            </div>
          </div>
        `
      }
    });

    // 2. Confidential confirmation email to BUYER (Zero Seller PII)
    if (alloc.BuyerEmail) {
      const buyerSubject = response === 'accept'
        ? `✅ Offer Selection Confirmed: ${alloc.ProductName} (${alloc.AllocationRef})`
        : response === 'negotiate'
          ? `💬 Negotiation Request Sent: ${alloc.ProductName} (${alloc.AllocationRef})`
          : `Offer Declined Confirmation: ${alloc.ProductName} (${alloc.AllocationRef})`;

      const buyerMailHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 630px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: ${response === 'accept' ? '#059669' : response === 'negotiate' ? '#ea580c' : '#475569'}; color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 19px;">
              ${response === 'accept' ? '✅ Your Quotation Approval is Confirmed' : response === 'negotiate' ? '💬 Your Negotiation Request Has Been Forwarded' : 'Quotation Response Recorded'}
            </h2>
            <p style="margin: 4px 0 0; font-size: 12.5px; opacity: 0.9;">Synergy5M Procurement Consortium • ${optionLabel} (${alloc.AllocationRef})</p>
          </div>
          <div style="padding: 22px 26px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p>Dear <strong>${alloc.BuyerCompanyName || alloc.BuyerContactPerson || 'Valued Buyer'}</strong>,</p>
            ${response === 'accept'
          ? `<p>Thank you! Your selection and approval of <strong>${optionLabel}</strong> for <strong>${alloc.ProductName}</strong> (${finalQty} ${alloc.Uom} at <strong>${currencySym}${unitPrice.toLocaleString('en-IN')}/${alloc.Uom}</strong>, Total: <strong>${currencySym}${finalEstimated.toLocaleString('en-IN')}</strong>) has been confirmed. Our operations team is coordinating next steps and PO execution with the supplier.</p>`
          : response === 'negotiate'
            ? `<p>We have received your negotiation request for <strong>${optionLabel}</strong> on <strong>${alloc.ProductName}</strong>${Number.isFinite(parsedNegPrice) ? ` (Target Rate: <strong>${currencySym}${Number(parsedNegPrice).toLocaleString('en-IN')}/${alloc.Uom}</strong>)` : ''}. It has been forwarded confidentially to the supplier so they can submit a revised quotation for your verification.</p>`
            : `<p>Your decision to decline <strong>${optionLabel}</strong> for <strong>${alloc.ProductName}</strong> has been recorded. If you received other supplier options for this requirement, you can still review or approve them anytime in your portal.</p>`
        }
            <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 10px 14px; margin: 14px 0; font-size: 12.5px; color: #0f766e;">
              🔒 Supplier identities and contact information remain strictly confidential with Synergy5M LLP.
            </div>
            <div style="text-align: center; margin: 22px 0;">
              <a href="${portalUrl}" target="_blank" style="background: #0e7c86; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
                View Offer &amp; Comparison Portal
              </a>
            </div>
          </div>
        </div>
      `;

      emailTasks.push({
        to: alloc.BuyerEmail,
        mailOptions: {
          from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
          to: alloc.BuyerEmail,
          subject: buyerSubject,
          html: buyerMailHtml
        }
      });
    }

    // 3. Confidential response email to SELLER (Zero Buyer PII)
    if (sellerQuote && sellerQuote.VendorEmail) {
      const targetRateForUrl = Number.isFinite(parsedNegPrice) && parsedNegPrice > 0 ? parsedNegPrice : (sellerQuote.OfferedUnitPrice || '');
      const demandVal = sellerQuote.TotalRequiredDemand || sellerQuote.OfferedQuantity || finalQty || 0;
      const reviseUrl = buildSignedSupplyOfferUrl(appBaseUrl, {
        mode: 'revise',
        rfq: sellerQuote.RfqReference || '',
        offerRef: sellerQuote.OfferReference || '',
        allocRef: alloc.AllocationRef || '',
        prodId: sellerQuote.OpportunityId || '',
        vendor: sellerQuote.VendorName || '',
        email: sellerQuote.VendorEmail || '',
        product: sellerQuote.ProductName || '',
        category: sellerQuote.Category || '',
        grade: sellerQuote.Grade || '',
        demand: demandVal,
        uom: sellerQuote.Uom || alloc.Uom || 'MT',
        dest: sellerQuote.Destination || '',
        counterRate: targetRateForUrl,
        prevRate: sellerQuote.OfferedUnitPrice || ''
      }, '/vendor/supply-offer');
      const viewPdfUrl = buildSignedOfferViewUrl(appBaseUrl, sellerQuote.OfferReference);

      // Also keep seller's quote record updated on negotiation
      if (response === 'negotiate') {
        const negNote = `[BUYER NEGOTIATION REQUESTED ${new Date().toISOString().split('T')[0]}]: ${maskedBuyerLabel} (${maskedBuyerDest}) | Qty: ${finalQty} ${alloc.Uom} | Target: ${Number.isFinite(parsedNegPrice) ? `₹${parsedNegPrice}` : 'Terms Revision'}${safeBuyerNoteForSeller ? ` | Note: ${safeBuyerNoteForSeller}` : ''}`;
        await pool.request()
          .input('OfferRef', sql.NVarChar(100), sellerQuote.OfferReference)
          .input('NegNote', sql.NVarChar(sql.MAX), negNote)
          .query(`
            UPDATE [dbo].[SupplyOfffertbl]
            SET Status = CASE WHEN Status IN ('Awarded', 'Split Awarded') THEN Status ELSE 'Under Negotiation' END,
                CommercialRemarks = ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + @NegNote,
                UpdatedAt = GETDATE()
            WHERE OfferReference = @OfferRef;
          `);
      }

      const sellerSubject = response === 'accept'
        ? `🎉 Quotation Selected by Consortium Buyer: ${sellerQuote.ProductName} (${sellerQuote.OfferReference})`
        : response === 'negotiate'
          ? `💬 Negotiation Requested by Consortium Buyer: ${sellerQuote.ProductName} (${sellerQuote.OfferReference})`
          : `Quotation Status Update (Not Selected): ${sellerQuote.ProductName} (${sellerQuote.OfferReference})`;

      const sellerMailHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: ${response === 'accept' ? '#059669' : response === 'negotiate' ? '#ea580c' : '#475569'}; color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 19px;">
              ${response === 'accept' ? '🎉 Quotation Approved & Selected' : response === 'negotiate' ? '💬 Consortium Buyer Requested Negotiation' : 'Quotation Not Selected for This Allocation'}
            </h2>
            <p style="margin: 4px 0 0; font-size: 12.5px; opacity: 0.9;">Synergy5M B2B Consortium • Quotation Ref: ${sellerQuote.OfferReference}</p>
          </div>
          <div style="padding: 22px 26px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p>Dear <strong>${sellerQuote.VendorName || 'Partner'}</strong>,</p>
            ${response === 'accept'
          ? `<p>Great news! <strong>${maskedBuyerLabel}</strong> (Delivery Destination: <strong>${maskedBuyerDest}</strong>) has <strong>APPROVED / SELECTED</strong> your quotation (<strong>#${sellerQuote.VendorQuotationNo || sellerQuote.OfferReference}</strong>) for <strong>${sellerQuote.ProductName}</strong>.</p>`
          : response === 'negotiate'
            ? `<p><strong>${maskedBuyerLabel}</strong> (Delivery Destination: <strong>${maskedBuyerDest}</strong>) has reviewed your quotation (<strong>#${sellerQuote.VendorQuotationNo || sellerQuote.OfferReference}</strong>) for <strong>${sellerQuote.ProductName}</strong> and requested a <strong>negotiation / price revision</strong>.</p>`
            : `<p>Please note that <strong>${maskedBuyerLabel}</strong> (Delivery Destination: <strong>${maskedBuyerDest}</strong>) has <strong>declined / did not select</strong> your quotation (<strong>#${sellerQuote.VendorQuotationNo || sellerQuote.OfferReference}</strong>) for <strong>${sellerQuote.ProductName}</strong> in this selection round.</p>`
        }
            <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 10px 14px; margin: 14px 0; font-size: 12.5px; color: #0f766e;">
              🔒 <strong>Confidentiality Policy:</strong> Buyer company name, contact person, email, and phone remain strictly confidential with Synergy5M LLP. All negotiations and PO steps are coordinated exclusively through Synergy5M.
            </div>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 15px; margin: 16px 0;">
              <ul style="margin: 0; padding-left: 18px; font-size: 13.5px;">
                <li><strong>Consortium Buyer Reference:</strong> ${maskedBuyerLabel} (${maskedBuyerDest})</li>
                <li><strong>Quantity:</strong> ${finalQty} ${sellerQuote.Uom || alloc.Uom || 'MT'}</li>
                <li><strong>Your Quoted Rate:</strong> ₹${Number(sellerQuote.OfferedUnitPrice || 0).toLocaleString('en-IN')}/${sellerQuote.Uom || alloc.Uom || 'MT'}</li>
                ${response === 'negotiate' ? `<li><strong>Buyer Target Rate:</strong> <b style="color: #ea580c;">${Number.isFinite(parsedNegPrice) ? `₹${Number(parsedNegPrice).toLocaleString('en-IN')}/${sellerQuote.Uom || alloc.Uom || 'MT'}` : 'Terms Revision Requested'}</b></li>` : ''}
                ${safeBuyerNoteForSeller ? `<li><strong>Commercial Notes:</strong> ${safeBuyerNoteForSeller}</li>` : ''}
              </ul>
            </div>
            <div style="text-align: center; margin: 24px 0;">
              ${response === 'negotiate' ? `
                <a href="${reviseUrl}" target="_blank" style="background: #ea580c; color: #ffffff; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block; margin: 4px 6px;">
                  🔄 Submit Revised Quotation for Buyer Verification
                </a>
              ` : ''}
              <a href="${viewPdfUrl}" target="_blank" style="background: #0e7c86; color: #ffffff; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block; margin: 4px 6px;">
                📄 View Your Quotation PDF
              </a>
            </div>
          </div>
        </div>
      `;

      emailTasks.push({
        to: sellerQuote.VendorEmail,
        mailOptions: {
          from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
          to: sellerQuote.VendorEmail,
          subject: sellerSubject,
          html: sellerMailHtml
        }
      });
    }

    dispatchEmailTasksInBackground(emailTasks);

    return res.json({
      success: true,
      status: newStatus,
      message: newStatus === 'Accepted'
        ? 'Thank you! Your approval is confirmed and confidential notifications have been sent to both you and the supplier.'
        : newStatus === 'Negotiation Requested'
          ? 'Your negotiation request has been submitted and confidentially routed to the supplier. You will be notified once a revised quotation is ready for verification.'
          : 'Your decline decision has been recorded and confidential notifications have been sent.'
    });
  } catch (err) {
    console.error('Error responding to buyer allocation:', err.message);
    return res.status(500).json({ success: false, message: 'Server error recording response.' });
  }
});

// Admin decision on a buyer's negotiation request (Accept for Negotiation / Revised Offer / Decline Negotiation)
// Emails BOTH Buyer (without disclosing Seller details) AND Seller (without disclosing Buyer details)
app.post('/api/buyer-allocations/negotiation-decision', verifyAdminToken, async (req, res) => {
  try {
    const pool = await poolPromise;
    if (!pool) return res.status(500).json({ success: false, message: 'Database connection unavailable.' });

    await ensureBuyerAllocationsTable(pool);

    const { allocationRef, decision, revisedUnitPrice, adminRemarks, sendEmail, sendSellerEmail } = req.body;
    if (!allocationRef || !decision) {
      return res.status(400).json({ success: false, message: 'allocationRef and decision are required.' });
    }

    const curReq = pool.request();
    curReq.input('Ref', sql.NVarChar(100), allocationRef);
    const curRes = await curReq.query(`SELECT * FROM [dbo].[BuyerAllocations] WHERE AllocationRef = @Ref OR CAST(Id AS NVARCHAR(50)) = @Ref`);
    const alloc = curRes.recordset[0];
    if (!alloc) {
      return res.status(404).json({ success: false, message: 'Allocation record not found.' });
    }

    const isAcceptNeg = decision === 'accept-negotiation';
    const nextUnitPrice = isAcceptNeg
      ? (revisedUnitPrice !== undefined && revisedUnitPrice !== null && String(revisedUnitPrice).trim() !== ''
        ? parseFloat(revisedUnitPrice)
        : (alloc.BuyerNegotiatedPrice !== null ? parseFloat(alloc.BuyerNegotiatedPrice) : parseFloat(alloc.OfferedUnitPrice)))
      : parseFloat(alloc.OfferedUnitPrice);

    const qty = parseFloat(alloc.AllocatedQuantity) || 0;
    const gstRateNum = parseFloat(String(alloc.GstRate || '18%').replace(/[^0-9.]/g, '')) || 18;
    const totalBasic = Math.round(qty * nextUnitPrice);
    const totalFreight = alloc.FreightIncluded ? 0 : Math.round((parseFloat(alloc.FreightCharges) || 0) * qty);
    const totalGst = Math.round((totalBasic * gstRateNum) / 100);
    const totalEstimated = totalBasic + totalFreight + totalGst;

    const newStatus = isAcceptNeg ? 'Negotiation Accepted' : 'Offer Sent';
    const newNegStatus = isAcceptNeg ? 'Accepted for Negotiation' : 'Negotiation Declined';

    const upReq = pool.request();
    upReq.input('Ref', sql.NVarChar(100), alloc.AllocationRef);
    upReq.input('Status', sql.NVarChar(50), newStatus);
    upReq.input('NegStatus', sql.NVarChar(50), newNegStatus);
    upReq.input('UnitPrice', sql.Decimal(18, 2), nextUnitPrice);
    upReq.input('TotalBasic', sql.Decimal(18, 2), totalBasic);
    upReq.input('GstAmount', sql.Decimal(18, 2), totalGst);
    upReq.input('TotalEstimated', sql.Decimal(18, 2), totalEstimated);
    upReq.input('AdminResp', sql.NVarChar(sql.MAX), adminRemarks || '');

    await upReq.query(`
      UPDATE [dbo].[BuyerAllocations]
      SET Status = @Status,
          NegotiationStatus = @NegStatus,
          OfferedUnitPrice = @UnitPrice,
          TotalBasicAmount = @TotalBasic,
          GstAmount = @GstAmount,
          TotalEstimatedValue = @TotalEstimated,
          AdminNegotiationResponse = @AdminResp,
          OfferValidUntil = DATEADD(hour, 48, GETDATE()),
          UpdatedAt = GETDATE()
      WHERE AllocationRef = @Ref;
    `);

    const appBaseUrl = process.env.APP_BASE_URL || (process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'https://synergy5m.com');
    const salesEmail = process.env.SALES_EMAIL || process.env.SMTP_USER || "sales@synergy5m.com";
    const emailTasksToDispatch = [];
    let buyerNotified = false;
    let sellerNotified = false;

    // 1. Dispatch confidential update email to Buyer (Seller identity strictly hidden)
    if (sendEmail && alloc.BuyerEmail) {
      const updatedAlloc = {
        ...alloc,
        OfferedUnitPrice: nextUnitPrice,
        TotalBasicAmount: totalBasic,
        GstAmount: totalGst,
        TotalEstimatedValue: totalEstimated,
        Status: newStatus,
        NegotiationStatus: newNegStatus,
        AdminNegotiationResponse: adminRemarks || ''
      };

      const earlierReq = pool.request();
      earlierReq.input('EnquiryId', sql.Int, alloc.EnquiryId);
      earlierReq.input('RfqReference', sql.NVarChar(100), alloc.RfqReference);
      earlierReq.input('CurrentRef', sql.NVarChar(100), alloc.AllocationRef);
      earlierReq.input('CurrentId', sql.Int, alloc.Id);
      const earlierRes = await earlierReq.query(`
        SELECT * FROM [dbo].[BuyerAllocations]
        WHERE EnquiryId = @EnquiryId AND RfqReference = @RfqReference AND AllocationRef <> @CurrentRef AND (OfferEmailSentAt IS NOT NULL OR Id < @CurrentId)
        ORDER BY ISNULL(OfferSequence, 1) ASC, Id ASC
      `);
      const earlierOffers = earlierRes.recordset || [];
      const firstOffer = earlierOffers.length > 0 ? earlierOffers[0] : null;
      const offerNumber = alloc.OfferSequence || earlierOffers.length + 1;

      const buyerMailOptions = {
        from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
        to: alloc.BuyerEmail,
        subject: isAcceptNeg
          ? `🤝 Accepted for Negotiation: Updated Offer Ready for ${alloc.ProductName} (${alloc.AllocationRef})`
          : `Consortium Update on Your Negotiation Request: ${alloc.ProductName} (${alloc.AllocationRef})`,
        html: buildBuyerOfferEmailHtml({
          alloc: updatedAlloc,
          firstOffer,
          offerNumber,
          appBaseUrl,
          isRevisedNegotiation: isAcceptNeg
        })
      };
      if (salesEmail && salesEmail.toLowerCase() !== alloc.BuyerEmail.toLowerCase()) {
        buyerMailOptions.cc = salesEmail;
      }
      emailTasksToDispatch.push({ to: alloc.BuyerEmail, mailOptions: buyerMailOptions });
      buyerNotified = true;
    }

    // 2. When Accepted for Negotiation, ALSO dispatch confidential negotiation email to Seller (Buyer identity strictly hidden)
    const shouldEmailSeller = isAcceptNeg && (sendSellerEmail !== false);
    if (shouldEmailSeller && alloc.OfferReference) {
      const qCheck = await pool.request()
        .input('OfferRef', sql.NVarChar(100), alloc.OfferReference)
        .query(`SELECT TOP 1 * FROM [dbo].[SupplyOfffertbl] WHERE OfferReference = @OfferRef`);
      const quote = qCheck.recordset[0];

      if (quote) {
        // Record anonymized negotiation note on seller quotation
        const sellerNoteText = `[BUYER NEGOTIATION ACCEPTED ${new Date().toISOString().split('T')[0]}]: Consortium Buyer Ref #BUYER-${alloc.EnquiryId} (${alloc.DeliveryLocation || alloc.Region || 'Domestic'}) | Qty: ${alloc.AllocatedQuantity} ${quote.Uom || alloc.Uom} | Target Rate: ₹${nextUnitPrice}/${quote.Uom || alloc.Uom} | Note: ${adminRemarks || 'Please review and confirm revised rate.'}`;
        await pool.request()
          .input('OfferRef', sql.NVarChar(100), quote.OfferReference)
          .input('Note', sql.NVarChar(sql.MAX), sellerNoteText)
          .query(`
            UPDATE [dbo].[SupplyOfffertbl]
            SET Status = CASE WHEN Status IN ('Awarded', 'Split Awarded') THEN Status ELSE 'Under Negotiation' END,
                CommercialRemarks = ISNULL(CommercialRemarks + CHAR(13) + CHAR(10), '') + @Note,
                UpdatedAt = GETDATE()
            WHERE OfferReference = @OfferRef;
          `);

        if (quote.VendorEmail) {
          const demandVal = quote.TotalRequiredDemand || quote.OfferedQuantity || alloc.AllocatedQuantity || 0;
          const reSubmitUrl = `${appBaseUrl}/vendor/supply-offer?mode=revise&rfq=${encodeURIComponent(quote.RfqReference)}&offerRef=${encodeURIComponent(quote.OfferReference)}&allocRef=${encodeURIComponent(alloc.AllocationRef)}&prodId=${encodeURIComponent(quote.OpportunityId || '')}&vendor=${encodeURIComponent(quote.VendorName)}&email=${encodeURIComponent(quote.VendorEmail || '')}&product=${encodeURIComponent(quote.ProductName)}&category=${encodeURIComponent(quote.Category || '')}&grade=${encodeURIComponent(quote.Grade || '')}&demand=${encodeURIComponent(demandVal)}&uom=${encodeURIComponent(quote.Uom || 'MT')}&dest=${encodeURIComponent(quote.Destination || '')}&counterRate=${encodeURIComponent(nextUnitPrice)}&prevRate=${encodeURIComponent(quote.OfferedUnitPrice || '')}`;
          const viewDocUrl = `${appBaseUrl}/supply-offer/view?offerRef=${encodeURIComponent(quote.OfferReference)}`;

          // STRICT ZERO-BUYER-DISCLOSURE: Buyer name, email, phone, and contact person are completely masked
          const sellerHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
              <div style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); padding: 24px; color: #ffffff; text-align: center;">
                <h2 style="margin: 0; font-size: 21px;">💬 Consortium Buyer Negotiation Request</h2>
                <p style="margin: 6px 0 0; font-size: 13.5px; opacity: 0.9;">Synergy5M B2B Procurement Consortium • Ref: ${quote.OfferReference}</p>
              </div>
              <div style="padding: 24px; color: #1e293b; line-height: 1.6; font-size: 14px;">
                <p>Dear <strong>${quote.VendorName || 'Partner'}</strong>,</p>
                <p>Your quotation (<strong>#${quote.VendorQuotationNo || quote.OfferReference}</strong>) for <strong>${quote.ProductName}</strong> has been shortlisted by a <strong>Verified Synergy5M Consortium Buyer</strong> (Destination: <strong>${alloc.DeliveryLocation || alloc.Region || 'Domestic'}</strong>), who has submitted a negotiation proposal for immediate confirmation.</p>

                <div style="background-color: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 10px 14px; margin: 14px 0; font-size: 12.5px; color: #0f766e;">
                  🔒 <strong>Confidentiality Policy:</strong> Buyer company identity and contact information remain strictly confidential with Synergy5M LLP. All price revisions and order coordination are managed solely through Synergy5M.
                </div>

                <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; margin: 18px 0;">
                  <ul style="margin: 0; padding-left: 20px; color: #c2410c; font-size: 14px;">
                    <li><strong>Product:</strong> ${quote.ProductName} (${quote.Grade || 'Standard'})</li>
                    <li><strong>Consortium Buyer Reference:</strong> Verified Buyer #BUYER-${alloc.EnquiryId}</li>
                    <li><strong>Required Volume:</strong> ${alloc.AllocatedQuantity} ${quote.Uom || alloc.Uom || 'MT'}</li>
                    <li><strong>Your Quoted Rate:</strong> ₹${Number(quote.OfferedUnitPrice || 0).toLocaleString('en-IN')}/${quote.Uom || alloc.Uom || 'MT'}</li>
                    <li><strong>Proposed Target Rate:</strong> <b style="font-size: 16px; color: #ea580c;">₹${Number(nextUnitPrice).toLocaleString('en-IN')}/${quote.Uom || alloc.Uom || 'MT'}</b></li>
                    <li><strong>Consortium Negotiation Notes:</strong> ${adminRemarks || 'Immediate PO placement upon price/terms confirmation.'}</li>
                  </ul>
                </div>

                <p>Please review and submit your revised quotation or confirm acceptance through the Synergy5M portal below:</p>

                <div style="text-align: center; margin: 26px 0;">
                  <a href="${reSubmitUrl}" style="background-color: #ea580c; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin: 6px 8px;">
                    🔄 Confirm / Send Revised Quotation
                  </a>
                  <a href="${viewDocUrl}" target="_blank" style="background-color: #0e7c86; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin: 6px 8px;">
                    📄 View Original Offer PDF
                  </a>
                </div>
              </div>
            </div>
          `;

          const sellerMailOptions = {
            from: `"Synergy5M Procurement Consortium" <${process.env.SMTP_USER || "sales@synergy5m.com"}>`,
            to: quote.VendorEmail,
            subject: `Consortium Negotiation Request: ${quote.ProductName} (${quote.OfferReference}) — Target ₹${nextUnitPrice}/${quote.Uom || alloc.Uom || 'MT'}`,
            html: sellerHtml
          };
          if (salesEmail && salesEmail.toLowerCase() !== quote.VendorEmail.toLowerCase()) {
            sellerMailOptions.cc = salesEmail;
          }
          emailTasksToDispatch.push({ to: quote.VendorEmail, mailOptions: sellerMailOptions });
          sellerNotified = true;
        }
      }
    }

    if (emailTasksToDispatch.length > 0) {
      dispatchEmailTasksInBackground(emailTasksToDispatch);
    }

    let message = isAcceptNeg
      ? `Offer ${alloc.AllocationRef} updated to ₹${nextUnitPrice}/${alloc.Uom} and marked Accepted for Negotiation.`
      : `Negotiation declined on ${alloc.AllocationRef}; original rate maintained.`;
    if (buyerNotified && sellerNotified) {
      message += ' Confidential negotiation emails dispatched to BOTH Buyer and Seller (identities strictly hidden from each other).';
    } else if (buyerNotified) {
      message += ' Confidential update email dispatched to Buyer.';
    } else if (sellerNotified) {
      message += ' Confidential negotiation email dispatched to Seller.';
    }

    return res.json({
      success: true,
      status: newStatus,
      negotiationStatus: newNegStatus,
      buyerNotified,
      sellerNotified,
      message
    });
  } catch (err) {
    console.error('Error processing negotiation decision:', err.message);
    return res.status(500).json({ success: false, message: 'Server error updating negotiation decision.' });
  }
});

// -------------------------------------------------------------
// Static Frontend Catch-All Handler (MUST BE AT THE VERY BOTTOM)
// -------------------------------------------------------------

const buildPath = path.join(__dirname, "build");
const indexHtmlPath = path.join(buildPath, "index.html");

if (fs.existsSync(indexHtmlPath)) {
  app.use(
    express.static(buildPath, {
      maxAge: "1d",
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    })
  );

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: `API endpoint ${req.path} not found` });
    }
    res.sendFile(indexHtmlPath);
  });
} else {
  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: `API endpoint ${req.path} not found` });
    }
    res.status(503).send(`
      <div style="font-family: Arial, sans-serif; padding: 40px; text-align: center;">
        <h2>Synergy5M Server Running</h2>
        <p>Frontend bundle not detected in <code>${buildPath}</code>.</p>
      </div>
    `);
  });
}

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`🚀 Production server successfully listening on ${PORT}`);
});