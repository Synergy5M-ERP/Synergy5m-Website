import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  Building2,
  Globe2,
  Package,
  Send,
  Search,
  Mail,
  CheckSquare,
  Square,
} from "lucide-react";
import GlobalTradeSidebarLayout from "./components/GlobalTradeSidebarLayout";
import { clearAdminSession } from "./AdminAuthGuard";

/**
 * Dedicated two-column Global Trade Connect Send Enquiry page:
 * Left side for Indian counterparties, Right side for International / FTA counterparties,
 * each with its own Send Email button. Works both for a specific registration (:id)
 * and when opened directly from the Global Trade sidebar ("Send Enquiry").
 */
export default function GlobalTradeSendProductPage() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();

  const [vendorList, setVendorList] = useState([]);
  const [activeId, setActiveId] = useState(routeId ? String(routeId) : "");

  const [loading, setLoading] = useState(true);
  const [registration, setRegistration] = useState(null);
  const [products, setProducts] = useState([]);
  const [enteredCountries, setEnteredCountries] = useState([]);

  const [indianRecipients, setIndianRecipients] = useState([]);
  const [internationalRecipients, setInternationalRecipients] = useState([]);

  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [customNote, setCustomNote] = useState("");
  const [shareContactDetails, setShareContactDetails] = useState(false);

  // HSN Validation & FTA Duty Calculation State
  const [hsnResults, setHsnResults] = useState({});
  const [ftaInputs, setFtaInputs] = useState({});

  // Left side: Indian counterparties
  const [indiaSearch, setIndiaSearch] = useState("");
  const [selectedIndiaKeys, setSelectedIndiaKeys] = useState([]);
  const [additionalIndiaEmails, setAdditionalIndiaEmails] = useState("");
  const [sendingIndia, setSendingIndia] = useState(false);

  // Right side: International / FTA counterparties
  const [intlSearch, setIntlSearch] = useState("");
  const [intlMode, setIntlMode] = useState("entered"); // "entered" | "all"
  const [selectedIntlKeys, setSelectedIntlKeys] = useState([]);
  const [additionalIntlEmails, setAdditionalIntlEmails] = useState("");
  const [sendingIntl, setSendingIntl] = useState(false);

  const getAuthHeaders = () => {
    const token = localStorage.getItem("admin_token");
    return {
      Authorization: token ? `Bearer ${token}` : "",
    };
  };

  const handleUnauthorized = useCallback(() => {
    clearAdminSession(navigate);
  }, [navigate]);

  useEffect(() => {
    if (routeId) {
      setActiveId(String(routeId));
    }
  }, [routeId]);

  // Load vendor list for selector (useful when opened directly from sidebar "Send Enquiry")
  useEffect(() => {
    let ignore = false;
    const loadVendorDirectory = async () => {
      try {
        const res = await fetch(
          "/api/admin/global-trade-registrations?page=1&limit=100&status=All",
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
        if (!ignore && res.ok && json.success && Array.isArray(json.data)) {
          setVendorList(json.data);
          if (!routeId && json.data.length > 0) {
            setActiveId((prev) => prev || String(json.data[0].RegistrationId));
          } else if (!routeId && json.data.length === 0) {
            setLoading(false);
          }
        } else if (!ignore && !routeId) {
          setLoading(false);
        }
      } catch (err) {
        console.error("Failed to fetch Global Trade vendor list:", err);
        if (!ignore && !routeId) setLoading(false);
      }
    };
    loadVendorDirectory();
    return () => {
      ignore = true;
    };
  }, [routeId, handleUnauthorized]);

  const loadData = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    try {
      const [detailRes, matchRes] = await Promise.all([
        fetch(`/api/admin/global-trade-registrations/${activeId}`, {
          credentials: "include",
          headers: getAuthHeaders(),
        }),
        fetch(`/api/admin/global-trade-registrations/${activeId}/matching-sellers`, {
          credentials: "include",
          headers: getAuthHeaders(),
        }),
      ]);

      if (
        detailRes.status === 401 ||
        detailRes.status === 403 ||
        matchRes.status === 401 ||
        matchRes.status === 403
      ) {
        handleUnauthorized();
        return;
      }

      const detailJson = await detailRes.json();
      const matchJson = await matchRes.json();

      if (detailRes.ok && detailJson.success && detailJson.data) {
        const reg = detailJson.data.registration || null;
        const prods = detailJson.data.products || [];
        setRegistration(reg);
        setProducts(prods);
        setSelectedProductIds(prods.map((p) => p.ProductId).filter(Boolean));
      } else {
        setRegistration(null);
        setProducts([]);
      }

      if (matchRes.ok && matchJson.success) {
        const countries = matchJson.enteredCountries || [];
        setEnteredCountries(countries);

        const rawRecipients = matchJson.recipients || [];
        const indList = Array.isArray(matchJson.indianRecipients)
          ? matchJson.indianRecipients
          : rawRecipients.filter(
            (r) => String(r.country || "").trim().toLowerCase() === "india"
          );
        const intlList = Array.isArray(matchJson.internationalRecipients)
          ? matchJson.internationalRecipients
          : rawRecipients.filter(
            (r) => String(r.country || "").trim().toLowerCase() !== "india"
          );

        setIndianRecipients(indList);
        setInternationalRecipients(intlList);

        const hasEnteredNonIndia = countries.some(
          (c) => String(c || "").trim().toLowerCase() !== "india"
        );
        setIntlMode(hasEnteredNonIndia ? "entered" : "all");
        setSelectedIntlKeys(
          intlList.filter((r) => r.matchesEnteredCountry).map((r) => r.targetKey)
        );
        setSelectedIndiaKeys([]);
      }

      if (detailRes.ok && detailJson.success && detailJson.data) {
        const loadedProds = detailJson.data.products || [];
        const loadedReg = detailJson.data.registration || null;
        const loadedCountries = matchJson?.enteredCountries || [];
        if (loadedProds.length > 0) {
          try {
            const vRes = await fetch("/api/admin/global-trade-connect/validate-hsn-fta", {
              method: "POST",
              credentials: "include",
              headers: {
                "Content-Type": "application/json",
                ...getAuthHeaders(),
              },
              body: JSON.stringify({
                products: loadedProds.map((p) => ({
                  productId: p.ProductId,
                  productName: p.ProductName,
                  productCategory: p.ProductCategory,
                  hsCode: p.HsCode,
                  nationalTariffCode: p.NationalTariffCode,
                })),
                exportCountry: loadedReg?.CountryOfRegistration || "India",
                targetCountries: loadedCountries,
              }),
            });
            const vJson = await vRes.json();
            if (vRes.ok && vJson.success && Array.isArray(vJson.results)) {
              const nextMap = {};
              const nextInputs = {};
              for (const item of vJson.results) {
                const pid = item.productId;
                nextMap[pid] = item;
                const matched = item.matchedTariffs?.[0] || null;
                const corr = item.suggestedCorridor || null;
                const prodObj = loadedProds.find((pr) => pr.ProductId === pid);
                nextInputs[pid] = {
                  hsCode: prodObj?.HsCode || "",
                  hsDescription:
                    matched?.HsDescription ||
                    item.validation?.hsDescription ||
                    item.validation?.headingDescription ||
                    item.validation?.chapterTitle ||
                    "",
                  ftaAgreement:
                    matched?.FtaAgreement ||
                    (corr?.ftaAgreement
                      ? `${corr.ftaAgreement}${corr.agreementStatus && corr.agreementStatus !== "In Force" ? ` (${corr.agreementStatus})` : ""}`
                      : ""),
                  customsValue: "",
                  normalDutyPct:
                    matched?.NormalDutyPct !== undefined && matched?.NormalDutyPct !== null
                      ? String(matched.NormalDutyPct)
                      : "",
                  preferentialFtaPct:
                    matched?.PreferentialFtaPct !== undefined && matched?.PreferentialFtaPct !== null
                      ? String(matched.PreferentialFtaPct)
                      : "",
                  originRule: matched?.OriginRule || corr?.originRule || "",
                };
              }
              setHsnResults(nextMap);
              setFtaInputs(nextInputs);
            }
          } catch (vErr) {
            console.error("HSN/FTA validation error:", vErr);
          }
        } else {
          setHsnResults({});
          setFtaInputs({});
        }
      }
    } catch (err) {
      console.error("Failed to load Global Trade product dispatch data:", err);
      await Swal.fire({
        icon: "error",
        title: "Failed to Load",
        text: "Could not load registration or counterparties from backend.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setLoading(false);
    }
  }, [activeId, handleUnauthorized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const nonIndiaEnteredCountries = useMemo(
    () =>
      enteredCountries.filter(
        (c) => String(c || "").trim().toLowerCase() !== "india"
      ),
    [enteredCountries]
  );

  const filteredIndia = useMemo(() => {
    const q = indiaSearch.trim().toLowerCase();
    if (!q) return indianRecipients;
    return indianRecipients.filter((r) =>
      [r.companyName, r.email, r.category, r.referenceId]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [indianRecipients, indiaSearch]);

  const filteredIntl = useMemo(() => {
    let base = internationalRecipients;
    if (intlMode === "entered" && nonIndiaEnteredCountries.length > 0) {
      base = base.filter((r) => r.matchesEnteredCountry);
    }
    const q = intlSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      [r.companyName, r.country, r.email, r.category, r.referenceId]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [internationalRecipients, intlMode, nonIndiaEnteredCountries, intlSearch]);

  const toggleProduct = (productId) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((item) => item !== productId)
        : [...prev, productId]
    );
  };


  const handleSendSide = async (side) => {
    const isIndia = side === "india";
    const chosenKeys = isIndia ? selectedIndiaKeys : selectedIntlKeys;
    const extraEmails = isIndia ? additionalIndiaEmails : additionalIntlEmails;
    const targetCountries = isIndia
      ? ["India"]
      : nonIndiaEnteredCountries.length > 0
        ? nonIndiaEnteredCountries
        : enteredCountries;

    if (!activeId) return;

    if (selectedProductIds.length === 0) {
      await Swal.fire({
        icon: "warning",
        title: "Select Product",
        text: "Please select at least one registered product above before sending.",
        confirmButtonColor: "#0e7c86",
      });
      return;
    }

    const invalidSelected = selectedProductIds.filter(
      (pid) => hsnResults[pid]?.validation && !hsnResults[pid].validation.isValid
    );
    if (invalidSelected.length > 0) {
      const proceedRes = await Swal.fire({
        icon: "warning",
        title: "Invalid HS Code Detected",
        text: "One or more selected products have an invalid HS Code. Please verify or fix the HS Code before dispatching, or confirm if you still want to send.",
        showCancelButton: true,
        confirmButtonText: "Send Anyway",
        cancelButtonText: "Fix HS Code",
        confirmButtonColor: "#f45b18",
      });
      if (!proceedRes.isConfirmed) {
        return;
      }
    }

    if (chosenKeys.length === 0 && !extraEmails.trim()) {
      await Swal.fire({
        icon: "warning",
        title: isIndia ? "Select Indian Recipients" : "Select International Recipients",
        text: isIndia
          ? "Please select at least one Indian company or enter an Indian email address."
          : "Please select at least one international company or enter an international email address.",
        confirmButtonColor: "#0e7c86",
      });
      return;
    }

    const ftaDetailsPayload = selectedProductIds.map((pid) => {
      const inp = ftaInputs[pid] || {};
      const prodObj = products.find((p) => p.ProductId === pid);
      return {
        productId: pid,
        hsCode: inp.hsCode || prodObj?.HsCode || "",
        hsDescription: inp.hsDescription || "",
        ftaAgreement: inp.ftaAgreement || "",
        customsValue: inp.customsValue || "",
        currency: commercial.currency || "USD",
        normalDutyPct: inp.normalDutyPct,
        preferentialFtaPct: inp.preferentialFtaPct,
        originRule: inp.originRule || "",
      };
    });

    if (isIndia) setSendingIndia(true);
    else setSendingIntl(true);

    try {
      const res = await fetch(
        `/api/admin/global-trade-registrations/${activeId}/send-product-details`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            productIds: selectedProductIds,
            targetCountries,
            recipientKeys: chosenKeys,
            additionalEmails: extraEmails,
            customNote: customNote.trim(),
            shareContactDetails,
            sideLabel: isIndia ? "India" : "International",
            ftaDetails: ftaDetailsPayload,
          }),
        }
      );

      if (res.status === 401 || res.status === 403) {
        handleUnauthorized();
        return;
      }

      const json = await res.json();
      if (res.ok && json.success) {
        await Swal.fire({
          icon: "success",
          title: isIndia ? "Email Sent (India)" : "Email Sent (International)",
          text: json.message,
          confirmButtonColor: "#062f63",
        });
      } else {
        await Swal.fire({
          icon: "error",
          title: "Send Failed",
          text: json.message || "Could not send product details email.",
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
      if (isIndia) setSendingIndia(false);
      else setSendingIntl(false);
    }
  };

  const commercial = useMemo(() => {
    if (!registration?.CommercialTermsJson) return {};
    try {
      return typeof registration.CommercialTermsJson === "string"
        ? JSON.parse(registration.CommercialTermsJson)
        : registration.CommercialTermsJson;
    } catch {
      return {};
    }
  }, [registration]);

  const indiaExtraCount = additionalIndiaEmails
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
  const intlExtraCount = additionalIntlEmails
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;

  return (
    <GlobalTradeSidebarLayout
      title="Global Trade Connect — Send Enquiry"
      subtitle="Dispatch vendor product details to Indian & International FTA counterparties"
      activeKey="send-enquiry"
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
      {/* Vendor Selector Bar (lets admin switch any registered vendor directly) */}
      {vendorList.length > 0 && (
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <label
            htmlFor="gtc-active-vendor-select"
            style={{ fontSize: "13px", fontWeight: 700, color: "#062f63" }}
          >
            Selected Registered Vendor / Product Owner:
          </label>
          <select
            id="gtc-active-vendor-select"
            value={activeId}
            onChange={(e) => {
              const nextId = e.target.value;
              setActiveId(nextId);
              if (nextId) {
                navigate(`/admin/global-trade-connect/${nextId}/send-product-details`);
              }
            }}
            style={{
              flex: "1 1 300px",
              maxWidth: "520px",
              padding: "8px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
              fontWeight: 600,
              color: "#0f172a",
              background: "#f8fafc",
            }}
          >
            {vendorList.map((v) => (
              <option key={v.RegistrationId} value={String(v.RegistrationId)}>
                {v.ReferenceId || `#${v.RegistrationId}`} — {v.CompanyLegalName} ({v.CountryOfRegistration})
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <div
          style={{
            padding: "48px 20px",
            textAlign: "center",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            color: "#475569",
            fontWeight: 600,
          }}
        >
          Loading registration products &amp; Indian / International counterparties...
        </div>
      ) : !registration ? (
        <div
          style={{
            padding: "36px 20px",
            textAlign: "center",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            color: "#475569",
          }}
        >
          No Global Trade Connect registration selected or available yet.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          {/* Registrant Summary & Product Selection */}
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              overflow: "hidden",
              boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
            }}
          >
            <div
              style={{
                background: "linear-gradient(135deg, #062f63 0%, #0e7c86 100%)",
                color: "#ffffff",
                padding: "16px 20px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#99f6e4",
                  }}
                >
                  {registration.ReferenceId || `#${registration.RegistrationId}`} &bull;{" "}
                  {registration.CountryOfRegistration} &bull; {registration.BusinessCategories}
                </div>
                <h2 style={{ margin: "4px 0 0", fontSize: "19px", fontWeight: 700 }}>
                  {registration.CompanyLegalName}
                </h2>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                {/* <span
                  style={{
                    padding: "5px 12px",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.18)",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  <ShieldCheck size={13} style={{ verticalAlign: "text-bottom", marginRight: 5 }} />
                  {registration.VerificationStatus || "Registration Submitted"}
                </span> */}
                {enteredCountries.length > 0 && (
                  <span
                    style={{
                      padding: "5px 12px",
                      borderRadius: "999px",
                      background: "rgba(244,91,24,0.92)",
                      fontSize: "12px",
                      fontWeight: 700,
                    }}
                  >
                    Entered Targets: {enteredCountries.join(", ")}
                  </span>
                )}
              </div>
            </div>

            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#062f63",
                    marginBottom: "8px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Package size={15} color="#0e7c86" />
                  1. Select Product(s) to Share ({selectedProductIds.length} / {products.length} selected)
                </div>

                {products.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "#64748b" }}>
                    No products registered for this company.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                    {products.map((p) => {
                      const checked = selectedProductIds.includes(p.ProductId);
                      return (
                        <label
                          key={p.ProductId}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            border: checked ? "1.5px solid #062f63" : "1px solid #cbd5e1",
                            background: checked ? "#eff6ff" : "#f8fafc",
                            color: "#0f172a",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProduct(p.ProductId)}
                          />
                          <span>
                            {p.ProductName} (HS {p.HsCode || "-"}
                            {p.ProductCategory ? ` • ${p.ProductCategory}` : ""})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: "12px",
                  alignItems: "center",
                }}
              >
                <div>
                  <label
                    htmlFor="gtc-page-cover-note"
                    style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: 700,
                      color: "#334155",
                      marginBottom: "4px",
                    }}
                  >
                    Optional Cover Note (included in email)
                  </label>
                  <input
                    id="gtc-page-cover-note"
                    type="text"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    placeholder="e.g. Seeking monthly supply partners under UAE CEPA / India procurement..."
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px 11px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                    }}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ fontSize: "12px", color: "#475569" }}>
                    <strong>Commercial Terms:</strong> {commercial.currency || "USD"} &bull;{" "}
                    {Array.isArray(commercial.incoterms) && commercial.incoterms.length > 0
                      ? commercial.incoterms.join(", ")
                      : "-"}
                  </div>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "7px",
                      fontSize: "12.5px",
                      color: "#0f2a47",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={shareContactDetails}
                      onChange={(e) => setShareContactDetails(e.target.checked)}
                    />
                    <span>Share registrant direct email/phone (uncheck to mask)</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* 2. HSN Code Verification & FTA Duty Details (Sent in Email) */}
          {/* {selectedProductIds.length > 0 && (
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                borderRadius: "12px",
                padding: "16px 20px",
                boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginBottom: "12px",
                }}
              >
                <div
                  style={{
                    fontSize: "12.5px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#062f63",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <ShieldCheck size={16} color="#0e7c86" />
                  2. HSN Code Check &amp; FTA Described Amount (Included in Email)
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/admin/global-trade-connect/fta-tariffs")}
                  style={{
                    padding: "5px 11px",
                    borderRadius: "7px",
                    border: "1px solid #0e7c86",
                    background: "#f0fdfa",
                    color: "#0e7c86",
                    fontSize: "12px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Manage FTA &amp; HSN Master
                </button>
              </div>

              {validatingHsn ? (
                <div style={{ fontSize: "12.5px", color: "#64748b" }}>
                  Verifying HS codes &amp; loading FTA schedules...
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {products
                    .filter((p) => selectedProductIds.includes(p.ProductId))
                    .map((p) => {
                      const pid = p.ProductId;
                      const resItem = hsnResults[pid] || {};
                      const v = resItem.validation;
                      const inp = ftaInputs[pid] || {};
                      const cVal = Number(inp.customsValue);
                      const nPct = inp.normalDutyPct !== "" && inp.normalDutyPct !== undefined ? Number(inp.normalDutyPct) : NaN;
                      const fPct = inp.preferentialFtaPct !== "" && inp.preferentialFtaPct !== undefined ? Number(inp.preferentialFtaPct) : NaN;
                      const canCalc = Number.isFinite(cVal) && cVal > 0 && Number.isFinite(nPct) && Number.isFinite(fPct);
                      const normAmt = canCalc ? Number(((cVal * nPct) / 100).toFixed(2)) : null;
                      const ftaAmt = canCalc ? Number(((cVal * fPct) / 100).toFixed(2)) : null;
                      const savAmt = canCalc ? Number((normAmt - ftaAmt).toFixed(2)) : null;
                      const curr = commercial.currency || "USD";

                      return (
                        <div
                          key={pid}
                          style={{
                            border: v && !v.isValid ? "1.5px solid #fca5a5" : "1px solid #e2e8f0",
                            background: v && !v.isValid ? "#fef2f2" : "#f8fafc",
                            borderRadius: "10px",
                            padding: "12px 14px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <strong style={{ color: "#0f172a", fontSize: "13.5px" }}>
                                {p.ProductName}
                              </strong>
                              <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#062f63", fontSize: "12.5px" }}>
                                HS: {p.HsCode || "-"}
                              </span>
                              {v && (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "4px",
                                    padding: "3px 9px",
                                    borderRadius: "999px",
                                    fontSize: "11.5px",
                                    fontWeight: 700,
                                    background: !v.isValid
                                      ? "#fee2e2"
                                      : v.warnings?.length > 0
                                        ? "#fef3c7"
                                        : "#ecfdf5",
                                    color: !v.isValid
                                      ? "#991b1b"
                                      : v.warnings?.length > 0
                                        ? "#92400e"
                                        : "#065f46",
                                    border: !v.isValid
                                      ? "1px solid #fecaca"
                                      : v.warnings?.length > 0
                                        ? "1px solid #fde68a"
                                        : "1px solid #a7f3d0",
                                  }}
                                >
                                  {v.isValid && !(v.warnings?.length > 0) ? (
                                    <CheckCircle2 size={12} />
                                  ) : (
                                    <AlertCircle size={12} />
                                  )}
                                  {!v.isValid
                                    ? `Invalid HS: ${(v.issues || []).join(" ")}`
                                    : v.warnings?.length > 0
                                      ? v.warnings[0]
                                      : `Valid HS (Ch.${v.chapter}): ${v.hsDescription || v.headingDescription || v.chapterTitle}`}
                                </span>
                              )}
                            </div>

                            {v && (!v.isValid || (v.warnings && v.warnings.length > 0)) && (
                              <div style={{ display: "inline-flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                                <div style={{ width: "220px" }}>
                                  <SearchableHsCodeSelect
                                    id={`fix-hs-${pid}`}
                                    ariaLabel={`Fix HS Code for ${p.ProductName}`}
                                    value={hsEditValues[pid] ?? ""}
                                    onChange={(val) =>
                                      setHsEditValues((prev) => ({ ...prev, [pid]: val }))
                                    }
                                    placeholder="Type name (ma, ink) or HS..."
                                    inputStyle={{
                                      width: "100%",
                                      boxSizing: "border-box",
                                      padding: "5px 8px",
                                      borderRadius: "6px",
                                      border: "1px solid #fca5a5",
                                      fontSize: "12px",
                                      background: "#ffffff",
                                    }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={savingHsId === pid}
                                  onClick={() => handleSaveCorrectedHs(pid)}
                                  style={{
                                    padding: "5px 10px",
                                    borderRadius: "6px",
                                    border: "none",
                                    background: "#062f63",
                                    color: "#ffffff",
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    cursor: savingHsId === pid ? "wait" : "pointer",
                                  }}
                                >
                                  {savingHsId === pid ? "Saving..." : "Save HS"}
                                </button>
                              </div>
                            )}
                          </div>

                          {v?.suggestions?.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center", fontSize: "11.5px" }}>
                              <strong style={{ color: "#062f63" }}>
                                Suggested WCO HS Codes for &quot;{p.ProductName}&quot;:
                              </strong>
                              {v.suggestions.map((sg) => (
                                <button
                                  key={sg.hsCode}
                                  type="button"
                                  onClick={() =>
                                    setHsEditValues((prev) => ({ ...prev, [pid]: sg.hsCode }))
                                  }
                                  style={{
                                    padding: "3px 8px",
                                    borderRadius: "999px",
                                    border: "1px solid #93c5fd",
                                    background: "#eff6ff",
                                    color: "#062f63",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                  title={sg.description}
                                >
                                  {sg.hsCode} — {sg.description.length > 52 ? `${sg.description.slice(0, 52)}...` : sg.description}
                                </button>
                              ))}
                            </div>
                          )}

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                              gap: "8px",
                            }}
                          >
                            <div>
                              <label htmlFor={`fta-ag-${pid}`} style={ftaLabelStyle}>FTA Agreement</label>
                              <input
                                id={`fta-ag-${pid}`}
                                type="text"
                                value={inp.ftaAgreement ?? ""}
                                onChange={(e) =>
                                  setFtaInputs((prev) => ({
                                    ...prev,
                                    [pid]: { ...(prev[pid] || {}), ftaAgreement: e.target.value },
                                  }))
                                }
                                placeholder="e.g. India-UAE CEPA"
                                style={ftaInputStyle}
                              />
                            </div>
                            <div>
                              <label htmlFor={`fta-val-${pid}`} style={ftaLabelStyle}>
                                Shipment Value ({curr})
                              </label>
                              <input
                                id={`fta-val-${pid}`}
                                type="number"
                                min="0"
                                step="any"
                                value={inp.customsValue ?? ""}
                                onChange={(e) =>
                                  setFtaInputs((prev) => ({
                                    ...prev,
                                    [pid]: { ...(prev[pid] || {}), customsValue: e.target.value },
                                  }))
                                }
                                placeholder="e.g. 100000"
                                style={ftaInputStyle}
                              />
                            </div>
                            <div>
                              <label htmlFor={`fta-norm-${pid}`} style={ftaLabelStyle}>Normal Duty (%)</label>
                              <input
                                id={`fta-norm-${pid}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={inp.normalDutyPct ?? ""}
                                onChange={(e) =>
                                  setFtaInputs((prev) => ({
                                    ...prev,
                                    [pid]: { ...(prev[pid] || {}), normalDutyPct: e.target.value },
                                  }))
                                }
                                placeholder="e.g. 5"
                                style={ftaInputStyle}
                              />
                            </div>
                            <div>
                              <label htmlFor={`fta-pref-${pid}`} style={ftaLabelStyle}>FTA Duty (%)</label>
                              <input
                                id={`fta-pref-${pid}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={inp.preferentialFtaPct ?? ""}
                                onChange={(e) =>
                                  setFtaInputs((prev) => ({
                                    ...prev,
                                    [pid]: { ...(prev[pid] || {}), preferentialFtaPct: e.target.value },
                                  }))
                                }
                                placeholder="e.g. 0"
                                style={ftaInputStyle}
                              />
                            </div>
                            <div>
                              <label htmlFor={`fta-rule-${pid}`} style={ftaLabelStyle}>Rules of Origin / CoO</label>
                              <input
                                id={`fta-rule-${pid}`}
                                type="text"
                                value={inp.originRule ?? ""}
                                onChange={(e) =>
                                  setFtaInputs((prev) => ({
                                    ...prev,
                                    [pid]: { ...(prev[pid] || {}), originRule: e.target.value },
                                  }))
                                }
                                placeholder="CTH + CoO required"
                                style={ftaInputStyle}
                              />
                            </div>
                          </div>

                          {canCalc && (
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "14px",
                                padding: "8px 12px",
                                borderRadius: "8px",
                                background: "#ecfdf5",
                                border: "1px solid #a7f3d0",
                                fontSize: "12.5px",
                                color: "#065f46",
                              }}
                            >
                              <span>
                                Normal Duty: <strong>{curr} {normAmt.toLocaleString("en-IN")}</strong>
                              </span>
                              <span>
                                FTA Duty: <strong>{curr} {ftaAmt.toLocaleString("en-IN")}</strong>
                              </span>
                              <span>
                                Described FTA Benefit / Savings:{" "}
                                <strong>{curr} {savAmt.toLocaleString("en-IN")}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )} */}

          {/* Two Sides: Left = Indian Counterparties | Right = International / FTA Counterparties */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
              gap: "18px",
              alignItems: "stretch",
            }}
          >
            {/* LEFT SIDE: INDIAN */}
            <section
              aria-label="Indian Counterparties"
              style={{
                background: "#ffffff",
                border: "1.5px solid #fed7aa",
                borderRadius: "12px",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 2px 10px rgba(244, 91, 24, 0.06)",
              }}
            >
              <div
                style={{
                  background: "linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)",
                  borderBottom: "1px solid #fed7aa",
                  padding: "14px 18px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Building2 size={18} color="#c2410c" />
                  <div>
                    <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 800, color: "#9a3412" }}>
                      Indian Companies (India)
                    </h3>
                    <div style={{ fontSize: "12px", color: "#c2410c" }}>
                      Domestic manufacturers, exporters &amp; suppliers in India
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#ffffff",
                    border: "1px solid #fdba74",
                    color: "#9a3412",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  {filteredIndia.length} Found
                </span>
              </div>

              <div
                style={{
                  padding: "14px 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  flex: 1,
                }}
              >
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ position: "relative", flex: "1 1 200px" }}>
                    <Search
                      size={14}
                      color="#64748b"
                      style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }}
                    />
                    <input
                      type="text"
                      value={indiaSearch}
                      onChange={(e) => setIndiaSearch(e.target.value)}
                      placeholder="Filter Indian company, email, category..."
                      aria-label="Filter Indian counterparties"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "7px 10px 7px 30px",
                        borderRadius: "7px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12.5px",
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIndiaKeys(filteredIndia.map((r) => r.targetKey))
                    }
                    style={miniActionBtnStyle}
                  >
                    <CheckSquare size={13} /> Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIndiaKeys([])}
                    style={miniActionBtnStyle}
                  >
                    <Square size={13} /> Clear
                  </button>
                </div>

                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "9px",
                    background: "#f8fafc",
                    minHeight: "230px",
                    maxHeight: "320px",
                    overflowY: "auto",
                    padding: "8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                  }}
                >
                  {filteredIndia.length === 0 ? (
                    <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "12.5px", color: "#64748b" }}>
                      No matching Indian companies found. You can enter Indian recipient email(s) below.
                    </div>
                  ) : (
                    filteredIndia.map((rec) => {
                      const checked = selectedIndiaKeys.includes(rec.targetKey);
                      return (
                        <label
                          key={rec.targetKey}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "8px",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            border: checked ? "1.5px solid #f45b18" : "1px solid #e2e8f0",
                            background: checked ? "#fff7ed" : "#ffffff",
                            fontSize: "12.5px",
                            cursor: "pointer",
                          }}
                        >
                          <span style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                            <input
                              type="checkbox"
                              aria-label={`Select Indian seller ${rec.companyName}`}
                              checked={checked}
                              onChange={() =>
                                setSelectedIndiaKeys((prev) =>
                                  prev.includes(rec.targetKey)
                                    ? prev.filter((k) => k !== rec.targetKey)
                                    : [...prev, rec.targetKey]
                                )
                              }
                              style={{ marginTop: "2px" }}
                            />
                            <span>
                              <strong style={{ color: "#0f172a" }}>{rec.companyName}</strong>
                              <div style={{ fontSize: "11.5px", color: "#0e7c86" }}>{rec.email}</div>
                              {rec.category && (
                                <div style={{ fontSize: "11px", color: "#64748b" }}>
                                  {rec.category}
                                </div>
                              )}
                            </span>
                          </span>
                          <span style={sourceTagStyle}>
                            {rec.sourceTable === "GlobalTrade" ? "Global Trade" : "Directory"}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>

                <div>
                  <label
                    htmlFor="gtc-india-extra-emails"
                    style={{ display: "block", fontSize: "11.5px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}
                  >
                    Additional Indian Email(s) (optional, comma-separated)
                  </label>
                  <input
                    id="gtc-india-extra-emails"
                    type="text"
                    value={additionalIndiaEmails}
                    onChange={(e) => setAdditionalIndiaEmails(e.target.value)}
                    placeholder="export@indianmanufacturer.in, sales@company.co.in"
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "12.5px",
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  padding: "12px 18px",
                  borderTop: "1px solid #fed7aa",
                  background: "#fffaf5",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span style={{ fontSize: "12px", color: "#9a3412", fontWeight: 600 }}>
                  Selected: {selectedIndiaKeys.length + indiaExtraCount} Indian recipient(s)
                </span>
                <button
                  type="button"
                  disabled={sendingIndia}
                  onClick={() => handleSendSide("india")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "9px 16px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#f45b18",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "13px",
                    cursor: sendingIndia ? "wait" : "pointer",
                  }}
                >
                  <Mail size={14} />{" "}
                  {sendingIndia ? "Sending..." : "Send Email (India)"}
                </button>
              </div>
            </section>

            {/* RIGHT SIDE: INTERNATIONAL / FTA */}
            <section
              aria-label="International Counterparties"
              style={{
                background: "#ffffff",
                border: "1.5px solid #bfdbfe",
                borderRadius: "12px",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 2px 10px rgba(6, 47, 99, 0.06)",
              }}
            >
              <div
                style={{
                  background: "linear-gradient(135deg, #eff6ff 0%, #e0f2fe 100%)",
                  borderBottom: "1px solid #bfdbfe",
                  padding: "14px 18px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Globe2 size={18} color="#062f63" />
                  <div>
                    <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 800, color: "#062f63" }}>
                      International / FTA Companies
                    </h3>
                    <div style={{ fontSize: "12px", color: "#0369a1" }}>
                      Counterparties in{" "}
                      {nonIndiaEnteredCountries.length > 0
                        ? nonIndiaEnteredCountries.join(", ")
                        : "global & FTA markets"}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#ffffff",
                    border: "1px solid #93c5fd",
                    color: "#062f63",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  {filteredIntl.length} Found
                </span>
              </div>

              <div
                style={{
                  padding: "14px 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  flex: 1,
                }}
              >
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  {nonIndiaEnteredCountries.length > 0 && (
                    <div
                      style={{
                        display: "inline-flex",
                        borderRadius: "7px",
                        border: "1px solid #cbd5e1",
                        overflow: "hidden",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setIntlMode("entered")}
                        style={{
                          padding: "6px 10px",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          border: "none",
                          cursor: "pointer",
                          background: intlMode === "entered" ? "#062f63" : "#ffffff",
                          color: intlMode === "entered" ? "#ffffff" : "#475569",
                        }}
                      >
                        Entered Targets
                      </button>
                      <button
                        type="button"
                        onClick={() => setIntlMode("all")}
                        style={{
                          padding: "6px 10px",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          border: "none",
                          cursor: "pointer",
                          background: intlMode === "all" ? "#062f63" : "#ffffff",
                          color: intlMode === "all" ? "#ffffff" : "#475569",
                        }}
                      >
                        All International
                      </button>
                    </div>
                  )}

                  <div style={{ position: "relative", flex: "1 1 170px" }}>
                    <Search
                      size={14}
                      color="#64748b"
                      style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }}
                    />
                    <input
                      type="text"
                      value={intlSearch}
                      onChange={(e) => setIntlSearch(e.target.value)}
                      placeholder="Filter country (UAE, Germany...), company..."
                      aria-label="Filter international counterparties"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "7px 10px 7px 30px",
                        borderRadius: "7px",
                        border: "1px solid #cbd5e1",
                        fontSize: "12.5px",
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIntlKeys(filteredIntl.map((r) => r.targetKey))
                    }
                    style={miniActionBtnStyle}
                  >
                    <CheckSquare size={13} /> Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIntlKeys([])}
                    style={miniActionBtnStyle}
                  >
                    <Square size={13} /> Clear
                  </button>
                </div>

                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "9px",
                    background: "#f8fafc",
                    minHeight: "230px",
                    maxHeight: "320px",
                    overflowY: "auto",
                    padding: "8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                  }}
                >
                  {filteredIntl.length === 0 ? (
                    <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "12.5px", color: "#64748b" }}>
                      No matching international companies found for the current filter. Switch to &quot;All International&quot; or enter international email(s) below.
                    </div>
                  ) : (
                    filteredIntl.map((rec) => {
                      const checked = selectedIntlKeys.includes(rec.targetKey);
                      return (
                        <label
                          key={rec.targetKey}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "8px",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            border: checked ? "1.5px solid #0e7c86" : "1px solid #e2e8f0",
                            background: checked ? "#f0fdfa" : "#ffffff",
                            fontSize: "12.5px",
                            cursor: "pointer",
                          }}
                        >
                          <span style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                            <input
                              type="checkbox"
                              aria-label={`Select international seller ${rec.companyName}`}
                              checked={checked}
                              onChange={() =>
                                setSelectedIntlKeys((prev) =>
                                  prev.includes(rec.targetKey)
                                    ? prev.filter((k) => k !== rec.targetKey)
                                    : [...prev, rec.targetKey]
                                )
                              }
                              style={{ marginTop: "2px" }}
                            />
                            <span>
                              <strong style={{ color: "#0f172a" }}>{rec.companyName}</strong>{" "}
                              <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#062f63" }}>
                                ({rec.country})
                              </span>
                              <div style={{ fontSize: "11.5px", color: "#0e7c86" }}>{rec.email}</div>
                              {rec.category && (
                                <div style={{ fontSize: "11px", color: "#64748b" }}>
                                  {rec.category}
                                </div>
                              )}
                            </span>
                          </span>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                            <span style={sourceTagStyle}>
                              {rec.sourceTable === "GlobalTrade" ? "Global Trade" : "Directory"}
                            </span>
                            {rec.matchesEnteredCountry && (
                              <span
                                style={{
                                  fontSize: "10.5px",
                                  fontWeight: 700,
                                  color: "#065f46",
                                  background: "#ecfdf5",
                                  border: "1px solid #a7f3d0",
                                  borderRadius: "999px",
                                  padding: "2px 7px",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Entered Match
                              </span>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                <div>
                  <label
                    htmlFor="gtc-intl-extra-emails"
                    style={{ display: "block", fontSize: "11.5px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}
                  >
                    Additional International Email(s) (optional, comma-separated)
                  </label>
                  <input
                    id="gtc-intl-extra-emails"
                    type="text"
                    value={additionalIntlEmails}
                    onChange={(e) => setAdditionalIntlEmails(e.target.value)}
                    placeholder="buyer@partner.ae, sourcing@company.de"
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "8px 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "12.5px",
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  padding: "12px 18px",
                  borderTop: "1px solid #bfdbfe",
                  background: "#f8fbff",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span style={{ fontSize: "12px", color: "#062f63", fontWeight: 600 }}>
                  Selected: {selectedIntlKeys.length + intlExtraCount} International recipient(s)
                </span>
                <button
                  type="button"
                  disabled={sendingIntl}
                  onClick={() => handleSendSide("international")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "9px 16px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#062f63",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "13px",
                    cursor: sendingIntl ? "wait" : "pointer",
                  }}
                >
                  <Send size={14} />{" "}
                  {sendingIntl ? "Sending..." : "Send Email (International)"}
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
    </GlobalTradeSidebarLayout>
  );
}

const miniActionBtnStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: "4px",
  padding: "6px 10px",
  borderRadius: "6px",
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  color: "#334155",
  fontSize: "11.5px",
  fontWeight: 600,
  cursor: "pointer",
};

const sourceTagStyle = {
  fontSize: "11px",
  fontWeight: 700,
  color: "#0e7c86",
  whiteSpace: "nowrap",
};


