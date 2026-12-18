// auth.js - JWT Authentication & Authorization Middleware
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
require("dotenv").config();

// Derive a consistent server signing key without requiring an explicit JWT_SECRET env var
function resolveSigningKey() {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  const serverEntropy = [
    process.env.DB_CONNECTION_STRING,
    process.env.SQLAZURECONNSTR_defaultConnection,
    process.env.SMTP_PASS,
    process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD,
    process.env.WEBSITE_SITE_NAME,
  ]
    .filter(Boolean)
    .join("|");

  if (serverEntropy) {
    return crypto
      .createHmac("sha256", "synergy5m-server-key-v1")
      .update(serverEntropy)
      .digest("hex");
  }

  return crypto.randomBytes(32).toString("hex");
}

const JWT_SECRET = resolveSigningKey();

const LINK_SIGNING_SECRET =
  process.env.LINK_SIGNING_SECRET ||
  crypto.createHmac("sha256", JWT_SECRET).update("synergy5m-link-signing-key").digest("hex");

function constantTimeHexEqual(a, b) {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch (e) {
    return false;
  }
}

function isAdminRoleClaim(decoded) {
  if (!decoded || decoded.role !== "admin") return false;
  if (
    decoded.adminRole !== undefined &&
    String(decoded.adminRole).trim().toLowerCase() !== "admin"
  ) {
    return false;
  }
  return true;
}

/**
 * Check whether an incoming HTTP request carries a valid Admin JWT without sending a 401/403 response.
 */
function isValidAdminRequest(req) {
  const authHeader = req?.headers?.["authorization"] || req?.headers?.["Authorization"];
  let token = null;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
  }
  if (!token) return { valid: false, admin: null };
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!isAdminRoleClaim(decoded)) {
      return { valid: false, admin: null };
    }
    return { valid: true, admin: decoded };
  } catch (e) {
    return { valid: false, admin: null };
  }
}

const RFQ_SIGNED_FIELDS = [
  "mode",
  "rfq",
  "offerRef",
  "allocRef",
  "prodId",
  "vendor",
  "email",
  "product",
  "category",
  "grade",
  "demand",
  "uom",
  "dest",
  "counterRate",
  "prevRate",
];

function canonicalRfqString(params = {}) {
  return RFQ_SIGNED_FIELDS.map((key) => `${key}=${String(params[key] ?? "").trim()}`).join("&");
}

/**
 * Compute HMAC-SHA256 signature for vendor supply-offer and revision links.
 */
function signRfqLinkParams(params = {}) {
  return crypto
    .createHmac("sha256", LINK_SIGNING_SECRET)
    .update(canonicalRfqString(params))
    .digest("hex")
    .slice(0, 32);
}

/**
 * Verify query parameters on /supply-offer or /vendor/supply-offer against `sig`.
 */
function verifyRfqLinkParams(query = {}) {
  const sig = String(query.sig || "").trim();
  if (!sig) return false;
  const expected = signRfqLinkParams(query);
  return constantTimeHexEqual(sig, expected);
}

/**
 * Build a tamper-evident signed URL for submitting or revising a supply offer.
 */
function buildSignedSupplyOfferUrl(appBaseUrl, params = {}, pathPrefix = "/supply-offer") {
  const cleanBase = String(appBaseUrl || "").replace(/\/$/, "");
  const search = new URLSearchParams();
  for (const key of RFQ_SIGNED_FIELDS) {
    if (params[key] !== undefined && params[key] !== null && String(params[key]) !== "") {
      search.set(key, String(params[key]));
    }
  }
  search.set("sig", signRfqLinkParams(params));
  return `${cleanBase}${pathPrefix}?${search.toString()}`;
}

/**
 * Compute HMAC-SHA256 signature for viewing an official Supply Offer PDF/document.
 */
function signOfferViewRef(offerRef) {
  return crypto
    .createHmac("sha256", LINK_SIGNING_SECRET)
    .update(`offer-view:${String(offerRef || "").trim()}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Verify `sig` query param for viewing an official Supply Offer PDF/document.
 */
function verifyOfferViewRef(offerRef, sig) {
  if (!offerRef || !sig) return false;
  const expected = signOfferViewRef(offerRef);
  return constantTimeHexEqual(String(sig).trim(), expected);
}

/**
 * Build a tamper-evident signed URL for /supply-offer/view.
 */
function buildSignedOfferViewUrl(appBaseUrl, offerRef) {
  const cleanBase = String(appBaseUrl || "").replace(/\/$/, "");
  const ref = String(offerRef || "").trim();
  const sig = signOfferViewRef(ref);
  return `${cleanBase}/supply-offer/view?offerRef=${encodeURIComponent(ref)}&sig=${encodeURIComponent(sig)}`;
}

/**
 * Compute HMAC-SHA256 signature for viewing or responding to a Buyer Allocation offer.
 */
function signBuyerOfferRef(allocationRef) {
  return crypto
    .createHmac("sha256", LINK_SIGNING_SECRET)
    .update(`buyer-offer:${String(allocationRef || "").trim()}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Verify `sig` query/body param for accessing or responding to a Buyer Allocation offer.
 */
function verifyBuyerOfferRef(allocationRef, sig) {
  if (!allocationRef || !sig) return false;
  const expected = signBuyerOfferRef(allocationRef);
  return constantTimeHexEqual(String(sig).trim(), expected);
}

/**
 * Build a tamper-evident signed URL for /buyer/offer/:allocationRef.
 */
function buildSignedBuyerOfferUrl(appBaseUrl, allocationRef) {
  const cleanBase = String(appBaseUrl || "").replace(/\/$/, "");
  const ref = String(allocationRef || "").trim();
  const sig = signBuyerOfferRef(ref);
  return `${cleanBase}/buyer/offer/${encodeURIComponent(ref)}?sig=${encodeURIComponent(sig)}`;
}

/**
 * Generate a signed JWT for Admin
 */
function generateAdminToken(userOrDetails) {
  if (userOrDetails && typeof userOrDetails === "object") {
    const normalizedAdminRole =
      String(userOrDetails.adminRole || "admin").trim().toLowerCase() || "admin";
    const payload = {
      username: String(userOrDetails.username || "").trim(),
      role: normalizedAdminRole === "admin" ? "admin" : normalizedAdminRole,
      adminRole: normalizedAdminRole,
    };
    if (userOrDetails.email) payload.email = String(userOrDetails.email).trim().toLowerCase();
    if (userOrDetails.adminId) payload.adminId = userOrDetails.adminId;
    if (userOrDetails.fullName) payload.fullName = String(userOrDetails.fullName).trim();
    return jwt.sign(payload, JWT_SECRET, { expiresIn: "8h" });
  }
  return jwt.sign(
    {
      username: userOrDetails,
      role: "admin",
    },
    JWT_SECRET,
    { expiresIn: "8h" }
  );
}

/**
 * Middleware to verify Admin JWT
 */
function verifyAdminToken(req, res, next) {
  const authHeader = req.headers["authorization"] || req.headers["Authorization"];
  let token = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Access denied. Authentication token is missing.",
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!isAdminRoleClaim(decoded)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden. Admin role required.",
      });
    }
    req.admin = decoded;
    next();
  } catch (err) {
    return res.status(403).json({
      success: false,
      message: "Invalid or expired authentication session. Please log in again.",
    });
  }
}

const ADMIN_OTP_TTL_SECONDS = 5 * 60;
const ADMIN_OTP_MAX_ATTEMPTS = 5;
const ADMIN_OTP_RESEND_COOLDOWN_SECONDS = 30;

const usedOtpChallenges = new Map();
const otpAttemptState = new Map();

function pruneExpiredOtpState(nowMs = Date.now()) {
  if (usedOtpChallenges.size > 500) {
    for (const [jti, expMs] of usedOtpChallenges.entries()) {
      if (expMs <= nowMs) usedOtpChallenges.delete(jti);
    }
  }
  if (otpAttemptState.size > 500) {
    for (const [jti, entry] of otpAttemptState.entries()) {
      if (!entry || entry.expMs <= nowMs) otpAttemptState.delete(jti);
    }
  }
}

function computeOtpHmac(purpose, jti, username, otp) {
  const domain = purpose === "admin_2fa" ? "admin-2fa" : String(purpose || "admin-2fa");
  return crypto
    .createHmac("sha256", LINK_SIGNING_SECRET)
    .update(`${domain}|${jti}|${username}|${otp}`)
    .digest("hex");
}

function maskEmailAddress(email) {
  const clean = String(email || "").trim();
  const atIdx = clean.indexOf("@");
  if (atIdx <= 0) return "configured admin email";
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  if (local.length === 1) return `*${domain}`;
  if (local.length === 2) return `${local[0]}*${domain}`;
  return `${local[0]}${"*".repeat(Math.min(local.length - 2, 4))}${local[local.length - 1]}${domain}`;
}

function createPurposeOtpChallenge(purpose, userOrDetails) {
  pruneExpiredOtpState();
  const isObj = userOrDetails && typeof userOrDetails === "object";
  const cleanUser = String(isObj ? userOrDetails.username || "" : userOrDetails || "").trim();
  const cleanEmail = isObj && userOrDetails.email ? String(userOrDetails.email).trim().toLowerCase() : "";
  const adminId = isObj && userOrDetails.adminId ? userOrDetails.adminId : undefined;
  const adminRole = isObj && userOrDetails.adminRole ? String(userOrDetails.adminRole).trim() : "";
  const fullName = isObj && userOrDetails.fullName ? String(userOrDetails.fullName).trim() : "";

  const otp = String(crypto.randomInt(100000, 1000000));
  const jti = crypto.randomBytes(16).toString("hex");
  const otpHmac = computeOtpHmac(purpose, jti, cleanUser, otp);
  const challengePayload = {
    purpose,
    username: cleanUser,
    jti,
    otpHmac,
  };
  if (cleanEmail) challengePayload.email = cleanEmail;
  if (adminId !== undefined && adminId !== null) challengePayload.adminId = adminId;
  if (adminRole) challengePayload.adminRole = adminRole;
  if (fullName) challengePayload.fullName = fullName;

  const challengeToken = jwt.sign(challengePayload, JWT_SECRET, {
    expiresIn: ADMIN_OTP_TTL_SECONDS,
  });
  return {
    otp,
    challengeToken,
    expiresInSeconds: ADMIN_OTP_TTL_SECONDS,
    resendCooldownSeconds: ADMIN_OTP_RESEND_COOLDOWN_SECONDS,
  };
}

function decodePurposeOtpChallengeToken(challengeToken, expectedPurpose = "admin_2fa") {
  const retryPhrase = expectedPurpose === "admin_pwd_reset" ? "start password reset again." : "sign in again.";
  if (!challengeToken || typeof challengeToken !== "string") {
    return { ok: false, status: 400, message: `Verification session is missing. Please ${retryPhrase}` };
  }
  try {
    const decoded = jwt.verify(challengeToken, JWT_SECRET);
    if (!decoded || decoded.purpose !== expectedPurpose || !decoded.jti || !decoded.username || !decoded.otpHmac) {
      return { ok: false, status: 401, message: `Invalid verification session. Please ${retryPhrase}` };
    }
    if (usedOtpChallenges.has(decoded.jti)) {
      return {
        ok: false,
        status: 401,
        message: `This verification code has already been used or replaced. Please ${retryPhrase}`,
      };
    }
    return { ok: true, decoded };
  } catch (err) {
    return { ok: false, status: 401, message: `Verification code has expired. Please ${retryPhrase}` };
  }
}

function verifyPurposeOtpChallenge(challengeToken, otpInput, expectedPurpose = "admin_2fa") {
  pruneExpiredOtpState();
  const retryPhrase = expectedPurpose === "admin_pwd_reset" ? "start password reset again." : "sign in again.";
  const tokenCheck = decodePurposeOtpChallengeToken(challengeToken, expectedPurpose);
  if (!tokenCheck.ok) {
    return { valid: false, status: tokenCheck.status, message: tokenCheck.message };
  }

  const { decoded } = tokenCheck;
  const expMs = (decoded.exp || 0) * 1000 || Date.now() + ADMIN_OTP_TTL_SECONDS * 1000;
  const existingState = otpAttemptState.get(decoded.jti);
  if (existingState && existingState.failures >= ADMIN_OTP_MAX_ATTEMPTS) {
    usedOtpChallenges.set(decoded.jti, expMs);
    otpAttemptState.delete(decoded.jti);
    return {
      valid: false,
      status: 429,
      locked: true,
      remainingAttempts: 0,
      message: `Too many incorrect verification attempts. Please ${retryPhrase}`,
    };
  }

  const cleanOtp = String(otpInput || "").trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return {
      valid: false,
      status: 400,
      message: "Please enter the 6-digit verification code.",
    };
  }

  const expectedHmac = computeOtpHmac(expectedPurpose, decoded.jti, decoded.username, cleanOtp);
  if (!constantTimeHexEqual(expectedHmac, decoded.otpHmac)) {
    const failures = (existingState ? existingState.failures : 0) + 1;
    const remainingAttempts = Math.max(0, ADMIN_OTP_MAX_ATTEMPTS - failures);
    if (remainingAttempts <= 0) {
      usedOtpChallenges.set(decoded.jti, expMs);
      otpAttemptState.delete(decoded.jti);
      return {
        valid: false,
        status: 429,
        locked: true,
        remainingAttempts: 0,
        message: `Too many incorrect verification attempts. Please ${retryPhrase}`,
      };
    }
    otpAttemptState.set(decoded.jti, { failures, expMs });
    return {
      valid: false,
      status: 401,
      locked: false,
      remainingAttempts,
      message: `Incorrect verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? "" : "s"} remaining.`,
    };
  }

  usedOtpChallenges.set(decoded.jti, expMs);
  otpAttemptState.delete(decoded.jti);
  const result = { valid: true, username: decoded.username };
  if (decoded.email) result.email = decoded.email;
  if (decoded.adminId !== undefined && decoded.adminId !== null) result.adminId = decoded.adminId;
  if (decoded.adminRole) result.adminRole = decoded.adminRole;
  if (decoded.fullName) result.fullName = decoded.fullName;
  return result;
}

function reissuePurposeOtpChallenge(challengeToken, expectedPurpose = "admin_2fa") {
  pruneExpiredOtpState();
  const tokenCheck = decodePurposeOtpChallengeToken(challengeToken, expectedPurpose);
  if (!tokenCheck.ok) {
    return { ok: false, status: tokenCheck.status, message: tokenCheck.message };
  }

  const { decoded } = tokenCheck;
  const nowSec = Math.floor(Date.now() / 1000);
  const elapsedSec = Math.max(0, nowSec - (decoded.iat || 0));
  if (elapsedSec < ADMIN_OTP_RESEND_COOLDOWN_SECONDS) {
    const retryAfterSeconds = ADMIN_OTP_RESEND_COOLDOWN_SECONDS - elapsedSec;
    return {
      ok: false,
      status: 429,
      retryAfterSeconds,
      message: `Please wait ${retryAfterSeconds}s before requesting another verification code.`,
    };
  }

  const expMs = (decoded.exp || 0) * 1000 || Date.now() + ADMIN_OTP_TTL_SECONDS * 1000;
  usedOtpChallenges.set(decoded.jti, expMs);
  otpAttemptState.delete(decoded.jti);

  const challengeInput =
    decoded.email || decoded.adminId !== undefined || decoded.adminRole || decoded.fullName
      ? {
          username: decoded.username,
          email: decoded.email,
          adminId: decoded.adminId,
          adminRole: decoded.adminRole,
          fullName: decoded.fullName,
        }
      : decoded.username;
  const next = createPurposeOtpChallenge(expectedPurpose, challengeInput);
  const reissueResult = { ok: true, username: decoded.username, ...next };
  if (decoded.email) reissueResult.email = decoded.email;
  if (decoded.adminId !== undefined && decoded.adminId !== null) reissueResult.adminId = decoded.adminId;
  if (decoded.adminRole) reissueResult.adminRole = decoded.adminRole;
  if (decoded.fullName) reissueResult.fullName = decoded.fullName;
  return reissueResult;
}

function createAdminOtpChallenge(userOrDetails) {
  return createPurposeOtpChallenge("admin_2fa", userOrDetails);
}

function verifyAdminOtpChallenge(challengeToken, otpInput) {
  return verifyPurposeOtpChallenge(challengeToken, otpInput, "admin_2fa");
}

function reissueAdminOtpChallenge(challengeToken) {
  return reissuePurposeOtpChallenge(challengeToken, "admin_2fa");
}

function createPasswordResetChallenge(userOrDetails) {
  return createPurposeOtpChallenge("admin_pwd_reset", userOrDetails);
}

function verifyPasswordResetChallenge(challengeToken, otpInput) {
  return verifyPurposeOtpChallenge(challengeToken, otpInput, "admin_pwd_reset");
}

function reissuePasswordResetChallenge(challengeToken) {
  return reissuePurposeOtpChallenge(challengeToken, "admin_pwd_reset");
}

module.exports = {
  JWT_SECRET,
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
  signRfqLinkParams,
  verifyRfqLinkParams,
  buildSignedSupplyOfferUrl,
  signOfferViewRef,
  verifyOfferViewRef,
  buildSignedOfferViewUrl,
  signBuyerOfferRef,
  verifyBuyerOfferRef,
  buildSignedBuyerOfferUrl,
};
