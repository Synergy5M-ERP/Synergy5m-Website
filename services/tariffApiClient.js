const axios = require("axios");
const {
  validateHsCodeFormatAndChapter,
  normalizeHsDigits,
} = require("./hsnFtaValidator");

/**
 * Parses numeric ad-valorem percentage from duty expressions like "6.5%", "6.00 %", or "Free".
 * Returns null for non-ad-valorem / compound expressions so numbers are never guessed.
 */
function parsePercentageFromDutyString(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^free$/i.test(s)) return 0;
  // Match clean percentage expressions like "6.5%" or "6.00 %" without weight/unit specific suffixes
  const match = s.match(/^(\d+(?:\.\d+)?)\s*%$/);
  if (match) return Number(match[1]);
  return null;
}

/**
 * Parses Ad Valorem (%), Specific ("166.00 EUR / 1000 kg"), or Compound ("6.5% + 12.00 EUR / 100 kg") duties.
 */
function parseDutyExpressionDetails(raw) {
  const s = String(raw || "").trim();
  if (!s) {
    return {
      dutyCalculationType: "Ad Valorem (%)",
      adValoremPct: null,
      specificAmount: 0,
      specificText: "",
    };
  }
  const cleanPct = parsePercentageFromDutyString(s);
  if (cleanPct !== null) {
    return {
      dutyCalculationType: "Ad Valorem (%)",
      adValoremPct: cleanPct,
      specificAmount: 0,
      specificText: "",
    };
  }

  // Compound e.g. "6.5 % + 12.00 EUR / 100 kg"
  const pctMatch = s.match(/(\d+(?:\.\d+)?)\s*%/);
  const moneyMatch = s.match(/(\d+(?:\.\d+)?)\s*(EUR|USD|GBP|INR|\$|¢|€)/i);

  if (pctMatch && (s.includes("+") || moneyMatch)) {
    return {
      dutyCalculationType: "Compound",
      adValoremPct: Number(pctMatch[1]),
      specificAmount: moneyMatch ? Number(moneyMatch[1]) : 0,
      specificText: s,
    };
  }

  // Pure specific duty e.g. "166.00 EUR / 1000 kg"
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  return {
    dutyCalculationType: "Specific (Per Unit)",
    adValoremPct: 0,
    specificAmount: numMatch ? Number(numMatch[1]) : 0,
    specificText: s,
  };
}

const EU_COUNTRIES = new Set([
  "eu",
  "european union",
  "germany",
  "france",
  "italy",
  "spain",
  "netherlands",
  "poland",
  "belgium",
  "austria",
  "sweden",
  "denmark",
  "finland",
  "ireland",
  "portugal",
  "czechia",
  "czech republic",
  "romania",
  "greece",
  "hungary",
  "slovakia",
  "bulgaria",
  "croatia",
  "lithuania",
  "slovenia",
  "latvia",
  "estonia",
  "luxembourg",
  "cyprus",
  "malta",
]);

const EXPORTER_ISO2_MAP = {
  india: "IN",
  uae: "AE",
  "united arab emirates": "AE",
  australia: "AU",
  usa: "US",
  "united states": "US",
  uk: "GB",
  "united kingdom": "GB",
  japan: "JP",
  "south korea": "KR",
  singapore: "SG",
  vietnam: "VN",
  indonesia: "ID",
  malaysia: "MY",
  thailand: "TH",
  bangladesh: "BD",
  "sri lanka": "LK",
  nepal: "NP",
  china: "CN",
  switzerland: "CH",
};

function getExporterIso2(country) {
  const c = String(country || "").trim().toLowerCase();
  return EXPORTER_ISO2_MAP[c] || "";
}

function normalizeCountryKey(country) {
  const c = String(country || "").trim().toLowerCase();
  if (c === "usa" || c === "us" || c.includes("united states")) return "USA";
  if (c === "uk" || c === "gb" || c.includes("united kingdom") || c.includes("great britain")) return "UK";
  if (EU_COUNTRIES.has(c)) return "EU";
  return String(country || "").trim();
}

/**
 * Official USITC Harmonized Tariff Schedule REST API (no API key required).
 */
async function fetchUsitcTariff(hsDigits) {
  const hs6 = hsDigits.slice(0, 6);
  const url = `https://hts.usitc.gov/reststop/search?keyword=${encodeURIComponent(hs6)}`;
  const res = await axios.get(url, { timeout: 10000 });
  const rows = Array.isArray(res.data) ? res.data : [];
  if (rows.length === 0) return null;

  const exactLine =
    rows.find((r) => normalizeHsDigits(r.htsno).startsWith(hsDigits) && (r.general || r.special)) ||
    rows.find((r) => normalizeHsDigits(r.htsno).startsWith(hs6) && (r.general || r.special)) ||
    rows[0];

  const matchedCommodities = rows
    .slice(0, 20)
    .map((r) => ({
      code: String(r.htsno || "").trim(),
      description: String(r.description || "").trim(),
    }))
    .filter((x) => x.code);

  const normalRaw = String(exactLine.general || "").trim();
  const parsedUs = parseDutyExpressionDetails(normalRaw);
  const usHasPct = /%/.test(normalRaw) || /\bfree\b/i.test(normalRaw);

  return {
    apiUsed: "USITC HTS REST API",
    hsDescription: String(exactLine.description || "").trim(),
    htsNo: String(exactLine.htsno || "").trim(),
    matchedCommodities,
    normalDutyPct:
      parsedUs.dutyCalculationType === "Specific (Per Unit)" && !usHasPct
        ? null
        : parsedUs.adValoremPct,
    normalRaw,
    specialText,
    preferentialFtaPct: hasFreeSpecial ? 0 : null,
    ftaAgreement: specialText ? `US HTS Special (${specialText.slice(0, 80)})` : "None — US General MFN Duty",
    agreementStatus: specialText ? "Check Origin / Special Program" : "MFN General Rate",
    originRule: specialText ? "Subject to applicable US FTA / program Rules of Origin" : "Standard US Non-Preferential MFN Rate applies",
    cooRequirements: specialText ? "Certificate of Origin / Origin Declaration per US HTS Special Program" : "Commercial Invoice / Standard Entry",
    sourceReference: `USITC HTS ${exactLine.htsno || hs6} (hts.usitc.gov)`,
    tariffVersion: "USITC HTS (Live REST)",
    notificationRef: exactLine.htsno ? `HTS ${exactLine.htsno}` : "",
  };
}

/**
 * Official GOV.UK Trade Tariff API v2 (for UK or EU/Northern Ireland /xi TARIC schedule — no key required).
 */
const COUNTRY_ISO2_MAP = {
  india: "IN",
  in: "IN",
  uae: "AE",
  "united arab emirates": "AE",
  australia: "AU",
  usa: "US",
  us: "US",
  "united states": "US",
  uk: "GB",
  gb: "GB",
  "united kingdom": "GB",
  "great britain": "GB",
  germany: "DE",
  france: "FR",
  italy: "IT",
  spain: "ES",
  netherlands: "NL",
  poland: "PL",
  belgium: "BE",
  austria: "AT",
  sweden: "SE",
  denmark: "DK",
  finland: "FI",
  ireland: "IE",
  portugal: "PT",
  greece: "GR",
  czechia: "CZ",
  "czech republic": "CZ",
  hungary: "HU",
  romania: "RO",
  bulgaria: "BG",
  slovakia: "SK",
  croatia: "HR",
  lithuania: "LT",
  slovenia: "SI",
  latvia: "LV",
  estonia: "EE",
  cyprus: "CY",
  luxembourg: "LU",
  malta: "MT",
  japan: "JP",
  "south korea": "KR",
  singapore: "SG",
  switzerland: "CH",
};

function getCountryIso2(country, fallback = "") {
  const key = String(country || "").trim().toLowerCase().replace(/\s+/g, " ");
  return COUNTRY_ISO2_MAP[key] || fallback;
}

function cleanTaricDesc(raw) {
  return String(raw || "")
    .replace(/\r?\n/g, " ")
    .replace(/-\|/g, " ")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isMeasureActiveOnDate(measure, asOfDate) {
  if (!asOfDate) return true;
  const start = measure?.attributes?.effective_start_date
    ? String(measure.attributes.effective_start_date).slice(0, 10)
    : "";
  const end = measure?.attributes?.effective_end_date
    ? String(measure.attributes.effective_end_date).slice(0, 10)
    : "";
  if (start && asOfDate < start) return false;
  if (end && asOfDate > end) return false;
  return true;
}

async function fetchUkOrEuTradeTariff(
  hsDigits,
  { isEu = false, exportCountry = "India", importCountry = "", countryOfOrigin = "", asOfDate = "" } = {}
) {
  const hs4 = hsDigits.slice(0, 4);
  const hs6 = hsDigits.slice(0, 6);
  // Note: EU Access2Markets has no public unauthenticated REST API; GOV.UK's /xi/api/v2 mirrors official EU TARIC (Northern Ireland applies EU TARIC).
  const baseApi = isEu
    ? "https://www.trade-tariff.service.gov.uk/xi/api/v2"
    : "https://www.trade-tariff.service.gov.uk/api/v2";
  const headingUrl = `${baseApi}/headings/${encodeURIComponent(hs4)}`;
  const hRes = await axios.get(headingUrl, { timeout: 15000 });
  const included = Array.isArray(hRes.data?.included) ? hRes.data.included : [];

  const declarables = included.filter(
    (x) =>
      x.type === "commodity" &&
      x.attributes?.declarable &&
      String(x.attributes?.goods_nomenclature_item_id || "").startsWith(hs6)
  );
  if (declarables.length === 0) return null;

  const matchedCommodities = declarables.slice(0, 25).map((x) => ({
    code: String(x.attributes?.goods_nomenclature_item_id || "").trim(),
    description: cleanTaricDesc(x.attributes?.description_plain || x.attributes?.description || ""),
  }));

  const matchedComm =
    (hsDigits.length >= 8
      ? declarables.find((x) => String(x.attributes?.goods_nomenclature_item_id || "") === hsDigits) ||
        declarables.find((x) => String(x.attributes?.goods_nomenclature_item_id || "").startsWith(hsDigits))
      : null) ||
    declarables.find(
      (x) => !/aircraft|certain types|astm\s*d\s*3417/i.test(cleanTaricDesc(x.attributes?.description || ""))
    ) ||
    declarables[0];

  const commId = matchedComm.attributes.goods_nomenclature_item_id;
  const commUrl = `${baseApi}/commodities/${encodeURIComponent(commId)}`;
  const cRes = await axios.get(commUrl, { timeout: 15000 });
  const cIncluded = Array.isArray(cRes.data?.included) ? cRes.data.included : [];

  const dutyMap = new Map();
  const geoMap = new Map();
  for (const item of cIncluded) {
    if (item.type === "duty_expression") {
      dutyMap.set(item.id, item.attributes?.base || "");
    } else if (item.type === "geographical_area") {
      const children = (item.relationships?.children_geographical_areas?.data || []).map((ch) => ch.id);
      geoMap.set(item.id, {
        desc: item.attributes?.description || "",
        children,
      });
    }
  }

  const activeDate = asOfDate || new Date().toISOString().slice(0, 10);
  const measures = cIncluded.filter((x) => x.type === "measure" && isMeasureActiveOnDate(x, activeDate));
  const mfnMeasure = measures.find((m) => m.relationships?.measure_type?.data?.id === "103");
  const mfnDutyRaw = mfnMeasure
    ? dutyMap.get(mfnMeasure.relationships?.duty_expression?.data?.id) || ""
    : "";
  const mfnParsed = parseDutyExpressionDetails(mfnDutyRaw);
  // Never convert Specific-only or missing duty data into 0%
  const mfnHasPct = /%/.test(mfnDutyRaw) || /\bfree\b/i.test(mfnDutyRaw);
  const normalDutyPct = mfnMeasure
    ? mfnParsed.dutyCalculationType === "Specific (Per Unit)" && !mfnHasPct
      ? null
      : mfnParsed.adValoremPct
    : null;

  // Measure type 305 = Value added tax (pick standard VAT e.g. geo 1400 or first valid percentage)
  const vatMeasures = measures.filter((m) => m.relationships?.measure_type?.data?.id === "305");
  let importVatPct = null;
  for (const vm of vatMeasures) {
    const pct = parsePercentageFromDutyString(
      dutyMap.get(vm.relationships?.duty_expression?.data?.id) || ""
    );
    if (pct !== null && pct > 0) {
      importVatPct = pct;
      break;
    }
  }

  const originCountryEffective = String(countryOfOrigin || exportCountry || "India").trim();
  const originCanon = canonicalizeTradeCountry(originCountryEffective);
  const exportCanon = canonicalizeTradeCountry(exportCountry || "India");
  const originDiffersFromExport = Boolean(originCanon && exportCanon && originCanon !== exportCanon);

  const exporterIso2 = getExporterIso2(originCountryEffective);
  const prefMeasures = measures.filter((m) => m.relationships?.measure_type?.data?.id === "142");
  let prefDutyPct = null;
  let prefParsed = null;
  let prefAgreement = "";

  const matchedPref =
    prefMeasures.find((m) => {
      const geoId = String(m.relationships?.geographical_area?.data?.id || "");
      const geoInfo = geoMap.get(geoId);
      const appliesToExporter =
        exporterIso2 &&
        (geoId === exporterIso2 || (geoInfo && geoInfo.children.includes(exporterIso2)));
      if (!appliesToExporter) return false;
      const rawPref = dutyMap.get(m.relationships?.duty_expression?.data?.id) || "";
      const parsed = parseDutyExpressionDetails(rawPref);
      return parsed.adValoremPct !== null || parsed.specificAmount > 0;
    }) ||
    (!isEu
      ? prefMeasures.find((m) =>
          ["1060", "1061", "1062"].includes(String(m.relationships?.geographical_area?.data?.id || ""))
        )
      : null);

  if (matchedPref) {
    const geoId = String(matchedPref.relationships?.geographical_area?.data?.id || "");
    const geoDesc = geoMap.get(geoId)?.desc || "";
    const rawPref = dutyMap.get(matchedPref.relationships?.duty_expression?.data?.id) || "";
    prefParsed = parseDutyExpressionDetails(rawPref);
    const prefHasPct = /%/.test(rawPref) || /\bfree\b/i.test(rawPref);
    prefDutyPct =
      prefParsed.dutyCalculationType === "Specific (Per Unit)" && !prefHasPct
        ? null
        : prefParsed.adValoremPct;
    prefAgreement = isEu
      ? `EU ${geoDesc || "Preferential / GSP Scheme"}`
      : `UK ${geoDesc || "DCTS / Preferential Scheme"}`;
  }

  const apiLabel = isEu ? "EU TARIC API (via GOV.UK /xi/api/v2)" : "GOV.UK Trade Tariff API v2";
  const hasSpecific = mfnParsed.dutyCalculationType !== "Ad Valorem (%)";
  const originIso = getCountryIso2(originCountryEffective, "IN");
  const destIso = getCountryIso2(importCountry, isEu ? "DE" : "GB");
  const officialHumanUrl = isEu
    ? `https://trade.ec.europa.eu/access-to-markets/en/results?product=${encodeURIComponent(hs6)}&origin=${encodeURIComponent(originIso)}&destination=${encodeURIComponent(destIso)}`
    : `https://www.trade-tariff.service.gov.uk/commodities/${encodeURIComponent(commId)}`;
  const activeMeasure = matchedPref || mfnMeasure;
  const effectiveFromDate = activeMeasure?.attributes?.effective_start_date
    ? String(activeMeasure.attributes.effective_start_date).slice(0, 10)
    : "";
  const effectiveToDate = activeMeasure?.attributes?.effective_end_date
    ? String(activeMeasure.attributes.effective_end_date).slice(0, 10)
    : "";
  const rawDesc = cleanTaricDesc(
    matchedComm.attributes?.description_plain ||
      matchedComm.attributes?.description ||
      cRes.data?.data?.attributes?.description ||
      ""
  );

  return {
    apiUsed: apiLabel,
    sourceName: isEu ? "European Commission Access2Markets / EU TARIC" : "GOV.UK Trade Tariff API v2",
    sourceUrl: officialHumanUrl,
    hsDescription: rawDesc,
    commodityId: commId,
    matchedCommodities,
    normalDutyPct,
    normalRaw: mfnDutyRaw,
    dutyCalculationType: mfnParsed.dutyCalculationType,
    specificDutyAmount: mfnParsed.specificAmount,
    specificDutyText: mfnParsed.specificText,
    importVatPct,
    preferentialFtaPct: prefDutyPct,
    ftaAgreement: prefAgreement || "None — MFN Third Country Duty",
    agreementStatus: prefAgreement
      ? `In Force (as of ${activeDate})`
      : `No Bilateral ${isEu ? "EU" : "UK"} FTA in Force — MFN Applied`,
    effectiveFrom: effectiveFromDate,
    effectiveTo: effectiveToDate,
    verificationStatus:
      normalDutyPct === null && !mfnParsed.specificText
        ? "Pending Verification"
        : hasSpecific || originDiffersFromExport
          ? "Requires Manual Review"
          : "Verified",
    originMismatch: originDiffersFromExport,
    originRule: prefAgreement
      ? `${prefAgreement} Rules of Origin${
          originDiffersFromExport
            ? ` (Warning: Export ${exportCanon} != Origin ${originCanon} — check cumulation/direct transport)`
            : ""
        }`
      : `MFN Third-Country Duty applies (No active bilateral ${isEu ? "EU" : "UK"} FTA tariff preference found for origin ${originCanon || exportCountry})`,
    cooRequirements: prefAgreement
      ? isEu
        ? "Registered Exporter (REX) Statement on Origin / Form A (Non-Manipulation / Direct Consignment if transhipped)"
        : "UK DCTS Origin Declaration / Form A"
      : "Non-Preferential Certificate of Origin (Chamber of Commerce) if requested by buyer/customs",
    tariffVersion: isEu ? "EU TARIC (Live)" : "UK Trade Tariff v2 (Live)",
    notificationRef: activeMeasure?.id ? `TARIC Measure #${activeMeasure.id}` : "",
    sourceReference: isEu
      ? `EU Access2Markets (${officialHumanUrl}) | EU TARIC mirror (${commUrl})`
      : `${apiLabel} (${officialHumanUrl})`,
  };
}

async function fetchUkTradeTariff(
  hsDigits,
  exportCountry = "India",
  importCountry = "United Kingdom",
  countryOfOrigin = "",
  asOfDate = ""
) {
  return fetchUkOrEuTradeTariff(hsDigits, {
    isEu: false,
    exportCountry,
    importCountry,
    countryOfOrigin,
    asOfDate,
  });
}

async function fetchEuTaricTariff(
  hsDigits,
  exportCountry = "India",
  importCountry = "Germany",
  countryOfOrigin = "",
  asOfDate = ""
) {
  return fetchUkOrEuTradeTariff(hsDigits, {
    isEu: true,
    exportCountry,
    importCountry,
    countryOfOrigin,
    asOfDate,
  });
}

/**
 * Optional WTO Timeseries API connector (requires WTO_API_KEY in .env).
 */
async function fetchWtoTariffIfConfigured(hsDigits, importCountry) {
  const apiKey = String(process.env.WTO_API_KEY || "").trim();
  if (!apiKey) {
    return { configured: false };
  }
  // Probe WTO endpoint cleanly when key is configured
  const hs6 = hsDigits.slice(0, 6);
  const url = `https://api.wto.org/timeseries/v1/data?i=HS_M_0010&pc=${encodeURIComponent(hs6)}&max=5`;
  const res = await axios.get(url, {
    timeout: 10000,
    headers: {
      "Ocp-Apim-Subscription-Key": apiKey,
    },
  });
  return {
    configured: true,
    apiUsed: "WTO Timeseries API",
    rawDatasetCount: Array.isArray(res.data?.Dataset) ? res.data.Dataset.length : 0,
    note: `Queried WTO Timeseries API for ${importCountry} / HS ${hs6}.`,
    sourceReference: "WTO Timeseries API (api.wto.org)",
  };
}

const COUNTRY_ALIAS_CANONICAL = {
  india: "India",
  in: "India",
  uae: "UAE",
  "united arab emirates": "UAE",
  "u.a.e": "UAE",
  australia: "Australia",
  au: "Australia",
  mauritius: "Mauritius",
  japan: "Japan",
  jp: "Japan",
  "south korea": "South Korea",
  korea: "South Korea",
  "republic of korea": "South Korea",
  singapore: "Singapore",
  malaysia: "Malaysia",
  thailand: "Thailand",
  indonesia: "Indonesia",
  vietnam: "Vietnam",
  philippines: "Philippines",
  brunei: "Brunei",
  cambodia: "Cambodia",
  laos: "Laos",
  myanmar: "Myanmar",
  switzerland: "Switzerland",
  norway: "Norway",
  iceland: "Iceland",
  liechtenstein: "Liechtenstein",
  bangladesh: "Bangladesh",
  bhutan: "Bhutan",
  maldives: "Maldives",
  nepal: "Nepal",
  pakistan: "Pakistan",
  "sri lanka": "Sri Lanka",
  afghanistan: "Afghanistan",
  uk: "United Kingdom",
  gb: "United Kingdom",
  "united kingdom": "United Kingdom",
  "great britain": "United Kingdom",
  oman: "Oman",
  usa: "United States",
  us: "United States",
  "united states": "United States",
  "united states of america": "United States",
};

function canonicalizeTradeCountry(country) {
  const raw = String(country || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase().replace(/\s+/g, " ");
  return COUNTRY_ALIAS_CANONICAL[lower] || raw;
}

const INDIA_FTA_PARTNERS = {
  UAE: {
    ftaAgreement: "India-UAE CEPA",
    status: "In Force",
    originRule: "Verify Product-Specific Rule (CTSH/CTH + VA) & Certificate of Origin (CoO) under India-UAE CEPA",
    sourceReference: "DGFT / Indian Trade Portal — India-UAE CEPA Tariff Schedule",
  },
  Australia: {
    ftaAgreement: "India-Australia ECTA",
    status: "In Force",
    originRule: "Verify PSR (CTC + Qualifying Value Content) & Certificate of Origin (CoO) under India-Australia ECTA",
    sourceReference: "DGFT / Indian Trade Portal — India-Australia ECTA Tariff Schedule",
  },
  Mauritius: {
    ftaAgreement: "India-Mauritius CECPA",
    status: "In Force",
    originRule: "Verify PSR & Certificate of Origin (CoO) under India-Mauritius CECPA",
    sourceReference: "DGFT / Indian Trade Portal — India-Mauritius CECPA",
  },
  Japan: {
    ftaAgreement: "India-Japan CEPA",
    status: "In Force",
    originRule: "Verify PSR (CTSH + 35% RVC or PSR) & CoO under India-Japan CEPA",
    sourceReference: "DGFT / Indian Trade Portal — India-Japan CEPA",
  },
  "South Korea": {
    ftaAgreement: "India-Korea CEPA",
    status: "In Force",
    originRule: "Verify PSR (CTSH + 35% BD/VA or PSR) & CoO under India-Korea CEPA",
    sourceReference: "DGFT / Indian Trade Portal — India-Korea CEPA",
  },
  Singapore: {
    ftaAgreement: "India-Singapore CECA / ASEAN-India AIFTA",
    status: "In Force",
    originRule: "Verify CTSH + 35% RVC / PSR & Form AI / CECA CoO",
    sourceReference: "DGFT / Indian Trade Portal — India-Singapore CECA & AIFTA",
  },
  "Sri Lanka": {
    ftaAgreement: "India-Sri Lanka FTA (ISFTA) / SAFTA",
    status: "In Force",
    originRule: "Verify CTC + Value Addition & ISFTA/SAFTA CoO",
    sourceReference: "DGFT / Indian Trade Portal — ISFTA & SAFTA",
  },
  Switzerland: {
    ftaAgreement: "India-EFTA TEPA",
    status: "Signed — Subject to Entry Into Force Notification",
    originRule: "Verify EFTA TEPA Product-Specific Rules upon effective notification",
    sourceReference: "Ministry of Commerce India — India-EFTA TEPA",
  },
  Norway: {
    ftaAgreement: "India-EFTA TEPA",
    status: "Signed — Subject to Entry Into Force Notification",
    originRule: "Verify EFTA TEPA Product-Specific Rules upon effective notification",
    sourceReference: "Ministry of Commerce India — India-EFTA TEPA",
  },
  Iceland: {
    ftaAgreement: "India-EFTA TEPA",
    status: "Signed — Subject to Entry Into Force Notification",
    originRule: "Verify EFTA TEPA Product-Specific Rules upon effective notification",
    sourceReference: "Ministry of Commerce India — India-EFTA TEPA",
  },
  Liechtenstein: {
    ftaAgreement: "India-EFTA TEPA",
    status: "Signed — Subject to Entry Into Force Notification",
    originRule: "Verify EFTA TEPA Product-Specific Rules upon effective notification",
    sourceReference: "Ministry of Commerce India — India-EFTA TEPA",
  },
  "United Kingdom": {
    ftaAgreement: "India-UK CETA / UK DCTS",
    status: "Check Bilateral Notification / GOV.UK DCTS",
    originRule: "Verify bilateral CETA effective status or UK DCTS Rules of Origin",
    sourceReference: "GOV.UK Trade Tariff / Ministry of Commerce India",
  },
  Oman: {
    ftaAgreement: "India-Oman CEPA",
    status: "Check Official Effective Notification Status",
    originRule: "Verify official entry-into-force and Rules of Origin notification",
    sourceReference: "Ministry of Commerce India (commerce.gov.in)",
  },
};

for (const aseanCountry of [
  "Malaysia",
  "Thailand",
  "Indonesia",
  "Vietnam",
  "Philippines",
  "Brunei",
  "Cambodia",
  "Laos",
  "Myanmar",
]) {
  INDIA_FTA_PARTNERS[aseanCountry] = {
    ftaAgreement: "ASEAN-India FTA (AIFTA)",
    status: "In Force",
    originRule: "Verify CTSH + 35% RVC / PSR & Form AI Certificate of Origin",
    sourceReference: "DGFT / Indian Trade Portal — ASEAN-India AIFTA",
  };
}

for (const saftaCountry of [
  "Bangladesh",
  "Bhutan",
  "Maldives",
  "Nepal",
  "Pakistan",
  "Afghanistan",
]) {
  INDIA_FTA_PARTNERS[saftaCountry] = {
    ftaAgreement: "SAFTA",
    status: "In Force",
    originRule: "Verify SAFTA CTH + 40% DVA (30% LDC) & SAFTA CoO",
    sourceReference: "DGFT / Indian Trade Portal — SAFTA Schedule",
  };
}

/**
 * Calculates staged preferential FTA rate based on Annex/staging category and expected import date.
 * Never assumes 0% when base MFN rate or staging category is unavailable.
 */
function calculateStagedPreferentialRate({
  baseMfnRate,
  stagingCategory,
  agreementEifDate = "2022-05-01",
  expectedImportDate = "",
  explicitPreferentialRate = null,
}) {
  if (explicitPreferentialRate !== null && explicitPreferentialRate !== undefined && explicitPreferentialRate !== "") {
    const expNum = Number(explicitPreferentialRate);
    if (Number.isFinite(expNum) && expNum >= 0) {
      return {
        preferentialRate: Number(expNum.toFixed(2)),
        stagingApplied: false,
        reason: "Explicit verified schedule rate",
      };
    }
  }

  const mfn = baseMfnRate !== null && baseMfnRate !== undefined && baseMfnRate !== "" ? Number(baseMfnRate) : null;
  const catRaw = String(stagingCategory || "").trim();
  if (mfn === null || !Number.isFinite(mfn) || !catRaw) {
    return {
      preferentialRate: null,
      stagingApplied: false,
      reason: "Base MFN rate or Annex staging category is unavailable",
    };
  }

  const targetDateStr = String(expectedImportDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const eifStr = String(agreementEifDate || "2022-05-01").slice(0, 10);
  const targetDate = new Date(`${targetDateStr}T00:00:00Z`);
  const eifDate = new Date(`${eifStr}T00:00:00Z`);

  if (Number.isNaN(targetDate.getTime()) || Number.isNaN(eifDate.getTime()) || targetDate < eifDate) {
    return {
      preferentialRate: Number(mfn.toFixed(2)),
      stagingApplied: false,
      agreementYear: 0,
      reason: `Expected import date (${targetDateStr}) precedes agreement entry into force (${eifStr}); MFN applies.`,
    };
  }

  // Agreement Year 1 begins on EIF date (anniversary-based staging year)
  let yearsDiff = targetDate.getUTCFullYear() - eifDate.getUTCFullYear();
  const hadAnniversary =
    targetDate.getUTCMonth() > eifDate.getUTCMonth() ||
    (targetDate.getUTCMonth() === eifDate.getUTCMonth() && targetDate.getUTCDate() >= eifDate.getUTCDate());
  if (!hadAnniversary) yearsDiff -= 1;
  const agreementYear = Math.max(1, yearsDiff + 1);

  const upper = catRaw.toUpperCase();
  if (/^(A|CAT(?:EGORY)?\s*A|IMMEDIATE\s*ELIMINATION|EIF)$/i.test(upper) || /IMMEDIATE/i.test(catRaw)) {
    return {
      preferentialRate: 0,
      stagingApplied: true,
      agreementYear,
      totalStagingYears: 1,
      reason: `Immediate Elimination (${catRaw}) — 0% from Year 1 (${eifStr}).`,
    };
  }

  if (/^(EXC|F|EXCLUDED|EXCLUSION|PRODUCT\s*EXCLUDED|NONE)$/i.test(upper) || /EXCLUD/i.test(catRaw)) {
    return {
      preferentialRate: Number(mfn.toFixed(2)),
      stagingApplied: true,
      agreementYear,
      totalStagingYears: 0,
      reason: `Excluded under Annex (${catRaw}) — full MFN rate (${mfn}%) continues to apply.`,
    };
  }

  let phaseYears = null;
  const yearMatch = catRaw.match(/(\d+)\s*-?\s*year/i);
  if (yearMatch) phaseYears = parseInt(yearMatch[1], 10);
  else if (/^(B|CAT(?:EGORY)?\s*B)$/i.test(upper)) phaseYears = 3;
  else if (/^(C|CAT(?:EGORY)?\s*C)$/i.test(upper)) phaseYears = 5;
  else if (/^(D|CAT(?:EGORY)?\s*D)$/i.test(upper)) phaseYears = 7;
  else if (/^(E|CAT(?:EGORY)?\s*E)$/i.test(upper)) phaseYears = 10;

  if (phaseYears && phaseYears > 0) {
    if (agreementYear >= phaseYears) {
      return {
        preferentialRate: 0,
        stagingApplied: true,
        agreementYear,
        totalStagingYears: phaseYears,
        reason: `Completed ${phaseYears}-year linear reduction by Year ${agreementYear} (${targetDateStr}).`,
      };
    }
    const reduced = mfn * Math.max(0, (phaseYears - agreementYear) / phaseYears);
    return {
      preferentialRate: Number(reduced.toFixed(2)),
      stagingApplied: true,
      agreementYear,
      totalStagingYears: phaseYears,
      reason: `Year ${agreementYear} of ${phaseYears}-year phased reduction (${catRaw}): ${reduced.toFixed(2)}%.`,
    };
  }

  return {
    preferentialRate: null,
    stagingApplied: false,
    agreementYear,
    reason: `Unrecognized or tariff-rate-quota staging category ("${catRaw}"); verify exact Year ${agreementYear} rate.`,
  };
}

/**
 * Resolves bilateral India FTA metadata direction-accurately (India -> Partner vs Partner -> India).
 */
function resolveBilateralFtaAgreement(exportCountry, importCountry) {
  const exp = canonicalizeTradeCountry(exportCountry || "India");
  const imp = canonicalizeTradeCountry(importCountry);

  if (!exp || !imp || exp === imp) {
    return {
      exportCanonical: exp,
      importCanonical: imp,
      ftaAgreement: "",
      agreementStatus: "",
      agreementEifDate: "",
      isOperational: false,
      originRule: "",
      cooRequirements: "",
      sourceAgency: "",
      sourceReference: "",
      sourceUrl: "",
    };
  }

  let partner = "";
  if (exp === "India") partner = imp;
  else if (imp === "India") partner = exp;

  // Direction-specific override for India <-> UAE CEPA (Annex 2B UAE Commitments vs India Notif. 22/2022-Customs)
  if (exp === "India" && imp === "UAE") {
    return {
      exportCanonical: exp,
      importCanonical: imp,
      ftaAgreement: "India-UAE CEPA",
      agreementStatus: "In Force (Entry into force: 2022-05-01; UAE Annex 2B Commitments)",
      agreementEifDate: "2022-05-01",
      isOperational: true,
      originRule:
        "India-UAE CEPA Chapter 3 Rules of Origin (Product-Specific Rules / typically CTH or CTSH + 40% VA; verify HS-specific PSR)",
      cooRequirements:
        "India-UAE CEPA Electronic Certificate of Origin (e-CoO) issued via DGFT Common Digital Platform by authorized Indian agency",
      sourceAgency: "UAE Ministry of Economy (MOEC)",
      sourceReference:
        "India-UAE CEPA Annex 2B (UAE Schedule of Commitments) — UAE MOEC CEPA Market Access Dashboard",
      sourceUrl: "https://tradestatfta.moec.gov.ae/",
    };
  }

  if (exp === "UAE" && imp === "India") {
    return {
      exportCanonical: exp,
      importCanonical: imp,
      ftaAgreement: "India-UAE CEPA",
      agreementStatus: "In Force (Entry into force: 2022-05-01; India Notification 22/2022-Customs)",
      agreementEifDate: "2022-05-01",
      isOperational: true,
      originRule:
        "India-UAE CEPA Chapter 3 Rules of Origin & CAROTAR 2020 (Notification No. 22/2022-Customs, UAE-origin goods imported into India)",
      cooRequirements: "UAE Ministry of Economy (MOEC) CEPA Certificate of Origin + CAROTAR Form I compliance",
      sourceAgency: "CBIC / ICEGATE (India)",
      sourceReference: "CBIC Notification No. 22/2022-Customs & Indian Trade Portal — India-UAE CEPA",
      sourceUrl: "https://indiantradeportal.in/",
    };
  }

  const info = partner ? INDIA_FTA_PARTNERS[partner] : null;
  if (!info) {
    return {
      exportCanonical: exp,
      importCanonical: imp,
      ftaAgreement: "",
      agreementStatus: "No Active Bilateral India FTA Mapped",
      agreementEifDate: "",
      isOperational: false,
      originRule: "",
      cooRequirements: "",
      sourceAgency: "",
      sourceReference: "",
      sourceUrl: "",
    };
  }

  return {
    exportCanonical: exp,
    importCanonical: imp,
    ftaAgreement: info.ftaAgreement,
    agreementStatus: info.status,
    agreementEifDate: "",
    isOperational: info.status === "In Force",
    originRule: info.originRule,
    cooRequirements: "Certificate of Origin (CoO) per applicable FTA Rules of Origin",
    sourceAgency: imp === "India" ? "CBIC / DGFT (India)" : `${imp} Customs / DGFT Portal Reference`,
    sourceReference: info.sourceReference,
    sourceUrl: "https://indiantradeportal.in/",
  };
}

function getConnectorStatus() {
  return {
    wcoLocalNomenclature: { active: true, entries: 6939, label: "WCO HS Nomenclature (Local JSON)" },
    usitcHts: { active: true, country: "USA", label: "USITC HTS REST API (No Key Required)" },
    ukTradeTariff: { active: true, country: "UK", label: "GOV.UK Trade Tariff API v2 (No Key Required)" },
    euTaric: { active: true, country: "EU27 (Germany, France...)", label: "EU Access2Markets / TARIC API (No Key Required)" },
    indiaPortal: {
      active: false,
      country: "India",
      label: "India (ICEGATE / Indian Trade Portal — No open unauthenticated REST API; use Portal links or Excel import)",
    },
    wtoTimeseries: {
      active: Boolean(String(process.env.WTO_API_KEY || "").trim()),
      envVar: "WTO_API_KEY",
      label: "WTO Timeseries API (Optional API Key)",
    },
  };
}

async function autoFetchOfficialTariff({
  hsCode,
  importCountry,
  exportCountry = "India",
  countryOfOrigin = "",
  asOfDate = "",
}) {
  const hsValidation = validateHsCodeFormatAndChapter(hsCode);
  if (!hsValidation.isValid) {
    return {
      ok: false,
      validation: hsValidation,
      stageDiagnostics: {
        hsClassification: {
          status: "failed",
          agency: "WCO HS 2022 Nomenclature",
          detail: hsValidation.issues[0] || "Invalid HS / CN / TARIC Code.",
        },
        agreementMatching: { status: "skipped", detail: "Stopped at HS validation." },
        tariffCodeMapping: { status: "skipped", detail: "Stopped at HS validation." },
        tariffLookup: { status: "skipped", detail: "Stopped at HS validation." },
        rulesOfOriginLookup: { status: "skipped", detail: "Stopped at HS validation." },
      },
      message: `HS Classification failed: ${hsValidation.issues[0] || "Invalid HS Code."}`,
    };
  }

  const hsDigits = normalizeHsDigits(hsCode);
  const countryNorm = normalizeCountryKey(importCountry);
  const originEffective = String(countryOfOrigin || exportCountry || "India").trim();
  const corridor = resolveBilateralFtaAgreement(originEffective, importCountry);
  const exportCanon = canonicalizeTradeCountry(exportCountry || "India");
  const originCanon = canonicalizeTradeCountry(originEffective);
  const originDiffersFromExport = Boolean(exportCanon && originCanon && exportCanon !== originCanon);
  const importCanon = corridor.importCanonical || canonicalizeTradeCountry(importCountry) || String(importCountry || "").trim();

  const isIndiaImport = importCanon === "India";
  const isIndiaToUae = (originCanon === "India" || exportCanon === "India") && importCanon === "UAE";
  const defaultSourceUrl = isIndiaImport
    ? (corridor.ftaAgreement ? "https://indiantradeportal.in/" : "https://www.icegate.gov.in/Webappl/index.jsp")
    : (corridor.sourceUrl || "");

  const retrievedDate = new Date().toISOString();
  const defaultStageDiagnostics = {
    hsClassification: {
      status: "ok",
      agency: "WCO HS 2022 Nomenclature",
      detail: `Classified HS ${hsValidation.normalizedHs6}: ${hsValidation.hsDescription || hsValidation.headingDescription || hsValidation.chapterTitle || "Valid chapter"}`,
    },
    agreementMatching: corridor.ftaAgreement
      ? {
          status: "ok",
          agreement: corridor.ftaAgreement,
          agreementStatus: corridor.agreementStatus,
          detail: `Matched ${corridor.ftaAgreement} (${corridor.agreementStatus}) for ${exportCanon || exportCountry} -> ${importCanon}.`,
        }
      : {
          status: "none",
          agreement: "",
          agreementStatus: corridor.agreementStatus || "No Active Bilateral India FTA Mapped",
          detail: corridor.agreementStatus || "No active bilateral FTA mapped; check importing country MFN / GSP tariff.",
        },
    tariffCodeMapping: {
      status: "pending",
      hsCode: hsValidation.normalizedHs6,
      nationalTariffCode: "",
      detail: `National tariff code in ${importCanon || "importing country"} schedule requires verified destination mapping or Annex Excel/CSV import.`,
    },
    tariffLookup: {
      status: "unavailable",
      sourceAgency: corridor.sourceAgency || `${importCanon || "Importing Country"} Customs Authority`,
      sourceUrl: defaultSourceUrl,
      detail: `No live open REST API matched for ${importCanon || "selected import country"}; MFN & FTA rates left NULL (Pending Verification).`,
    },
    rulesOfOriginLookup: {
      status: corridor.originRule ? "ok" : "pending",
      detail: corridor.originRule || "Product-specific Rules of Origin depend on matched FTA schedule.",
    },
  };

  const baseResult = {
    hsCode: hsValidation.normalizedHs10 || hsValidation.normalizedHs8 || hsValidation.normalizedHs6,
    nationalTariffCode: hsDigits.length >= 8 ? hsDigits : "",
    hsDescription:
      hsValidation.hsDescription ||
      hsValidation.headingDescription ||
      hsValidation.chapterTitle ||
      "",
    hsClassificationSource: "WCO HS 2022 Nomenclature (Classification Only)",
    exportCountry: exportCanon || String(exportCountry || "India").trim(),
    countryOfOrigin: originCanon || originEffective,
    importCountry: importCanon,
    ftaAgreement: corridor.ftaAgreement || "",
    agreementStatus: corridor.agreementStatus || "",
    normalDutyPct: null,
    preferentialFtaPct: null,
    specificDutyAmount: 0,
    specificDutyText: "",
    additionalDutiesPct: null,
    importVatPct: null,
    dutyCalculationType: "Ad Valorem (%)",
    tariffCategory: "",
    effectiveFrom: "",
    effectiveTo: "",
    originRule: corridor.originRule || "",
    cooRequirements: corridor.cooRequirements || (corridor.ftaAgreement ? "Certificate of Origin (CoO) per applicable FTA Rules of Origin" : ""),
    tariffVersion: isIndiaToUae ? "India-UAE CEPA Annex 2B" : "",
    notificationRef: "",
    matchedCommodities: [],
    hsPrecisionWarning:
      hsDigits.length === 6
        ? "6-digit WCO HS heading entered. Verify exact 8/10-digit national tariff code before binding customs clearance."
        : "",
    originMismatch: originDiffersFromExport,
    sourceAgency:
      corridor.sourceAgency ||
      (isIndiaImport ? "CBIC / ICEGATE (India)" : `${importCanon || "Destination"} Customs / Trade Portal`),
    sourceReference: isIndiaImport
      ? (corridor.sourceReference || "CBIC / ICEGATE Duty Calculator (icegate.gov.in/Webappl/index.jsp) & Indian Trade Portal (indiantradeportal.in)")
      : (corridor.sourceReference || ""),
    sourceName: isIndiaImport
      ? (corridor.ftaAgreement
          ? `CBIC / ICEGATE & Indian Trade Portal (${corridor.ftaAgreement})`
          : "CBIC / ICEGATE — Indian Customs Portal")
      : isIndiaToUae
        ? "UAE Ministry of Economy (MOEC) — India-UAE CEPA Annex 2B"
        : (corridor.ftaAgreement ? `${corridor.ftaAgreement} Schedule (Pending Verification)` : "Pending Official Customs Lookup"),
    sourceUrl: defaultSourceUrl,
    retrievedDate,
    verificationStatus: "Pending Verification",
    apiUsed: isIndiaImport
      ? (corridor.ftaAgreement
          ? `Indian Customs / DGFT Portal Reference (${corridor.ftaAgreement})`
          : "CBIC / ICEGATE India Portal Reference")
      : isIndiaToUae
        ? "UAE MOEC India-UAE CEPA (Annex 2B) Reference"
        : (corridor.ftaAgreement
            ? `Bilateral FTA Corridor (${corridor.ftaAgreement}) — WCO HS Classification Only`
            : "WCO HS 2022 Classification Only (No Tariff Rate)"),
    stageDiagnostics: defaultStageDiagnostics,
    note: "",
  };

  if (countryNorm === "USA") {
    try {
      const us = await fetchUsitcTariff(hsDigits);
      if (us) {
        const usParsed = parseDutyExpressionDetails(us.normalRaw);
        return {
          ok: true,
          validation: hsValidation,
          data: {
            ...baseResult,
            hsCode: us.htsNo ? normalizeHsDigits(us.htsNo) || baseResult.hsCode : baseResult.hsCode,
            nationalTariffCode: us.htsNo ? normalizeHsDigits(us.htsNo) : baseResult.nationalTariffCode,
            hsDescription: us.hsDescription || baseResult.hsDescription,
            matchedCommodities: us.matchedCommodities || [],
            normalDutyPct: us.normalDutyPct,
            preferentialFtaPct: us.preferentialFtaPct,
            dutyCalculationType: usParsed.dutyCalculationType,
            specificDutyAmount: usParsed.specificAmount,
            specificDutyText: usParsed.specificText,
            ftaAgreement: us.ftaAgreement || "None — US General MFN Duty",
            agreementStatus: us.agreementStatus || baseResult.agreementStatus,
            originRule: us.originRule || baseResult.originRule,
            cooRequirements: us.cooRequirements || baseResult.cooRequirements,
            tariffVersion: us.tariffVersion || "USITC HTS (Live)",
            notificationRef: us.notificationRef || "",
            sourceAgency: "U.S. International Trade Commission (USITC)",
            sourceReference: us.sourceReference,
            sourceName: "USITC HTS REST API",
            sourceUrl: `https://hts.usitc.gov/reststop/search?keyword=${encodeURIComponent(hsDigits.slice(0, 6))}`,
            verificationStatus:
              us.normalDutyPct === null && !usParsed.specificText
                ? "Pending Verification"
                : usParsed.dutyCalculationType === "Ad Valorem (%)"
                  ? "Verified"
                  : "Requires Manual Review",
            apiUsed: us.apiUsed,
            stageDiagnostics: {
              ...defaultStageDiagnostics,
              tariffCodeMapping: {
                status: us.htsNo ? "ok" : "pending",
                hsCode: hsValidation.normalizedHs6,
                nationalTariffCode: us.htsNo ? normalizeHsDigits(us.htsNo) : "",
                detail: us.htsNo ? `Mapped to US HTS ${us.htsNo}` : "No exact 8/10-digit US HTS line returned.",
              },
              tariffLookup: {
                status: "ok",
                sourceAgency: "U.S. International Trade Commission (USITC)",
                sourceUrl: `https://hts.usitc.gov/reststop/search?keyword=${encodeURIComponent(hsDigits.slice(0, 6))}`,
                detail: `Retrieved USITC HTS general duty: ${us.normalRaw || "N/A"}.`,
              },
            },
            note: us.normalRaw
              ? `USITC HTS (${us.htsNo}) general rate: ${us.normalRaw} (verify origin eligibility under Special programs).`
              : "Fetched USITC HTS description.",
          },
        };
      }
    } catch (err) {
      baseResult.stageDiagnostics.tariffLookup = {
        status: "failed",
        sourceAgency: "U.S. International Trade Commission (USITC)",
        sourceUrl: "https://hts.usitc.gov/",
        detail: `USITC API lookup error: ${err.message}`,
      };
      baseResult.note = `USITC API lookup failed (${err.message}); WCO HS description only (rates left NULL / Pending Verification).`;
    }
  } else if (countryNorm === "UK" || countryNorm === "EU") {
    try {
      const result =
        countryNorm === "EU"
          ? await fetchEuTaricTariff(hsDigits, exportCountry, importCountry, originEffective, asOfDate)
          : await fetchUkTradeTariff(hsDigits, exportCountry, importCountry, originEffective, asOfDate);
      if (result) {
        return {
          ok: true,
          validation: hsValidation,
          data: {
            ...baseResult,
            hsCode: result.commodityId || baseResult.hsCode,
            nationalTariffCode: result.commodityId || baseResult.nationalTariffCode,
            hsDescription: result.hsDescription || baseResult.hsDescription,
            matchedCommodities: result.matchedCommodities || [],
            normalDutyPct: result.normalDutyPct,
            preferentialFtaPct: result.preferentialFtaPct,
            dutyCalculationType: result.dutyCalculationType || "Ad Valorem (%)",
            specificDutyAmount: result.specificDutyAmount || 0,
            specificDutyText: result.specificDutyText || "",
            importVatPct: result.importVatPct,
            effectiveFrom: result.effectiveFrom || "",
            effectiveTo: result.effectiveTo || "",
            ftaAgreement: result.ftaAgreement || baseResult.ftaAgreement,
            agreementStatus: result.agreementStatus || baseResult.agreementStatus,
            originRule: result.originRule || baseResult.originRule,
            cooRequirements: result.cooRequirements || baseResult.cooRequirements,
            tariffVersion: result.tariffVersion || baseResult.tariffVersion,
            notificationRef: result.notificationRef || "",
            originMismatch: Boolean(result.originMismatch),
            sourceAgency: countryNorm === "EU" ? "European Commission Access2Markets / EU TARIC" : "UK HMRC Trade Tariff",
            sourceReference: result.sourceReference,
            sourceName: result.sourceName,
            sourceUrl: result.sourceUrl,
            verificationStatus: result.verificationStatus || "Verified",
            apiUsed: result.apiUsed,
            stageDiagnostics: {
              ...defaultStageDiagnostics,
              tariffCodeMapping: {
                status: result.commodityId ? "ok" : "pending",
                hsCode: hsValidation.normalizedHs6,
                nationalTariffCode: result.commodityId || "",
                detail: `Mapped to ${countryNorm === "EU" ? "EU CN/TARIC" : "UK Commodity"} ${result.commodityId}`,
              },
              tariffLookup: {
                status: "ok",
                sourceAgency: countryNorm === "EU" ? "European Commission Access2Markets / EU TARIC" : "UK HMRC Trade Tariff",
                sourceUrl: result.sourceUrl,
                detail: `Retrieved ${result.normalRaw || "N/A"} MFN${result.preferentialFtaPct !== null ? ` / ${result.preferentialFtaPct}% preferential` : ""}.`,
              },
            },
            note: `${countryNorm === "EU" ? "EU TARIC" : "GOV.UK"} CN ${result.commodityId}: Third Country MFN Duty ${result.normalRaw || "N/A"}${
              result.specificDutyText ? ` [${result.dutyCalculationType}]` : ""
            }${
              result.ftaAgreement && !result.ftaAgreement.startsWith("None") && result.preferentialFtaPct !== null
                ? `, Preferential (${result.ftaAgreement}): ${result.preferentialFtaPct}%`
                : ""
            }${result.importVatPct !== null ? `, VAT: ${result.importVatPct}%` : ""}.`,
          },
        };
      }
    } catch (err) {
      baseResult.stageDiagnostics.tariffLookup = {
        status: "failed",
        sourceAgency: countryNorm === "EU" ? "European Commission Access2Markets / EU TARIC" : "UK HMRC Trade Tariff",
        sourceUrl: "",
        detail: `${countryNorm === "EU" ? "EU TARIC" : "GOV.UK"} lookup error: ${err.message}`,
      };
      baseResult.note = `${countryNorm === "EU" ? "EU TARIC" : "GOV.UK"} Tariff API lookup failed (${err.message}); WCO HS description only (rates left NULL / Pending Verification).`;
    }
  }

  // Fallback / optional WTO keyed check
  try {
    const wto = await fetchWtoTariffIfConfigured(hsDigits, importCountry);
    if (wto.configured) {
      baseResult.apiUsed = `${baseResult.apiUsed} + WTO API`;
      baseResult.sourceReference = wto.sourceReference;
      baseResult.note = wto.note;
    } else if (!baseResult.note) {
      if (isIndiaToUae) {
        baseResult.stageDiagnostics.tariffCodeMapping = {
          status: "pending",
          hsCode: hsValidation.normalizedHs6,
          nationalTariffCode: "",
          detail:
            "UAE 8/12-digit GCC tariff code mapping & Annex 2B schedule live API is not exposed publicly by tradestatfta.moec.gov.ae (Apache Superset BI portal / incomplete TLS leaf chain).",
        };
        baseResult.stageDiagnostics.tariffLookup = {
          status: "unavailable",
          sourceAgency: "UAE Ministry of Economy (MOEC)",
          sourceUrl: "https://tradestatfta.moec.gov.ae/",
          detail:
            "tradestatfta.moec.gov.ae does not expose a documented open REST API and IndianTradePortal.in has no public API. Rates remain NULL (Pending Verification). Use UAE MOEC dashboard or Section 3 Annex 2B Excel/CSV import.",
        };
        baseResult.note =
          "WCO HS 2022 description & India-UAE CEPA (Annex 2B) matched. UAE MOEC CEPA Market Access Dashboard (https://tradestatfta.moec.gov.ae/) and IndianTradePortal.in do not offer an open public REST API, so UAE National Tariff Code, MFN Rate, and CEPA Preferential Rate remain NULL (Pending Verification — never defaulted to 0%). Do NOT use India Notification 22/2022-Customs for India->UAE exports. Check tradestatfta.moec.gov.ae or import UAE Annex 2B Excel/CSV in Section 3.";
      } else if (isIndiaImport) {
        baseResult.note = corridor.ftaAgreement
          ? `Matched ${corridor.ftaAgreement} (${corridor.agreementStatus}) for import into India. CBIC/ICEGATE & Indian Trade Portal do not expose a free public unauthenticated REST API — verify BCD/IGST & Preferential Duty % via the Indian source link or Section 3 Excel/CSV upload (rates kept NULL until verified).`
          : `India Customs (CBIC / ICEGATE / Indian Trade Portal) does not expose an open public unauthenticated REST API. WCO HS 2022 description is filled (classification only); check exact Indian BCD, SWS & IGST via Official Source Link (ICEGATE) or import via Section 3 Excel/CSV.`;
      } else {
        baseResult.note = corridor.ftaAgreement
          ? `WCO HS 2022 classification & ${corridor.ftaAgreement} (${corridor.agreementStatus}) matched. Official ${importCanon} customs API is not available publicly — rates left NULL (Pending Verification). Confirm via ${corridor.sourceUrl || "customs portal"} or Excel/CSV import.`
          : baseResult.importCountry
            ? `WCO HS 2022 classification filled for ${baseResult.exportCountry} -> ${baseResult.importCountry}. ${corridor.agreementStatus || "No live public tariff API for this destination; enter verified MFN/FTA Duty % or upload Excel/CSV schedule."}`
            : "WCO HS 2022 description filled (classification only). Enter Export & Import Country to resolve FTA agreement.";
      }
    }
  } catch (err) {
    baseResult.note = `WCO HS 2022 description filled; optional WTO API error (${err.message}).`;
  }

  return {
    ok: true,
    validation: hsValidation,
    data: baseResult,
  };
}

module.exports = {
  parsePercentageFromDutyString,
  parseDutyExpressionDetails,
  calculateStagedPreferentialRate,
  canonicalizeTradeCountry,
  resolveBilateralFtaAgreement,
  fetchUsitcTariff,
  fetchUkTradeTariff,
  fetchEuTaricTariff,
  getConnectorStatus,
  autoFetchOfficialTariff,
};
