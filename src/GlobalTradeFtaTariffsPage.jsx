import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  ShieldCheck,
  Search,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Download,
  Upload,
  Sparkles,
  Calculator,
  // Scale,
} from "lucide-react";
import GlobalTradeSidebarLayout from "./components/GlobalTradeSidebarLayout";
import SearchableCountrySelect from "./components/SearchableCountrySelect";
import SearchableHsCodeSelect from "./components/SearchableHsCodeSelect";
import { clearAdminSession } from "./AdminAuthGuard";
import {
  // assessRulesOfOrigin,
  calculateDetailedLandedCost,
} from "./utils/ftaCalculations";

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const INITIAL_FORM = {
  hsCode: "",
  nationalTariffCode: "",
  hsDescription: "",
  ftaAgreement: "",
  agreementStatus: "",
  exportCountry: "India",
  countryOfOrigin: "India",
  importCountry: "",
  normalDutyPct: "",
  preferentialFtaPct: "",
  dutyCalculationType: "Ad Valorem (%)",
  specificDutyText: "",
  additionalDutiesPct: "",
  importVatPct: "",
  tariffCategory: "",
  effectiveFrom: "",
  effectiveTo: "",
  originRule: "",
  cooRequirements: "",
  sourceReference: "",
  sourceAgency: "",
  sourceName: "",
  sourceUrl: "",
  tariffVersion: "",
  notificationRef: "",
  retrievedDate: "",
  verificationStatus: "Pending Verification",
  currency: "USD",
};

/* const INITIAL_ORIGIN_STATE = {
  ruleType: "CTH + RVC Combined",
  rvcFormula: "Build-Down",
  rvcThresholdPct: "40",
  fobValue: "",
  nonOriginatingCost: "",
  originatingCost: "",
  nonOriginatingHsCodes: "",
  whollyObtained: false,
  cooAvailable: true,
  agreementOperational: true,
}; */

function pickExcelColumn(row, candidates) {
  const keys = Object.keys(row || {});
  for (const cand of candidates) {
    const found = keys.find(
      (k) => k.trim().toLowerCase().replace(/[^a-z0-9]/g, "") === cand
    );
    if (found !== undefined && row[found] !== undefined && row[found] !== null) {
      return String(row[found]).trim();
    }
  }
  return "";
}

/**
 * Global Trade Connect: HSN Code Verification Checker, Official API Auto-Fetch (USA/UK/WCO/WTO),
 * Excel / CSV Bulk Import, and FTA Tariff Schedule Master (dbo.GlobalTradeFtaTariffs).
 */
export default function GlobalTradeFtaTariffsPage() {
  const navigate = useNavigate();

  const [rows, setRows] = useState([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [saving, setSaving] = useState(false);

  // Connector status (Local WCO, USITC, GOV.UK, WTO optional key)
  const [connectors, setConnectors] = useState(null);

  // Auto-fetch state
  const [autoFetching, setAutoFetching] = useState(false);
  const [autoFetchNote, setAutoFetchNote] = useState("");
  const [matchedCommodities, setMatchedCommodities] = useState([]);
  const [hsPrecisionWarning, setHsPrecisionWarning] = useState("");
  const [stageDiagnostics, setStageDiagnostics] = useState(null);
  // const [showAdvancedFields, setShowAdvancedFields] = useState(false);

  // Instant HS Code Checker state
  const [checkHsInput, setCheckHsInput] = useState("");
  const [checkCountryInput, setCheckCountryInput] = useState("");
  const [checkResult, setCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);

  // Excel / CSV bulk upload state
  const [bulkPreviewRows, setBulkPreviewRows] = useState([]);
  const [bulkFileName, setBulkFileName] = useState("");
  const [bulkImporting, setBulkImporting] = useState(false);

  const [form, setForm] = useState(INITIAL_FORM);
  const [manualDirty, setManualDirty] = useState(false);
  const [asOfDate] = useState(TODAY_ISO);

  // #7 Rules of Origin Assessment State (commented out while Rules of Origin panel is hidden)
  // const [showOriginPanel, setShowOriginPanel] = useState(true);
  // const [originInput, setOriginInput] = useState(INITIAL_ORIGIN_STATE);

  // #8 Live FTA Duty & Landed Cost Calculator State
  const [showCalcPanel, setShowCalcPanel] = useState(true);
  const [calcCustomsValue, setCalcCustomsValue] = useState("100000");
  const [calcSpecificDuty, setCalcSpecificDuty] = useState("0");

  const getAuthHeaders = () => {
    const token = localStorage.getItem("admin_token");
    return {
      Authorization: token ? `Bearer ${token}` : "",
    };
  };

  const handleUnauthorized = useCallback(() => {
    clearAdminSession(navigate);
  }, [navigate]);

  const fetchConnectors = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/global-trade-fta-tariffs/connectors", {
        credentials: "include",
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.connectors) setConnectors(json.connectors);
      }
    } catch {
      // Non-critical status bar
    }
  }, []);

  const fetchTariffs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = searchTerm.trim()
        ? `?search=${encodeURIComponent(searchTerm.trim())}`
        : "";
      const res = await fetch(`/api/admin/global-trade-fta-tariffs${qs}`, {
        credentials: "include",
        headers: getAuthHeaders(),
      });
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setTableMissing(Boolean(json.tableMissing));
        setRows(json.data || []);
      }
    } catch (err) {
      console.error("Failed to fetch FTA tariff schedule:", err);
    } finally {
      setLoading(false);
    }
  }, [searchTerm, handleUnauthorized]);

  useEffect(() => {
    fetchConnectors();
  }, [fetchConnectors]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTariffs();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchTariffs]);

  const handleCheckHsCode = async (e) => {
    e.preventDefault();
    if (!checkHsInput.trim()) return;
    setChecking(true);
    try {
      const res = await fetch("/api/admin/global-trade-connect/validate-hsn-fta", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          products: [{ productId: "check", hsCode: checkHsInput.trim() }],
          targetCountries: checkCountryInput.trim()
            ? [checkCountryInput.trim()]
            : [],
          exportCountry: "India",
        }),
      });
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.results)) {
        setCheckResult(json.results[0] || null);
      }
    } catch (err) {
      console.error("Failed to validate HS code:", err);
    } finally {
      setChecking(false);
    }
  };

  const runAutoFetch = useCallback(
    async ({ hsCodeVal, importVal, exportVal, originVal, dateVal, silentOnInvalid = false }) => {
      const cleanHs = String(hsCodeVal || "").replace(/[\s.-]+/g, "").trim();
      if (!cleanHs) {
        if (!silentOnInvalid) {
          await Swal.fire({
            icon: "warning",
            title: "Enter HS Code First",
            text: "Please enter a 6, 8, or 10-digit HS/CN/TARIC Code (and Import Country like Germany, France, USA, UK, or India) to auto-fetch.",
            confirmButtonColor: "#0e7c86",
          });
        }
        return;
      }

      setAutoFetching(true);
      if (!silentOnInvalid) {
        setAutoFetchNote("");
        setHsPrecisionWarning("");
        setStageDiagnostics(null);
      }
      try {
        const params = new URLSearchParams({
          hsCode: cleanHs,
          importCountry: String(importVal || "").trim(),
          exportCountry: String(exportVal || "India").trim(),
          countryOfOrigin: String(originVal || exportVal || "India").trim(),
          asOfDate: String(dateVal || TODAY_ISO).trim(),
        });
        const res = await fetch(
          `/api/admin/global-trade-fta-tariffs/auto-fetch?${params.toString()}`,
          {
            credentials: "include",
            headers: getAuthHeaders(),
          }
        );
        if (res.status === 401 || res.status === 403) {
          handleUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok || !json.success) {
          if (!silentOnInvalid) {
            await Swal.fire({
              icon: "error",
              title: "Invalid HS Code",
              text: json.message || "Could not verify HS Code.",
              confirmButtonColor: "#0e7c86",
            });
          } else {
            setAutoFetchNote(json.message || "Invalid HS Code.");
          }
          return;
        }

        const d = json.data || {};
        setMatchedCommodities(Array.isArray(d.matchedCommodities) ? d.matchedCommodities : []);
        setHsPrecisionWarning(d.hsPrecisionWarning || "");
        setStageDiagnostics(d.stageDiagnostics || null);
        const applyFetchedToForm = () => {
          setForm((prev) => ({
            ...prev,
            hsCode: d.hsCode || prev.hsCode,
            nationalTariffCode: d.nationalTariffCode || "",
            exportCountry: d.exportCountry || prev.exportCountry,
            countryOfOrigin: d.countryOfOrigin || prev.countryOfOrigin || d.exportCountry || "India",
            importCountry: d.importCountry || prev.importCountry,
            hsDescription: d.hsDescription || "",
            ftaAgreement: d.ftaAgreement || "",
            agreementStatus: d.agreementStatus || "",
            normalDutyPct:
              d.normalDutyPct !== null && d.normalDutyPct !== undefined
                ? String(d.normalDutyPct)
                : "0",
            preferentialFtaPct:
              d.preferentialFtaPct !== null && d.preferentialFtaPct !== undefined
                ? String(d.preferentialFtaPct)
                : "0",
            dutyCalculationType: d.dutyCalculationType || "Ad Valorem (%)",
            specificDutyText: d.specificDutyText || "",
            additionalDutiesPct:
              d.additionalDutiesPct !== null && d.additionalDutiesPct !== undefined
                ? String(d.additionalDutiesPct)
                : "",
            importVatPct:
              d.importVatPct !== null && d.importVatPct !== undefined
                ? String(d.importVatPct)
                : "",
            tariffCategory: d.tariffCategory || "",
            effectiveFrom: d.effectiveFrom || "",
            effectiveTo: d.effectiveTo || "",
            originRule: d.originRule || "",
            cooRequirements: d.cooRequirements || "",
            sourceReference: d.sourceReference || "",
            sourceAgency: d.sourceAgency || "",
            sourceName: d.sourceName || "",
            sourceUrl: d.sourceUrl || "",
            tariffVersion: d.tariffVersion || "",
            notificationRef: d.notificationRef || "",
            retrievedDate: d.retrievedDate || new Date().toISOString(),
            verificationStatus: d.verificationStatus || "Pending Verification",
          }));
          if (d.specificDutyAmount !== undefined && d.specificDutyAmount !== null) {
            setCalcSpecificDuty(String(d.specificDutyAmount));
          }
          setManualDirty(false);
          setAutoFetchNote(
            `${d.apiUsed || "API"}${d.note ? ` — ${d.note}` : ""}`
          );
        };

        if (manualDirty && !silentOnInvalid) {
          const confirmRes = await Swal.fire({
            icon: "question",
            title: "Overwrite Manually Edited Values?",
            text: "You manually edited tariff fields. Replace them with the newly fetched official data?",
            showCancelButton: true,
            confirmButtonText: "Apply Fetched Data",
            cancelButtonText: "Keep Manual Edits",
            confirmButtonColor: "#062f63",
          });
          if (!confirmRes.isConfirmed) {
            return;
          }
          applyFetchedToForm();
        } else if (manualDirty && silentOnInvalid) {
          // Do not overwrite manual values silently during debounced typing; just show notice
          setAutoFetchNote(
            `Fetched fresh data (${d.apiUsed || "API"}), but kept your manual edits. Click "Auto-Fetch Official API" to apply.`
          );
        } else {
          applyFetchedToForm();
        }
      } catch {
        if (!silentOnInvalid) {
          await Swal.fire({
            icon: "error",
            title: "Auto-Fetch Error",
            text: "Failed to contact official tariff lookup endpoint.",
            confirmButtonColor: "#0e7c86",
          });
        }
      } finally {
        setAutoFetching(false);
      }
    },
    [handleUnauthorized, manualDirty]
  );

  const handleAutoFetchOfficialApi = () => {
    runAutoFetch({
      hsCodeVal: form.hsCode,
      importVal: form.importCountry,
      exportVal: form.exportCountry,
      originVal: form.countryOfOrigin,
      dateVal: asOfDate,
      silentOnInvalid: false,
    });
  };

  // Automatically fetch description, current tariff, FTA agreement, duties & origin rule when HS + Countries + Date change
  useEffect(() => {
    const cleanHs = form.hsCode.replace(/[\s.-]+/g, "").trim();
    const imp = form.importCountry.trim();
    const exp = form.exportCountry.trim();
    if (
      (cleanHs.length === 6 || cleanHs.length === 8 || cleanHs.length === 10) &&
      /^\d+$/.test(cleanHs) &&
      imp.length >= 2 &&
      exp.length >= 2
    ) {
      const timer = setTimeout(() => {
        runAutoFetch({
          hsCodeVal: cleanHs,
          importVal: imp,
          exportVal: exp,
          originVal: form.countryOfOrigin,
          dateVal: asOfDate,
          silentOnInvalid: true,
        });
      }, 650);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [form.hsCode, form.importCountry, form.exportCountry, form.countryOfOrigin, asOfDate, runAutoFetch]);

  // Live #7 Rules of Origin Assessment (commented out while panel is hidden)
  /* const originAssessment = useMemo(
    () =>
      assessRulesOfOrigin({
        ...originInput,
        productHsCode: form.hsCode,
      }),
    [originInput, form.hsCode]
  ); */

  // Live #8 FTA Duty & Landed Cost Calculator
  const dutyCalculation = useMemo(
    () =>
      calculateDetailedLandedCost({
        customsValue: calcCustomsValue,
        normalDutyPct: form.normalDutyPct,
        preferentialFtaPct: form.preferentialFtaPct,
        additionalDutiesPct: form.additionalDutiesPct,
        importVatPct: form.importVatPct,
        dutyCalculationType: form.dutyCalculationType,
        specificDutyAmount: calcSpecificDuty,
      }),
    [
      calcCustomsValue,
      calcSpecificDuty,
      form.normalDutyPct,
      form.preferentialFtaPct,
      form.additionalDutiesPct,
      form.importVatPct,
      form.dutyCalculationType,
    ]
  );

  const handleSaveTariff = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/global-trade-fta-tariffs", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify(form),
      });
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setForm(INITIAL_FORM);
        setManualDirty(false);
        setAutoFetchNote("");
        setMatchedCommodities([]);
        setHsPrecisionWarning("");
        fetchTariffs();
        await Swal.fire({
          icon: "success",
          title: "FTA Rate Saved",
          text: json.message,
          confirmButtonColor: "#062f63",
        });
      } else {
        await Swal.fire({
          icon: "error",
          title: "Validation Error",
          text: json.message || "Could not save FTA tariff entry.",
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Network Error",
        text: "Failed to reach backend server.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadTemplate = () => {
    const sampleRows = [
      {
        "HS Code": "390410",
        "National Tariff Code": "",
        "HS Description": "Poly(vinyl chloride), not mixed with any other substances",
        "FTA Agreement": "India-UAE CEPA",
        "Export Country": "India",
        "Import Country": "UAE",
        "Normal Duty %": "",
        "Preferential FTA %": "",
        "Staging Category": "",
        "Duty Calculation Type": "Ad Valorem (%)",
        "Additional Duties %": "",
        "Import VAT %": "",
        "Effective From": "2022-05-01",
        "Effective To": "",
        "Origin Rule": "India-UAE CEPA Chapter 3 PSR (verify from Annex 2B / UAE MOEC)",
        "Source Agency": "UAE Ministry of Economy (MOEC)",
        "Source Reference": "India-UAE CEPA Annex 2B — Official Dashboard",
        "Source URL": "https://tradestatfta.moec.gov.ae/",
        Currency: "AED",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "FTA_Tariffs");
    XLSX.writeFile(wb, "Synergy5M_FTA_Tariff_Template.xlsx");
  };

  const handleBulkFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const firstSheet = wb.SheetNames[0];
      const rawJson = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], {
        defval: "",
      });
      const parsed = rawJson.map((r) => ({
        hsCode: pickExcelColumn(r, ["hscode", "hs", "hsncode", "hsn"]),
        nationalTariffCode: pickExcelColumn(r, ["nationaltariffcode", "uaetariffcode", "nationalcode", "cn8", "taric"]),
        hsDescription: pickExcelColumn(r, ["hsdescription", "description", "productdescription"]),
        ftaAgreement: pickExcelColumn(r, ["ftaagreement", "agreement", "fta"]),
        exportCountry:
          pickExcelColumn(r, ["exportcountry", "origin", "fromcountry"]) || "India",
        importCountry: pickExcelColumn(r, ["importcountry", "destination", "tocountry", "country"]),
        normalDutyPct: pickExcelColumn(r, ["normaldutypct", "normalmfnduty", "mfnduty", "normalduty", "mfnrate"]),
        preferentialFtaPct: pickExcelColumn(r, ["preferentialftapct", "preferentialfta", "ftaduty", "ftarate", "preferentialrate"]),
        dutyCalculationType: pickExcelColumn(r, ["dutycalculationtype", "calculationtype"]) || "Ad Valorem (%)",
        additionalDutiesPct: pickExcelColumn(r, ["additionaldutiespct", "additionalduties"]),
        importVatPct: pickExcelColumn(r, ["importvatpct", "importvat", "vat"]),
        tariffCategory: pickExcelColumn(r, ["stagingcategory", "tariffcategory", "category"]),
        effectiveFrom: pickExcelColumn(r, ["effectivefrom"]),
        effectiveTo: pickExcelColumn(r, ["effectiveto"]),
        originRule: pickExcelColumn(r, ["originrule", "rulesoforiginoo", "rulesoforigin", "coo"]),
        sourceAgency: pickExcelColumn(r, ["sourceagency", "agency"]),
        sourceReference: pickExcelColumn(r, ["sourcereference", "officialsourceref", "source"]),
        sourceUrl: pickExcelColumn(r, ["sourceurl", "url"]),
        currency: pickExcelColumn(r, ["currency"]) || "USD",
      }));
      setBulkPreviewRows(parsed);
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Invalid File",
        text: "Could not read Excel or CSV file. Please use .xlsx, .xls, or .csv.",
        confirmButtonColor: "#0e7c86",
      });
    }
  };

  const handleConfirmBulkImport = async () => {
    if (bulkPreviewRows.length === 0) return;
    setBulkImporting(true);
    try {
      const res = await fetch("/api/admin/global-trade-fta-tariffs/bulk-import", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ rows: bulkPreviewRows }),
      });
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setBulkPreviewRows([]);
        setBulkFileName("");
        fetchTariffs();
        await Swal.fire({
          icon: "success",
          title: "Bulk Import Completed",
          text: json.message,
          confirmButtonColor: "#062f63",
        });
      } else {
        const errDetails = Array.isArray(json.errors) && json.errors.length > 0
          ? ` First issue (Row ${json.errors[0].row}): ${json.errors[0].reason}`
          : "";
        await Swal.fire({
          icon: "error",
          title: "Bulk Import Rejected",
          text: `${json.message || "Could not import file."}${errDetails}`,
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Network Error",
        text: "Failed to communicate with backend server.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setBulkImporting(false);
    }
  };

  const handleVerifyTariff = async (row, nextStatus = "Verified") => {
    try {
      const res = await fetch(
        `/api/admin/global-trade-fta-tariffs/${row.TariffId}/verify`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ verificationStatus: nextStatus }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setRows((prev) =>
          prev.map((r) => (r.TariffId === row.TariffId ? json.data || { ...r, VerificationStatus: nextStatus } : r))
        );
      } else {
        await Swal.fire({
          icon: "error",
          title: "Verification Update Failed",
          text: json.message || "Could not verify tariff entry.",
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch (err) {
      console.error("Failed to verify tariff:", err);
    }
  };

  const handleDeleteTariff = async (row) => {
    const confirm = await Swal.fire({
      icon: "warning",
      title: `Delete HS ${row.HsCode} (${row.ImportCountry})?`,
      text: "This removes the saved FTA rate row from dbo.GlobalTradeFtaTariffs.",
      showCancelButton: true,
      confirmButtonColor: "#b91c1c",
      confirmButtonText: "Delete",
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(
        `/api/admin/global-trade-fta-tariffs/${row.TariffId}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: getAuthHeaders(),
        }
      );
      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }
      if (res.ok) {
        setRows((prev) => prev.filter((r) => r.TariffId !== row.TariffId));
      }
    } catch (err) {
      console.error("Failed to delete tariff:", err);
    }
  };

  return (
    <GlobalTradeSidebarLayout
      title="Global Trade Connect — FTA & HSN Master"
      subtitle="Verify HS codes, auto-fetch EU27 (Germany)/UK/USA/WCO & India FTA details, bulk-import Excel/CSV & manage FTA rates"
      activeKey="fta-tariffs"
      onLogout={handleUnauthorized}
      headerActions={
        <button
          type="button"
          onClick={() => navigate("/admin/global-trade-connect")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 14px",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            background: "#ffffff",
            color: "#0f2a47",
            fontWeight: 600,
            fontSize: "13px",
            cursor: "pointer",
          }}
        >
          <ArrowLeft size={15} /> Back to Vendor List
        </button>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        {tableMissing && (
          <div
            style={{
              background: "#fffbeb",
              border: "1px solid #fde68a",
              borderRadius: "10px",
              padding: "12px 16px",
              color: "#92400e",
              fontSize: "13px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <AlertCircle size={16} />
            <span>
              SQL table <code>dbo.GlobalTradeFtaTariffs</code> is not created yet. Run{" "}
              <code>sql/global_trade_fta_tariffs.sql</code> in SSMS / Azure Data Studio to save permanent FTA schedules. HS verification &amp; official API auto-fetch work immediately.
            </span>
          </div>
        )}

        {/* API Connector Status Strip */}
        {connectors && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px",
              alignItems: "center",
              padding: "10px 14px",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              fontSize: "12px",
            }}
          >
            <strong style={{ color: "#062f63" }}>Connected Tariff Sources:</strong>
            <span style={connectorPillStyle(true)}>WCO HS 6,939 Codes</span>
            <span style={connectorPillStyle(connectors.usitcHts?.active)}>
              USITC HTS API (USA)
            </span>
            <span style={connectorPillStyle(connectors.ukTradeTariff?.active)}>
              GOV.UK Tariff API v2 (UK)
            </span>
            <span style={connectorPillStyle(connectors.euTaric?.active ?? true)}>
              EU Access2Markets / TARIC API (EU27)
            </span>
            <span style={connectorPillStyle(false)}>
              India (ICEGATE / Indian Trade Portal Ref)
            </span>
            <span style={connectorPillStyle(connectors.wtoTimeseries?.active)}>
              WTO API ({connectors.wtoTimeseries?.active ? "WTO_API_KEY Active" : "Optional: Set WTO_API_KEY"})
            </span>
          </div>
        )}

        {/* 1. Quick HSN Validation Checker */}
        <section style={cardStyle}>
          <h2 style={headingStyle}>
            <ShieldCheck size={16} color="#0e7c86" /> 1. Check / Verify HS (HSN) Code
          </h2>
          <form
            onSubmit={handleCheckHsCode}
            style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}
          >
            <div style={{ flex: "1 1 200px" }}>
              <label htmlFor="fta-check-hs" style={labelStyle}>
                6 or 8-Digit HS Code or Product Name
              </label>
              <SearchableHsCodeSelect
                id="fta-check-hs"
                value={checkHsInput}
                onChange={setCheckHsInput}
                placeholder="Type HS code or name (e.g. ma, ink, 390410)..."
                inputStyle={inputStyle}
              />
            </div>
            <div style={{ flex: "1 1 200px" }}>
              <label htmlFor="fta-check-country" style={labelStyle}>
                Target Import Country (optional)
              </label>
              <SearchableCountrySelect
                id="fta-check-country"
                value={checkCountryInput}
                onChange={setCheckCountryInput}
                placeholder="Search country (e.g. UAE, Germany, USA)..."
                inputStyle={inputStyle}
              />
            </div>
            <button
              type="submit"
              disabled={checking}
              style={{
                padding: "9px 16px",
                borderRadius: "8px",
                border: "none",
                background: "#062f63",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "13px",
                cursor: checking ? "wait" : "pointer",
              }}
            >
              {checking ? "Checking..." : "Verify HS Code"}
            </button>
          </form>

          {checkResult && (
            <div
              style={{
                marginTop: "12px",
                padding: "12px 14px",
                borderRadius: "8px",
                border: checkResult.validation?.isValid
                  ? "1px solid #a7f3d0"
                  : "1px solid #fecaca",
                background: checkResult.validation?.isValid ? "#ecfdf5" : "#fef2f2",
                fontSize: "13px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontWeight: 700,
                  color: checkResult.validation?.isValid ? "#065f46" : "#991b1b",
                }}
              >
                {checkResult.validation?.isValid ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <AlertCircle size={16} />
                )}
                <span>
                  {checkResult.validation?.isValid
                    ? `Valid HS Code (${checkResult.validation.normalizedHs8 || checkResult.validation.normalizedHs6}${checkResult.validation.normalizedHs8
                      ? ` • WCO 6-digit parent ${checkResult.validation.normalizedHs6}`
                      : ""
                    }) — Ch.${checkResult.validation.chapter}: ${checkResult.validation.hsDescription || checkResult.validation.headingDescription || checkResult.validation.chapterTitle}`
                    : `Invalid HS Code: ${(checkResult.validation?.issues || []).join(" ")}`}
                </span>
              </div>
              {checkResult.matchedTariffs?.length > 0 && (
                <div style={{ marginTop: "8px", color: "#0f2a47", fontSize: "12.5px" }}>
                  <strong>Matched FTA Schedules:</strong>{" "}
                  {checkResult.matchedTariffs
                    .map(
                      (t) =>
                        `${t.FtaAgreement} (${t.ImportCountry}: Normal ${t.NormalDutyPct}% vs FTA ${t.PreferentialFtaPct}%)`
                    )
                    .join(" | ")}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. Add Verified FTA Tariff Schedule + Auto-Fetch Official API */}
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
            <h2 style={{ ...headingStyle, margin: 0 }}>
              <Plus size={16} color="#f45b18" /> 2. Add Verified FTA Tariff Schedule (or Auto-Fetch API)
            </h2>
            <button
              type="button"
              disabled={autoFetching}
              onClick={handleAutoFetchOfficialApi}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 13px",
                borderRadius: "8px",
                border: "1px solid #0e7c86",
                background: "#f0fdfa",
                color: "#0e7c86",
                fontWeight: 700,
                fontSize: "12.5px",
                cursor: autoFetching ? "wait" : "pointer",
              }}
            >
              <Sparkles size={14} />{" "}
              {autoFetching ? "Fetching API..." : "Auto-Fetch Official API (EU27 / UK / USA / India FTA)"}
            </button>
          </div>

          {autoFetchNote && (
            <div
              style={{
                marginBottom: "12px",
                padding: "9px 12px",
                borderRadius: "8px",
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                color: "#062f63",
                fontSize: "12.5px",
              }}
            >
              <strong>API Lookup Result:</strong> {autoFetchNote}
              {hsPrecisionWarning && (
                <div style={{ marginTop: "5px", padding: "5px 8px", borderRadius: "6px", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontWeight: 600 }}>
                  {hsPrecisionWarning}
                </div>
              )}
              {matchedCommodities.length > 1 && (
                <div style={{ marginTop: "8px" }}>
                  <label htmlFor="fta-commodity-match-select" style={{ display: "block", fontSize: "11.5px", fontWeight: 700, color: "#062f63", marginBottom: "4px" }}>
                    Multiple Official Classifications Matched ({matchedCommodities.length}) — Select Exact 8/10-Digit Commodity Code:
                  </label>
                  <select
                    id="fta-commodity-match-select"
                    value={form.hsCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      const picked = matchedCommodities.find((m) => m.code === nextCode);
                      setManualDirty(false);
                      setForm((prev) => ({
                        ...prev,
                        hsCode: nextCode,
                        hsDescription: picked?.description || prev.hsDescription,
                      }));
                      runAutoFetch({
                        hsCodeVal: nextCode,
                        importVal: form.importCountry,
                        exportVal: form.exportCountry,
                        originVal: form.countryOfOrigin,
                        dateVal: asOfDate,
                        silentOnInvalid: false,
                      });
                    }}
                    style={inputStyle}
                  >
                    {matchedCommodities.map((mc) => (
                      <option key={mc.code} value={mc.code}>
                        {mc.code} — {mc.description}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {form.specificDutyText && (
                <div style={{ marginTop: "4px", fontWeight: 700, color: "#9a3412" }}>
                  Specific / Compound Customs Duty Rate: {form.specificDutyText}
                </div>
              )}
              {(form.sourceName || form.verificationStatus || stageDiagnostics) && (
                <div style={{ marginTop: "6px", paddingTop: "6px", borderTop: "1px solid #dbeafe", fontSize: "11.5px", color: "#334155", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  <span><strong>Status:</strong> {form.verificationStatus}</span>
                  {form.agreementStatus && <span>{" "}· <strong>Agreement:</strong> {form.agreementStatus}</span>}
                  {form.sourceAgency && <span>{" "}· <strong>Agency:</strong> {form.sourceAgency}</span>}
                  {form.sourceName && !form.sourceAgency && <span>{" "}· <strong>Source:</strong> {form.sourceName}</span>}
                  {form.tariffVersion && <span>{" "}· <strong>Version:</strong> {form.tariffVersion}</span>}
                  {form.notificationRef && <span>{" "}· <strong>Ref:</strong> {form.notificationRef}</span>}
                  {stageDiagnostics && (
                    <span>
                      {" "}· <strong>Stages:</strong> HS ({stageDiagnostics.hsClassification?.status}), FTA ({stageDiagnostics.agreementMatching?.status}), National Code ({stageDiagnostics.tariffCodeMapping?.status}), Tariff ({stageDiagnostics.tariffLookup?.status}), RoO ({stageDiagnostics.rulesOfOriginLookup?.status})
                    </span>
                  )}
                  {form.retrievedDate && <span>{" "}· <strong>Retrieved:</strong> {String(form.retrievedDate).slice(0, 16).replace("T", " ")} UTC</span>}
                  {form.sourceUrl && (
                    <span>
                      {" "}·{" "}
                      <a href={form.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#0e7c86", fontWeight: 700 }}>
                        Official Source Link
                      </a>
                    </span>
                  )}
                  {(String(form.importCountry || "").trim().toLowerCase() === "india" ||
                    String(form.exportCountry || "").trim().toLowerCase() === "india") && (
                      <>
                        {form.sourceUrl !== "https://indiantradeportal.in/" && (
                          <span>
                            {" "}·{" "}
                            <a href="https://indiantradeportal.in/" target="_blank" rel="noopener noreferrer" style={{ color: "#062f63", fontWeight: 600 }}>
                              Indian Trade Portal
                            </a>
                          </span>
                        )}
                        {String(form.importCountry || "").trim().toLowerCase() === "india" &&
                          form.sourceUrl !== "https://www.icegate.gov.in/Webappl/index.jsp" && (
                          <span>
                            {" "}·{" "}
                            <a href="https://www.icegate.gov.in/Webappl/index.jsp" target="_blank" rel="noopener noreferrer" style={{ color: "#062f63", fontWeight: 600 }}>
                              ICEGATE Duty Calculator
                            </a>
                          </span>
                        )}
                      </>
                    )}
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={handleSaveTariff}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "10px",
              alignItems: "end",
            }}
          >
            <div>
              <label htmlFor="fta-hs-code" style={labelStyle}>HS / CN / TARIC Code (6/8/10 digits) or Name *</label>
              <SearchableHsCodeSelect
                id="fta-hs-code"
                required
                value={form.hsCode}
                onChange={(val) => setForm((f) => ({ ...f, hsCode: val }))}
                onSelectItem={(item) =>
                  setForm((f) => ({
                    ...f,
                    hsCode: item.hsCode,
                    hsDescription: item.description || f.hsDescription,
                  }))
                }
                placeholder="Type name (e.g. ma, ink) or HS code..."
                inputStyle={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-import-country" style={labelStyle}>Import Country *</label>
              <SearchableCountrySelect
                id="fta-import-country"
                required
                value={form.importCountry}
                onChange={(val) => setForm((f) => ({ ...f, importCountry: val }))}
                placeholder="Search country (India, Germany, UAE, USA...)"
                inputStyle={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-hs-desc" style={labelStyle}>HS Description</label>
              <input
                id="fta-hs-desc"
                value={form.hsDescription}
                onChange={(e) => setForm((f) => ({ ...f, hsDescription: e.target.value }))}
                placeholder="Auto-filled or custom..."
                style={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-agreement" style={labelStyle}>FTA Agreement *</label>
              <input
                id="fta-agreement"
                required
                value={form.ftaAgreement}
                onChange={(e) => {
                  setManualDirty(true);
                  setForm((f) => ({ ...f, ftaAgreement: e.target.value }));
                }}
                placeholder="e.g. Bilateral FTA / EU GSP / None"
                style={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-export-country" style={labelStyle}>Export Country</label>
              <SearchableCountrySelect
                id="fta-export-country"
                value={form.exportCountry}
                onChange={(val) => setForm((f) => ({ ...f, exportCountry: val }))}
                placeholder="Search country (India, UAE...)"
                inputStyle={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-normal-pct" style={labelStyle}>
                Current Customs Duty (MFN %) {form.dutyCalculationType === "Ad Valorem (%)" && form.verificationStatus !== "Pending Verification" ? "*" : ""}
              </label>
              <input
                id="fta-normal-pct"
                type="number"
                step="0.01"
                min="0"
                required={form.dutyCalculationType === "Ad Valorem (%)" && form.verificationStatus !== "Pending Verification"}
                value={form.normalDutyPct}
                onChange={(e) => {
                  setManualDirty(true);
                  setForm((f) => ({ ...f, normalDutyPct: e.target.value }));
                }}
                placeholder={form.specificDutyText || "Pending / Enter MFN %"}
                style={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-pref-pct" style={labelStyle}>
                Duty After FTA Applied (%) {form.dutyCalculationType === "Ad Valorem (%)" && form.verificationStatus !== "Pending Verification" ? "*" : ""}
              </label>
              <input
                id="fta-pref-pct"
                type="number"
                step="0.01"
                min="0"
                required={form.dutyCalculationType === "Ad Valorem (%)" && form.verificationStatus !== "Pending Verification"}
                value={form.preferentialFtaPct}
                onChange={(e) => {
                  setManualDirty(true);
                  setForm((f) => ({ ...f, preferentialFtaPct: e.target.value }));
                }}
                placeholder="Pending / Enter FTA %"
                style={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="fta-origin-rule" style={labelStyle}>Rules of Origin</label>
              <input
                id="fta-origin-rule"
                value={form.originRule}
                onChange={(e) => setForm((f) => ({ ...f, originRule: e.target.value }))}
                placeholder="CTH + 40% RVC, CoO required"
                style={inputStyle}
              />
            </div>

            {/* {showAdvancedFields && (
              <>
                <div>
                  <label htmlFor="fta-origin-country" style={labelStyle}>Country of Origin *</label>
                  <SearchableCountrySelect
                    id="fta-origin-country"
                    value={form.countryOfOrigin}
                    onChange={(val) => setForm((f) => ({ ...f, countryOfOrigin: val }))}
                    placeholder="Origin country (e.g. India)"
                    inputStyle={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-agreement-status" style={labelStyle}>Agreement Legal Status</label>
                  <input
                    id="fta-agreement-status"
                    value={form.agreementStatus}
                    onChange={(e) => setForm((f) => ({ ...f, agreementStatus: e.target.value }))}
                    placeholder="In Force / Signed / MFN Applied"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-as-of-date" style={labelStyle}>Expected Import Date</label>
                  <input
                    id="fta-as-of-date"
                    type="date"
                    value={asOfDate}
                    onChange={(e) => setAsOfDate(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-duty-calc-type" style={labelStyle}>Duty Calculation Type</label>
                  <select
                    id="fta-duty-calc-type"
                    value={form.dutyCalculationType}
                    onChange={(e) => setForm((f) => ({ ...f, dutyCalculationType: e.target.value }))}
                    style={inputStyle}
                  >
                    <option value="Ad Valorem (%)">Ad Valorem (%)</option>
                    <option value="Specific (Per Unit)">Specific (Fixed Amount)</option>
                    <option value="Compound">Compound (% + Specific)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fta-addl-pct" style={labelStyle}>Additional Duties (%)</label>
                  <input
                    id="fta-addl-pct"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.additionalDutiesPct}
                    onChange={(e) => setForm((f) => ({ ...f, additionalDutiesPct: e.target.value }))}
                    placeholder="0.00"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-vat-pct" style={labelStyle}>Import VAT / GST (%)</label>
                  <input
                    id="fta-vat-pct"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.importVatPct}
                    onChange={(e) => setForm((f) => ({ ...f, importVatPct: e.target.value }))}
                    placeholder="e.g. 19 or 5"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-category" style={labelStyle}>FTA Tariff Category</label>
                  <select
                    id="fta-category"
                    value={form.tariffCategory}
                    onChange={(e) => setForm((f) => ({ ...f, tariffCategory: e.target.value }))}
                    style={inputStyle}
                  >
                    <option value="">-- Select Category --</option>
                    <option value="Immediate Elimination">Immediate Elimination</option>
                    <option value="Phased Reduction">Phased Reduction</option>
                    <option value="Partial Concession">Partial Concession</option>
                    <option value="Tariff-Rate Quota">Tariff-Rate Quota (TRQ)</option>
                    <option value="Product Excluded">Product Excluded</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fta-eff-from" style={labelStyle}>Effective From</label>
                  <input
                    id="fta-eff-from"
                    type="date"
                    value={form.effectiveFrom}
                    onChange={(e) => setForm((f) => ({ ...f, effectiveFrom: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-eff-to" style={labelStyle}>Effective To</label>
                  <input
                    id="fta-eff-to"
                    type="date"
                    value={form.effectiveTo}
                    onChange={(e) => setForm((f) => ({ ...f, effectiveTo: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-coo-req" style={labelStyle}>Certificate of Origin Requirements</label>
                  <input
                    id="fta-coo-req"
                    value={form.cooRequirements}
                    onChange={(e) => setForm((f) => ({ ...f, cooRequirements: e.target.value }))}
                    placeholder="REX / Form A / Non-Preferential CoO"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-source" style={labelStyle}>Official Source Ref</label>
                  <input
                    id="fta-source"
                    value={form.sourceReference}
                    onChange={(e) => setForm((f) => ({ ...f, sourceReference: e.target.value }))}
                    placeholder="Auto-filled from API / Notification"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-notif-ref" style={labelStyle}>Notification / Tariff Version</label>
                  <input
                    id="fta-notif-ref"
                    value={form.notificationRef}
                    onChange={(e) => setForm((f) => ({ ...f, notificationRef: e.target.value }))}
                    placeholder="e.g. TARIC Measure / DGFT Notif #"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="fta-verification-status" style={labelStyle}>Verification Status</label>
                  <select
                    id="fta-verification-status"
                    value={form.verificationStatus}
                    onChange={(e) => setForm((f) => ({ ...f, verificationStatus: e.target.value }))}
                    style={inputStyle}
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending Verification">Pending Verification</option>
                    <option value="Requires Manual Review">Requires Manual Review</option>
                    <option value="Not Available">Not Available</option>
                    <option value="Expired">Expired</option>
                  </select>
                </div>
              </>
            )} */}

            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <button
                type="submit"
                disabled={saving}
                style={{
                  flex: 1,
                  padding: "9px 14px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#f45b18",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: "13px",
                  cursor: saving ? "wait" : "pointer",
                }}
              >
                {saving ? "Saving..." : "Save FTA Rate"}
              </button>
              {/* <button
                type="button"
                onClick={() => setShowAdvancedFields((v) => !v)}
                style={{
                  padding: "9px 11px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  color: "#334155",
                  fontWeight: 600,
                  fontSize: "12px",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {showAdvancedFields ? "Hide Extra" : "+ More Fields"}
              </button> */}
            </div>
          </form>

          {/* Integrated #7 Rules of Origin & #8 Live Duty Calculator Panels */}
          <div
            style={{
              marginTop: "16px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "14px",
            }}
          >
            {/* #7 Rules of Origin Assessment */}
            {/* <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "12px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#062f63", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Scale size={15} color="#0e7c86" /> Rules of Origin Eligibility Check
                </div>
                <button
                  type="button"
                  onClick={() => setShowOriginPanel((v) => !v)}
                  style={{ fontSize: "11.5px", color: "#0e7c86", fontWeight: 700, background: "transparent", border: "none", cursor: "pointer" }}
                >
                  {showOriginPanel ? "Hide" : "Show"}
                </button>
              </div>

              {showOriginPanel && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                    <div>
                      <label htmlFor="roo-rule-type" style={subLabelStyle}>Origin Rule Criterion</label>
                      <select
                        id="roo-rule-type"
                        value={originInput.ruleType}
                        onChange={(e) => setOriginInput((o) => ({ ...o, ruleType: e.target.value }))}
                        style={inputStyle}
                      >
                        <option value="CTH + RVC Combined">CTH + RVC Combined</option>
                        <option value="Regional Value Content (RVC %)">Regional Value Content (RVC %)</option>
                        <option value="Change in Tariff Heading (CTH)">Change in Tariff Heading (CTH)</option>
                        <option value="Change in Subheading (CTSH)">Change in Subheading (CTSH)</option>
                        <option value="Wholly Obtained (WO)">Wholly Obtained (WO)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="roo-formula" style={subLabelStyle}>RVC Formula &amp; Min %</label>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <select
                          aria-label="RVC Formula"
                          value={originInput.rvcFormula}
                          onChange={(e) => setOriginInput((o) => ({ ...o, rvcFormula: e.target.value }))}
                          style={{ ...inputStyle, flex: 1 }}
                        >
                          <option value="Build-Down">Build-Down</option>
                          <option value="Build-Up">Build-Up</option>
                        </select>
                        <input
                          type="number"
                          aria-label="RVC Threshold %"
                          value={originInput.rvcThresholdPct}
                          onChange={(e) => setOriginInput((o) => ({ ...o, rvcThresholdPct: e.target.value }))}
                          style={{ ...inputStyle, width: "62px" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="roo-fob" style={subLabelStyle}>Product FOB Value</label>
                      <input
                        id="roo-fob"
                        type="number"
                        min="0"
                        value={originInput.fobValue}
                        onChange={(e) => setOriginInput((o) => ({ ...o, fobValue: e.target.value }))}
                        placeholder="e.g. 1000"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label htmlFor="roo-non-orig-cost" style={subLabelStyle}>
                        {originInput.rvcFormula === "Build-Up" ? "Originating + Mfg Cost" : "Non-Originating Material Cost"}
                      </label>
                      <input
                        id="roo-non-orig-cost"
                        type="number"
                        min="0"
                        value={originInput.rvcFormula === "Build-Up" ? originInput.originatingCost : originInput.nonOriginatingCost}
                        onChange={(e) =>
                          setOriginInput((o) =>
                            o.rvcFormula === "Build-Up"
                              ? { ...o, originatingCost: e.target.value }
                              : { ...o, nonOriginatingCost: e.target.value }
                          )
                        }
                        placeholder="e.g. 350"
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="roo-input-hs" style={subLabelStyle}>Non-Originating Input HS Code(s) (comma-separated)</label>
                    <input
                      id="roo-input-hs"
                      type="text"
                      value={originInput.nonOriginatingHsCodes}
                      onChange={(e) => setOriginInput((o) => ({ ...o, nonOriginatingHsCodes: e.target.value }))}
                      placeholder="e.g. 271019, 290321"
                      style={inputStyle}
                    />
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "12px", color: "#334155" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={originInput.whollyObtained}
                        onChange={(e) => setOriginInput((o) => ({ ...o, whollyObtained: e.target.checked }))}
                      />
                      <span>Wholly Obtained</span>
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={originInput.cooAvailable}
                        onChange={(e) => setOriginInput((o) => ({ ...o, cooAvailable: e.target.checked }))}
                      />
                      <span>CoO Available</span>
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={originInput.agreementOperational}
                        onChange={(e) => setOriginInput((o) => ({ ...o, agreementOperational: e.target.checked }))}
                      />
                      <span>Agreement Operational</span>
                    </label>
                  </div>

                  <div
                    style={{
                      padding: "9px 11px",
                      borderRadius: "8px",
                      fontSize: "12px",
                      background:
                        originAssessment.outcome === "Likely Eligible"
                          ? "#ecfdf5"
                          : originAssessment.outcome === "Not Eligible"
                            ? "#fef2f2"
                            : "#fffbeb",
                      border:
                        originAssessment.outcome === "Likely Eligible"
                          ? "1px solid #a7f3d0"
                          : originAssessment.outcome === "Not Eligible"
                            ? "1px solid #fecaca"
                            : "1px solid #fde68a",
                      color:
                        originAssessment.outcome === "Likely Eligible"
                          ? "#065f46"
                          : originAssessment.outcome === "Not Eligible"
                            ? "#991b1b"
                            : "#92400e",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <strong>
                        Origin Result: {originAssessment.outcome}
                        {originAssessment.rvcPct !== null ? ` (RVC: ${originAssessment.rvcPct}%)` : ""}
                      </strong>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            originRule: `${originInput.ruleType}${originAssessment.rvcPct !== null ? ` (RVC ${originAssessment.rvcPct}%)` : ""} — ${originAssessment.outcome}`,
                          }))
                        }
                        style={{
                          padding: "3px 8px",
                          borderRadius: "6px",
                          border: "1px solid #062f63",
                          background: "#ffffff",
                          color: "#062f63",
                          fontSize: "11px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Use in Form
                      </button>
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      {originAssessment.reasons.join(" ")}
                    </div>
                  </div>
                </div>
              )}
            </div> */}

            {/* #8 Live FTA Duty & Landed Cost Calculator */}
            <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "12px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#062f63", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Calculator size={15} color="#f45b18" /> FTA Duty Savings &amp; Landed Cost Calculator
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalcPanel((v) => !v)}
                  style={{ fontSize: "11.5px", color: "#0e7c86", fontWeight: 700, background: "transparent", border: "none", cursor: "pointer" }}
                >
                  {showCalcPanel ? "Hide" : "Show"}
                </button>
              </div>

              {showCalcPanel && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                    <div>
                      <label htmlFor="calc-customs-val" style={subLabelStyle}>Customs / CIF Value ({form.currency})</label>
                      <input
                        id="calc-customs-val"
                        type="number"
                        min="0"
                        value={calcCustomsValue}
                        onChange={(e) => setCalcCustomsValue(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label htmlFor="calc-currency" style={subLabelStyle}>Currency</label>
                      <select
                        id="calc-currency"
                        value={form.currency}
                        onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                        style={inputStyle}
                      >
                        <option value="USD">USD</option>
                        <option value="INR">INR</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="AED">AED</option>
                      </select>
                    </div>
                  </div>

                  {String(form.dutyCalculationType || "").toLowerCase() !== "ad valorem (%)" && (
                    <div>
                      <label htmlFor="calc-specific-amt" style={subLabelStyle}>Fixed Specific Duty Amount ({form.currency})</label>
                      <input
                        id="calc-specific-amt"
                        type="number"
                        min="0"
                        value={calcSpecificDuty}
                        onChange={(e) => setCalcSpecificDuty(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  )}

                  {!dutyCalculation.hasCalculated ? (
                    <div style={{ padding: "10px", background: "#ffffff", borderRadius: "8px", border: "1px dashed #cbd5e1", fontSize: "12px", color: "#64748b" }}>
                      Enter or auto-fetch <strong>Normal MFN Duty %</strong> and <strong>Preferential FTA Duty %</strong> alongside Customs Value to calculate potential duty savings.
                    </div>
                  ) : (
                    <div style={{ background: "#ffffff", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "10px 12px", fontSize: "12.5px", display: "flex", flexDirection: "column", gap: "5px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "#475569" }}>Normal Customs Duty ({form.normalDutyPct}%):</span>
                        <strong>{form.currency} {dutyCalculation.normalCustomsDuty.toLocaleString("en-IN")}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "#475569" }}>Preferential FTA Duty ({form.preferentialFtaPct}%):</span>
                        <strong style={{ color: "#0e7c86" }}>{form.currency} {dutyCalculation.preferentialFtaDuty.toLocaleString("en-IN")}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", background: "#ecfdf5", padding: "4px 7px", borderRadius: "6px", color: "#065f46" }}>
                        <strong>Potential Customs Duty Savings:</strong>
                        <strong>{form.currency} {dutyCalculation.potentialDutySavings.toLocaleString("en-IN")}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}>
                        <span style={{ color: "#64748b" }}>Additional Duties ({form.additionalDutiesPct || 0}%):</span>
                        <span>{form.currency} {dutyCalculation.additionalDuties.toLocaleString("en-IN")}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}>
                        <span style={{ color: "#64748b" }}>Import VAT/GST ({form.importVatPct || 0}% — MFN vs FTA):</span>
                        <span>
                          {form.currency} {dutyCalculation.importVatWithoutFta.toLocaleString("en-IN")} &rarr; {form.currency} {dutyCalculation.importVatWithFta.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "5px", display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#062f63" }}>
                        <span>Total Estimated Landed Cost (Without &rarr; With FTA):</span>
                        <span>
                          {form.currency} {dutyCalculation.totalLandedCostWithoutFta.toLocaleString("en-IN")} &rarr; {form.currency} {dutyCalculation.totalLandedCostWithFta.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>
                        Indicative estimate only; subject to Rules of Origin eligibility &amp; official customs assessment.
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. Excel / CSV Bulk Upload */}
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
            <h2 style={{ ...headingStyle, margin: 0 }}>
              <Upload size={16} color="#062f63" /> 3. Excel / CSV Bulk Upload (For UAE CEPA, Australia ECTA, ASEAN, etc.)
            </h2>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 12px",
                borderRadius: "7px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                color: "#0f2a47",
                fontWeight: 600,
                fontSize: "12.5px",
                cursor: "pointer",
              }}
            >
              <Download size={14} /> Download Template (.xlsx)
            </button>
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px dashed #0e7c86",
                background: "#f0fdfa",
                color: "#0e7c86",
                fontWeight: 700,
                fontSize: "12.5px",
                cursor: "pointer",
              }}
            >
              <Upload size={14} />
              <span>{bulkFileName ? `Selected: ${bulkFileName}` : "Upload .xlsx / .csv Schedule"}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleBulkFileChange}
                style={{ display: "none" }}
              />
            </label>

            {bulkPreviewRows.length > 0 && (
              <button
                type="button"
                disabled={bulkImporting}
                onClick={handleConfirmBulkImport}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#062f63",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: "12.5px",
                  cursor: bulkImporting ? "wait" : "pointer",
                }}
              >
                {bulkImporting
                  ? "Importing..."
                  : `Import ${bulkPreviewRows.length} Row(s) into DB`}
              </button>
            )}
          </div>

          {bulkPreviewRows.length > 0 && (
            <div style={{ marginTop: "10px", fontSize: "12px", color: "#334155", overflowX: "auto" }}>
              <strong>Preview (first {Math.min(5, bulkPreviewRows.length)} of {bulkPreviewRows.length} rows):</strong>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "6px" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={thStyle}>HS Code</th>
                    <th style={thStyle}>FTA Agreement</th>
                    <th style={thStyle}>Corridor</th>
                    <th style={thStyle}>Normal %</th>
                    <th style={thStyle}>FTA %</th>
                  </tr>
                </thead>
                <tbody>
                  {bulkPreviewRows.slice(0, 5).map((pr, idx) => (
                    <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={tdStyle}>{pr.hsCode || "-"}</td>
                      <td style={tdStyle}>{pr.ftaAgreement || "-"}</td>
                      <td style={tdStyle}>{pr.exportCountry} &rarr; {pr.importCountry || "-"}</td>
                      <td style={tdStyle}>{pr.normalDutyPct}</td>
                      <td style={tdStyle}>{pr.preferentialFtaPct}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. Saved FTA Tariffs Table */}
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
            <h2 style={{ ...headingStyle, margin: 0 }}>
              4. Saved FTA Tariff Master ({rows.length})
            </h2>
            <div style={{ position: "relative", minWidth: "240px" }}>
              <Search
                size={14}
                color="#64748b"
                style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search HS code, country, FTA..."
                style={{ ...inputStyle, paddingLeft: "30px" }}
              />
            </div>
          </div>

          {loading ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
              Loading FTA tariffs...
            </div>
          ) : rows.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", color: "#64748b", fontSize: "13px", background: "#f8fafc", borderRadius: "8px" }}>
              No saved FTA tariff records found.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#475569" }}>
                    <th style={thStyle}>HS Code</th>
                    <th style={thStyle}>Description</th>
                    <th style={thStyle}>FTA Agreement</th>
                    <th style={thStyle}>Corridor</th>
                    <th style={thStyle}>Normal %</th>
                    <th style={thStyle}>FTA %</th>
                    <th style={thStyle}>VAT / Addl %</th>
                    <th style={thStyle}>Effective Dates</th>
                    <th style={thStyle}>Status</th>
                    <th style={thStyle}>Origin Rule</th>
                    <th style={thStyle}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.TariffId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ ...tdStyle, fontFamily: "monospace", fontWeight: 700, color: "#062f63" }}>
                        {r.HsCode}
                      </td>
                      <td style={tdStyle}>{r.HsDescription || "-"}</td>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>{r.FtaAgreement}</td>
                      <td style={tdStyle}>
                        {r.ExportCountry} &rarr; {r.ImportCountry}
                        {r.CountryOfOrigin && r.CountryOfOrigin !== r.ExportCountry ? (
                          <div style={{ fontSize: "11px", color: "#9a3412", fontWeight: 600 }}>
                            Origin: {r.CountryOfOrigin}
                          </div>
                        ) : null}
                      </td>
                      <td style={tdStyle}>
                        {r.NormalDutyPct !== null && r.NormalDutyPct !== undefined
                          ? `${Number(r.NormalDutyPct).toFixed(2)}%`
                          : r.SpecificDutyText || "Pending"}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 700, color: "#0e7c86" }}>
                        {r.PreferentialFtaPct !== null && r.PreferentialFtaPct !== undefined
                          ? `${Number(r.PreferentialFtaPct).toFixed(2)}%`
                          : "Pending"}
                        {r.TariffCategory ? (
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 500 }}>
                            {r.TariffCategory}
                          </div>
                        ) : null}
                      </td>
                      <td style={tdStyle}>
                        {r.ImportVatPct !== undefined && r.ImportVatPct !== null ? `${Number(r.ImportVatPct).toFixed(1)}% VAT` : "-"}
                        {r.AdditionalDutiesPct ? ` + ${Number(r.AdditionalDutiesPct).toFixed(1)}%` : ""}
                      </td>
                      <td style={tdStyle}>
                        {r.EffectiveFrom ? String(r.EffectiveFrom).slice(0, 10) : "-"}
                        {r.EffectiveTo ? ` to ${String(r.EffectiveTo).slice(0, 10)}` : ""}
                      </td>
                      <td style={tdStyle}>
                        <span style={connectorPillStyle(r.VerificationStatus === "Verified")}>
                          {r.VerificationStatus || "Pending Verification"}
                        </span>
                        {r.ApprovedBy ? (
                          <div style={{ fontSize: "10.5px", color: "#475569", marginTop: "2px" }}>
                            Approved: {r.ApprovedBy}
                          </div>
                        ) : null}
                      </td>
                      <td style={tdStyle}>{r.OriginRule || "-"}</td>
                      <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                        {r.VerificationStatus !== "Verified" && (
                          <button
                            type="button"
                            onClick={() => handleVerifyTariff(r, "Verified")}
                            aria-label={`Verify tariff ${r.HsCode}`}
                            title="Approve & Verify Tariff"
                            style={{
                              border: "1px solid #a7f3d0",
                              background: "#ecfdf5",
                              color: "#065f46",
                              borderRadius: "6px",
                              padding: "5px 8px",
                              cursor: "pointer",
                              marginRight: "6px",
                            }}
                          >
                            <CheckCircle2 size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteTariff(r)}
                          aria-label={`Delete tariff ${r.HsCode}`}
                          style={{
                            border: "1px solid #fecaca",
                            background: "#fef2f2",
                            color: "#b91c1c",
                            borderRadius: "6px",
                            padding: "5px 8px",
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </GlobalTradeSidebarLayout>
  );
}

const connectorPillStyle = (active) => ({
  padding: "3px 9px",
  borderRadius: "999px",
  fontWeight: 700,
  fontSize: "11px",
  background: active ? "#ecfdf5" : "#f1f5f9",
  color: active ? "#065f46" : "#64748b",
  border: active ? "1px solid #a7f3d0" : "1px solid #cbd5e1",
});

const cardStyle = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: "12px",
  padding: "16px 20px",
  boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
};

const headingStyle = {
  margin: "0 0 12px",
  fontSize: "14px",
  fontWeight: 700,
  color: "#062f63",
  display: "flex",
  alignItems: "center",
  gap: "7px",
};

const labelStyle = {
  display: "block",
  fontSize: "11.5px",
  fontWeight: 700,
  color: "#475569",
  marginBottom: "4px",
};

const subLabelStyle = {
  display: "block",
  fontSize: "11px",
  fontWeight: 600,
  color: "#475569",
  marginBottom: "3px",
};

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  borderRadius: "7px",
  border: "1px solid #cbd5e1",
  fontSize: "12.5px",
  background: "#ffffff",
};

const thStyle = { padding: "9px 10px", fontWeight: 700, whiteSpace: "nowrap" };
const tdStyle = { padding: "9px 10px", color: "#1e293b", verticalAlign: "top" };
