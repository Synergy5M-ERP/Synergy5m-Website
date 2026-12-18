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
    if (!decoded || decoded.role !== "admin") {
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
function generateAdminToken(user) {
  return jwt.sign(
    {
      username: user,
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
    if (!decoded || decoded.role !== "admin") {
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

function computeOtpHmac(jti, username, otp) {
  return crypto
    .createHmac("sha256", LINK_SIGNING_SECRET)
    .update(`admin-2fa|${jti}|${username}|${otp}`)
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

function createAdminOtpChallenge(username) {
  pruneExpiredOtpState();
  const cleanUser = String(username || "").trim();
  const otp = String(crypto.randomInt(100000, 1000000));
  const jti = crypto.randomBytes(16).toString("hex");
  const otpHmac = computeOtpHmac(jti, cleanUser, otp);
  const challengeToken = jwt.sign(
    { purpose: "admin_2fa", username: cleanUser, jti, otpHmac },
    JWT_SECRET,
    { expiresIn: ADMIN_OTP_TTL_SECONDS }
  );
  return {
    otp,
    challengeToken,
    expiresInSeconds: ADMIN_OTP_TTL_SECONDS,
    resendCooldownSeconds: ADMIN_OTP_RESEND_COOLDOWN_SECONDS,
  };
}

function decodeOtpChallengeToken(challengeToken) {
  if (!challengeToken || typeof challengeToken !== "string") {
    return { ok: false, status: 400, message: "Verification session is missing. Please sign in again." };
  }
  try {
    const decoded = jwt.verify(challengeToken, JWT_SECRET);
    if (!decoded || decoded.purpose !== "admin_2fa" || !decoded.jti || !decoded.username || !decoded.otpHmac) {
      return { ok: false, status: 401, message: "Invalid verification session. Please sign in again." };
    }
    if (usedOtpChallenges.has(decoded.jti)) {
      return {
        ok: false,
        status: 401,
        message: "This verification code has already been used or replaced. Please sign in again.",
      };
    }
    return { ok: true, decoded };
  } catch (err) {
    return { ok: false, status: 401, message: "Verification code has expired. Please sign in again." };
  }
}

function verifyAdminOtpChallenge(challengeToken, otpInput) {
  pruneExpiredOtpState();
  const tokenCheck = decodeOtpChallengeToken(challengeToken);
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
      message: "Too many incorrect verification attempts. Please sign in again.",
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

  const expectedHmac = computeOtpHmac(decoded.jti, decoded.username, cleanOtp);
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
        message: "Too many incorrect verification attempts. Please sign in again.",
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
  return { valid: true, username: decoded.username };
}

function reissueAdminOtpChallenge(challengeToken) {
  pruneExpiredOtpState();
  const tokenCheck = decodeOtpChallengeToken(challengeToken);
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

  const next = createAdminOtpChallenge(decoded.username);
  return { ok: true, username: decoded.username, ...next };
}

module.exports = {
  JWT_SECRET,
  generateAdminToken,
  verifyAdminToken,
  isValidAdminRequest,
  createAdminOtpChallenge,
  verifyAdminOtpChallenge,
  reissueAdminOtpChallenge,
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
