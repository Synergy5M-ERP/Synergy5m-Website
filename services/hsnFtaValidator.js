const path = require("path");
const fs = require("fs");
const {
  assessRulesOfOrigin,
  calculateDetailedLandedCost,
} = require("../src/utils/ftaCalculations");

/**
 * Complete WCO Harmonized System (HS) 2-digit Chapters, 4-digit Headings, and 6-digit Subheadings
 * validator + product keyword suggester + FTA ad-valorem duty calculator.
 * Never invents tariff duty rates when tariff data is absent.
 */

let WCO_HS_NOMENCLATURE = {};
let WCO_ENTRIES_6 = [];
let WCO_BY_CHAPTER = {};

try {
  const dataPath = path.join(__dirname, "data", "wco_hs_nomenclature.json");
  WCO_HS_NOMENCLATURE = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  for (const [code, desc] of Object.entries(WCO_HS_NOMENCLATURE)) {
    if (code.length === 6) {
      WCO_ENTRIES_6.push({ code, desc, descLower: desc.toLowerCase() });
    } else if (code.length === 2) {
      WCO_BY_CHAPTER[code] = desc;
    }
  }
} catch (err) {
  console.warn("Warning: Could not load wco_hs_nomenclature.json:", err.message);
}

const DUMMY_HS_CODES = new Set([
  "000000",
  "111111",
  "222222",
  "333333",
  "444444",
  "555555",
  "666666",
  "777777",
  "888888",
  "999999",
  "123456",
  "654321",
  "00000000",
  "12345678",
]);

function normalizeHsDigits(value) {
  return String(value || "").replace(/[\s.-]+/g, "").trim();
}

function tokenizeKeywords(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

const STOP_WORDS = new Set([
  "and",
  "for",
  "the",
  "with",
  "other",
  "others",
  "product",
  "products",
  "grade",
  "type",
  "material",
  "materials",
  "industrial",
  "india",
  "from",
  "nes",
  "not",
  "whether",
  "thereof",
]);

function suggestHsCodesForProduct(productName = "", productCategory = "", limit = 5) {
  if (WCO_ENTRIES_6.length === 0) return [];
  const nameTokens = tokenizeKeywords(productName);
  const catTokens = tokenizeKeywords(productCategory);
  if (nameTokens.length === 0 && catTokens.length === 0) return [];

  const scored = [];
  for (const entry of WCO_ENTRIES_6) {
    let score = 0;
    for (const t of nameTokens) {
      if (new RegExp(`\\b${t}\\b`).test(entry.descLower)) score += 10;
      else if (entry.descLower.includes(t)) score += 4;
    }
    for (const t of catTokens) {
      if (new RegExp(`\\b${t}\\b`).test(entry.descLower)) score += 3;
    }
    if (score > 0) {
      scored.push({ hsCode: entry.code, description: entry.desc, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.hsCode.localeCompare(b.hsCode));
  return scored.slice(0, limit).map(({ hsCode, description }) => ({ hsCode, description }));
}

const TRADE_SEARCH_SYNONYMS = {
  pvc: "vinyl chloride",
  pp: "propylene",
  pe: "ethylene",
  hdpe: "ethylene",
  ldpe: "ethylene",
  abs: "acrylonitrile",
  pet: "terephthalate",
};

/**
 * Searches 6-digit WCO HS nomenclature by prefix/name (even 2+ chars like "ma") or numeric code prefix.
 */
function searchWcoHsNomenclature(rawQuery = "", limit = 25) {
  if (WCO_ENTRIES_6.length === 0) return [];
  const qRaw = String(rawQuery || "").trim().toLowerCase();
  if (!qRaw) {
    return WCO_ENTRIES_6.slice(0, limit).map((e) => ({
      hsCode: e.code,
      description: e.desc,
      chapter: e.code.slice(0, 2),
      chapterTitle: WCO_BY_CHAPTER[e.code.slice(0, 2)] || "",
    }));
  }

  const digits = qRaw.replace(/[\s.-]+/g, "");
  if (/^\d+$/.test(digits)) {
    const matchTarget = digits.length > 6 ? digits.slice(0, 6) : digits;
    const codeMatches = WCO_ENTRIES_6.filter((e) => e.code.startsWith(matchTarget)).slice(0, limit);
    return codeMatches.map((e) => ({
      hsCode: digits.length === 8 && e.code === matchTarget ? digits : e.code,
      parentHs6: e.code,
      description:
        digits.length === 8 && e.code === matchTarget
          ? `${e.desc} [8-digit national line under WCO ${e.code}]`
          : e.desc,
      chapter: e.code.slice(0, 2),
      chapterTitle: WCO_BY_CHAPTER[e.code.slice(0, 2)] || "",
    }));
  }

  const expandedQuery = TRADE_SEARCH_SYNONYMS[qRaw] || qRaw;
  const words = expandedQuery.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length === 0) return [];

  const escapedFirst = words[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startWordRegex = new RegExp(`^${escapedFirst}`);
  const wordPrefixRegex = new RegExp(`\\b${escapedFirst}`);

  const scored = [];
  for (const entry of WCO_ENTRIES_6) {
    if (!words.every((w) => entry.descLower.includes(w))) continue;
    let score = 1;
    if (startWordRegex.test(entry.descLower)) score += 20;
    else if (wordPrefixRegex.test(entry.descLower)) score += 10;
    for (const w of words) {
      const wr = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
      if (wr.test(entry.descLower)) score += 6;
    }
    scored.push({
      hsCode: entry.code,
      description: entry.desc,
      chapter: entry.code.slice(0, 2),
      chapterTitle: WCO_BY_CHAPTER[entry.code.slice(0, 2)] || "",
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.hsCode.localeCompare(b.hsCode));
  return scored.slice(0, limit).map(({ score, ...rest }) => rest);
}

function validateHsCodeFormatAndChapter(rawHsCode, rawNationalCode = "", context = {}) {
  const hsDigits = normalizeHsDigits(rawHsCode);
  const natDigits = normalizeHsDigits(rawNationalCode);
  const productName = String(context?.productName || "").trim();
  const productCategory = String(context?.productCategory || "").trim();
  const issues = [];
  const warnings = [];

  if (!hsDigits) {
    return {
      isValid: false,
      status: "Invalid",
      normalizedHs6: "",
      normalizedHs8: natDigits,
      chapter: "",
      chapterTitle: "",
      headingDescription: "",
      hsDescription: "",
      issues: ["HS Code is missing."],
      warnings: [],
      suggestions: suggestHsCodesForProduct(productName, productCategory),
    };
  }

  if (!/^\d+$/.test(hsDigits)) {
    issues.push("HS Code must contain digits only.");
  }

  if (hsDigits.length !== 6 && hsDigits.length !== 8 && hsDigits.length !== 10) {
    issues.push(`HS/CN/TARIC Code must be 6, 8, or 10 digits (found ${hsDigits.length}).`);
  }

  const hs6 = hsDigits.length >= 6 ? hsDigits.slice(0, 6) : "";
  const hs4 = hsDigits.length >= 4 ? hsDigits.slice(0, 4) : "";
  const chapter = hsDigits.length >= 2 ? hsDigits.slice(0, 2) : "";

  if (DUMMY_HS_CODES.has(hsDigits) || /^(\d{2,3})\1+$/.test(hs6)) {
    issues.push(`"${hsDigits}" looks like a placeholder/repeating test code rather than an actual WCO HS tariff code.`);
  }

  const chapterTitle = WCO_BY_CHAPTER[chapter] || "";
  const headingDescription = hs4 ? WCO_HS_NOMENCLATURE[hs4] || "" : "";
  const hsDescription = hs6 ? WCO_HS_NOMENCLATURE[hs6] || "" : "";

  if (chapter) {
    if (chapter === "77") {
      issues.push("HS Chapter 77 is reserved in the WCO Harmonized System and has no valid tariff lines.");
    } else if (!chapterTitle && Object.keys(WCO_BY_CHAPTER).length > 0) {
      issues.push(`HS Chapter ${chapter} is outside valid WCO HS chapters (01-97).`);
    }
  }

  if (Object.keys(WCO_HS_NOMENCLATURE).length > 0 && /^\d+$/.test(hsDigits)) {
    if (hs4 && !headingDescription && chapterTitle) {
      issues.push(
        `HS Heading ${hs4} does not exist in WCO Chapter ${chapter} (${chapterTitle}).`
      );
    } else if (hs6 && !hsDescription && headingDescription) {
      issues.push(
        `6-digit HS subheading ${hs6} does not exist under WCO Heading ${hs4} (${headingDescription}).`
      );
    }
  }

  if (natDigits) {
    if (!/^\d{8}$/.test(natDigits)) {
      issues.push(`National tariff code must be 8 digits (found "${rawNationalCode}").`);
    } else if (hs6 && natDigits.slice(0, 6) !== hs6) {
      issues.push(
        `8-digit tariff code (${natDigits}) does not start with 6-digit HS code (${hs6}).`
      );
    }
  }

  // Optional description relevance check when HS code IS structurally valid
  if (issues.length === 0 && productName && hsDescription) {
    const prodTokens = tokenizeKeywords(productName);
    const fullDescLower = `${chapterTitle} ${headingDescription} ${hsDescription}`.toLowerCase();
    const anyTokenMatches = prodTokens.some((t) => fullDescLower.includes(t));
    if (prodTokens.length > 0 && !anyTokenMatches) {
      warnings.push(
        `HS ${hs6} is "${hsDescription}". Please confirm this matches product "${productName}".`
      );
    }
  }

  const isValid = issues.length === 0;
  const suggestions =
    !isValid || warnings.length > 0
      ? suggestHsCodesForProduct(productName, productCategory)
      : [];

  const precisionWarning =
    hsDigits.length === 6 && !natDigits
      ? "6-digit WCO HS heading may cover multiple 8/10-digit CN/TARIC/HTS sub-lines; select exact commodity code before final duty."
      : "";

  return {
    isValid,
    status: !isValid ? "Invalid" : warnings.length > 0 ? "Check Match" : "Valid",
    normalizedHs6: hs6 || hsDigits,
    normalizedHs8: natDigits || (hsDigits.length >= 8 ? hsDigits.slice(0, 8) : ""),
    normalizedHs10: hsDigits.length === 10 ? hsDigits : "",
    precisionWarning,
    chapter,
    chapterTitle,
    headingDescription,
    hsDescription,
    issues,
    warnings,
    suggestions,
  };
}

function calculateFtaAmounts({ customsValue, normalDutyPct, preferentialFtaPct }) {
  const val = Number(customsValue);
  const normPct =
    normalDutyPct === "" || normalDutyPct === null || normalDutyPct === undefined
      ? NaN
      : Number(normalDutyPct);
  const ftaPct =
    preferentialFtaPct === "" || preferentialFtaPct === null || preferentialFtaPct === undefined
      ? NaN
      : Number(preferentialFtaPct);

  const hasValidValue = Number.isFinite(val) && val > 0;
  const hasRates = Number.isFinite(normPct) && normPct >= 0 && Number.isFinite(ftaPct) && ftaPct >= 0;

  if (!hasValidValue || !hasRates) {
    return {
      hasCalculatedAmounts: false,
      normalDutyAmount: null,
      ftaDutyAmount: null,
      ftaSavingsAmount: null,
      dutyReductionPctPoints: hasRates ? Number((normPct - ftaPct).toFixed(2)) : null,
    };
  }

  const normalDutyAmount = Number(((val * normPct) / 100).toFixed(2));
  const ftaDutyAmount = Number(((val * ftaPct) / 100).toFixed(2));
  const ftaSavingsAmount = Number((normalDutyAmount - ftaDutyAmount).toFixed(2));

  return {
    hasCalculatedAmounts: true,
    normalDutyAmount,
    ftaDutyAmount,
    ftaSavingsAmount,
    dutyReductionPctPoints: Number((normPct - ftaPct).toFixed(2)),
  };
}

module.exports = {
  normalizeHsDigits,
  validateHsCodeFormatAndChapter,
  suggestHsCodesForProduct,
  searchWcoHsNomenclature,
  calculateFtaAmounts,
  assessRulesOfOrigin,
  calculateDetailedLandedCost,
};
