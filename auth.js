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

module.exports = {
  JWT_SECRET,
  generateAdminToken,
  verifyAdminToken,
  isValidAdminRequest,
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
