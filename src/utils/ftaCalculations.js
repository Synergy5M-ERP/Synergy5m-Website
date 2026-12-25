/**
 * Pure JavaScript FTA Rules of Origin eligibility evaluator & Detailed Customs / Landed Cost Calculator.
 * Shared across Node backend and React frontend without Node fs/path dependencies.
 */

function normalizeHsDigitsPure(value) {
  return String(value || "").replace(/[\s.-]+/g, "").trim();
}

/**
 * Assesses product eligibility under Rules of Origin (WO, CTH, CTSH, RVC Build-Down/Build-Up, CTH+RVC).
 * Distinguishes numeric assessment from guaranteed customs eligibility.
 */
function assessRulesOfOrigin({
  ruleType = "CTH + RVC Combined",
  rvcFormula = "Build-Down",
  rvcThresholdPct = 40,
  productHsCode = "",
  fobValue = "",
  nonOriginatingCost = "",
  originatingCost = "",
  nonOriginatingHsCodes = "",
  whollyObtained = false,
  cooAvailable = false,
  agreementOperational = true,
} = {}) {
  const reasons = [];
  const fob = Number(fobValue);
  const nonOrig = nonOriginatingCost === "" || nonOriginatingCost === null ? 0 : Number(nonOriginatingCost);
  const orig = originatingCost === "" || originatingCost === null ? 0 : Number(originatingCost);
  const threshold = Number(rvcThresholdPct);
  const prodHs6 = normalizeHsDigitsPure(productHsCode).slice(0, 6);
  const prodHs4 = prodHs6.slice(0, 4);

  const inputHsList = String(nonOriginatingHsCodes || "")
    .split(/[,;\s]+/)
    .map((c) => normalizeHsDigitsPure(c))
    .filter(Boolean);

  let rvcPct = null;
  if (Number.isFinite(fob) && fob > 0) {
    if (rvcFormula === "Build-Up") {
      rvcPct = Number(((Math.max(0, orig) / fob) * 100).toFixed(2));
    } else {
      rvcPct = Number((((fob - Math.max(0, nonOrig)) / fob) * 100).toFixed(2));
    }
  }

  let cthPassed = null;
  let ctshPassed = null;
  if (prodHs4 && inputHsList.length > 0) {
    cthPassed = inputHsList.every((c) => c.slice(0, 4) !== prodHs4);
    ctshPassed = inputHsList.every((c) => c.slice(0, 6) !== prodHs6);
  }

  if (!agreementOperational) {
    reasons.push("Selected FTA agreement is not marked In Force / operational.");
  }

  let eligible = false;
  let needsMoreInfo = false;

  if (ruleType === "Wholly Obtained (WO)") {
    if (whollyObtained) {
      eligible = true;
      reasons.push("Declared wholly obtained / produced completely in the exporting partner country.");
    } else {
      reasons.push("Not declared as Wholly Obtained (WO).");
    }
  } else if (ruleType === "Change in Tariff Heading (CTH)") {
    if (cthPassed === null) {
      needsMoreInfo = true;
      reasons.push("Enter product HS Code and non-originating material HS Code(s) to verify 4-digit CTH shift.");
    } else if (cthPassed) {
      eligible = true;
      reasons.push(`All non-originating materials shift at 4-digit heading level (heading != ${prodHs4}).`);
    } else {
      reasons.push(`One or more non-originating inputs share heading ${prodHs4} — CTH failed.`);
    }
  } else if (ruleType === "Change in Subheading (CTSH)") {
    if (ctshPassed === null) {
      needsMoreInfo = true;
      reasons.push("Enter product HS Code and non-originating material HS Code(s) to verify 6-digit CTSH shift.");
    } else if (ctshPassed) {
      eligible = true;
      reasons.push(`All non-originating materials shift at 6-digit subheading level (!= ${prodHs6}).`);
    } else {
      reasons.push(`One or more non-originating inputs share subheading ${prodHs6} — CTSH failed.`);
    }
  } else if (ruleType === "Regional Value Content (RVC %)") {
    if (rvcPct === null || !Number.isFinite(threshold)) {
      needsMoreInfo = true;
      reasons.push("Enter FOB Value and material cost to calculate Regional Value Content (%).");
    } else if (rvcPct >= threshold) {
      eligible = true;
      reasons.push(`Calculated RVC (${rvcPct}% via ${rvcFormula}) meets the ${threshold}% threshold.`);
    } else {
      reasons.push(`Calculated RVC (${rvcPct}% via ${rvcFormula}) is below the required ${threshold}% threshold.`);
    }
  } else {
    if (rvcPct === null || cthPassed === null || !Number.isFinite(threshold)) {
      needsMoreInfo = true;
      reasons.push("Enter FOB Value, Non-Originating cost, and input HS Code(s) to evaluate CTH + RVC.");
    } else {
      const rvcOk = rvcPct >= threshold;
      if (cthPassed) reasons.push(`CTH check passed (inputs != heading ${prodHs4}).`);
      else reasons.push(`CTH check failed (input shares heading ${prodHs4}).`);

      if (rvcOk) reasons.push(`RVC check passed (${rvcPct}% >= ${threshold}%).`);
      else reasons.push(`RVC check failed (${rvcPct}% < ${threshold}%).`);

      eligible = cthPassed && rvcOk;
    }
  }

  if (eligible && !cooAvailable) {
    reasons.push("Preferential claim requires a valid Certificate of Origin (CoO / REX declaration).");
  }

  let outcome = "Not Eligible";
  if (needsMoreInfo) outcome = "Additional Information Required";
  else if (!agreementOperational) outcome = "Manual Review Required";
  else if (eligible) outcome = cooAvailable ? "Likely Eligible" : "Manual Review Required";

  return {
    outcome,
    rvcPct,
    cthPassed,
    ctshPassed,
    reasons,
  };
}

/**
 * Computes Normal Duty, Preferential FTA Duty, Duty Savings, Additional Duties, Separate Import VAT/GST,
 * and Total Estimated Landed Cost / Tax Burden.
 */
function calculateDetailedLandedCost({
  customsValue,
  normalDutyPct,
  preferentialFtaPct,
  additionalDutiesPct = 0,
  importVatPct = 0,
  dutyCalculationType = "Ad Valorem (%)",
  specificDutyAmount = 0,
} = {}) {
  const val = Number(customsValue);
  const normPct =
    normalDutyPct === "" || normalDutyPct === null || normalDutyPct === undefined
      ? NaN
      : Number(normalDutyPct);
  const ftaPct =
    preferentialFtaPct === "" || preferentialFtaPct === null || preferentialFtaPct === undefined
      ? NaN
      : Number(preferentialFtaPct);
  const addPct = Number(additionalDutiesPct || 0);
  const vatPct = Number(importVatPct || 0);
  const specAmt = Number(specificDutyAmount || 0);

  if (!Number.isFinite(val) || val <= 0 || !Number.isFinite(normPct) || !Number.isFinite(ftaPct)) {
    return { hasCalculated: false };
  }

  const baseNorm = (val * normPct) / 100;
  const baseFta = (val * ftaPct) / 100;
  const isSpecific = String(dutyCalculationType || "").toLowerCase().includes("specific");
  const isCompound = String(dutyCalculationType || "").toLowerCase().includes("compound");

  const normalCustomsDuty = Number(
    (isSpecific ? specAmt : isCompound ? baseNorm + specAmt : baseNorm).toFixed(2)
  );
  const preferentialFtaDuty = Number(
    (isSpecific ? (ftaPct === 0 ? 0 : specAmt) : isCompound ? baseFta + (ftaPct === 0 ? 0 : specAmt) : baseFta).toFixed(2)
  );
  const potentialDutySavings = Number((normalCustomsDuty - preferentialFtaDuty).toFixed(2));
  const additionalDuties = Number(((val * (Number.isFinite(addPct) && addPct >= 0 ? addPct : 0)) / 100).toFixed(2));

  const safeVatPct = Number.isFinite(vatPct) && vatPct >= 0 ? vatPct : 0;
  const importVatWithoutFta = Number((((val + normalCustomsDuty + additionalDuties) * safeVatPct) / 100).toFixed(2));
  const importVatWithFta = Number((((val + preferentialFtaDuty + additionalDuties) * safeVatPct) / 100).toFixed(2));

  const totalTaxesWithoutFta = Number((normalCustomsDuty + additionalDuties + importVatWithoutFta).toFixed(2));
  const totalTaxesWithFta = Number((preferentialFtaDuty + additionalDuties + importVatWithFta).toFixed(2));
  const totalLandedCostWithoutFta = Number((val + totalTaxesWithoutFta).toFixed(2));
  const totalLandedCostWithFta = Number((val + totalTaxesWithFta).toFixed(2));
  const totalSavingsIncludingVat = Number((totalTaxesWithoutFta - totalTaxesWithFta).toFixed(2));

  return {
    hasCalculated: true,
    normalCustomsDuty,
    preferentialFtaDuty,
    potentialDutySavings,
    additionalDuties,
    importVatWithoutFta,
    importVatWithFta,
    totalTaxesWithoutFta,
    totalTaxesWithFta,
    totalLandedCostWithoutFta,
    totalLandedCostWithFta,
    totalSavingsIncludingVat,
  };
}

module.exports = {
  assessRulesOfOrigin,
  calculateDetailedLandedCost,
};
