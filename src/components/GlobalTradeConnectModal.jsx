import React, { useEffect, useState } from "react";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe2,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { DpdpConsentField } from "./DpdpCompliance";
import "./GlobalTradeConnect.css";

const STEPS = [
  { id: 0, label: "1. Company & Role" },
  { id: 1, label: "2. Products" },
  { id: 2, label: "3. Markets & Terms" },
  { id: 3, label: "4. Submit" },
];

const COUNTRY_LIST = [
  "India",
  "UAE",
  "Australia",
  "United Kingdom",
  "Germany",
  "United States",
  "Singapore",
  "Saudi Arabia",
  "Oman",
  "Japan",
  "South Korea",
  "Switzerland",
  "Canada",
  "Malaysia",
  "Thailand",
  "Indonesia",
  "Vietnam",
  "France",
  "Italy",
  "Netherlands",
  "Qatar",
  "Bangladesh",
  "Sri Lanka",
  "South Africa",
  "Brazil",
  "Mexico",
  "New Zealand",
  "Other",
];

const BUSINESS_CATEGORIES = [
  "Manufacturer",
  "Exporter",
  "Importer",
  "Merchant Exporter",
  "Trader / Distributor",
  "Industrial Buyer / Procurement Company",
  "OEM / Contract Manufacturer",
  "Buying Agent / Sourcing Company",
];

const COUNTRY_DIAL_CODES = [
  { code: "+91", label: "+91 (India)" },
  { code: "+971", label: "+971 (UAE)" },
  { code: "+1", label: "+1 (USA/Canada)" },
  { code: "+44", label: "+44 (UK)" },
  { code: "+61", label: "+61 (Australia)" },
  { code: "+65", label: "+65 (Singapore)" },
  { code: "+49", label: "+49 (Germany)" },
  { code: "+81", label: "+81 (Japan)" },
  { code: "+82", label: "+82 (South Korea)" },
  { code: "+966", label: "+966 (Saudi Arabia)" },
  { code: "+968", label: "+968 (Oman)" },
  { code: "+41", label: "+41 (Switzerland)" },
];

const DEFAULT_DIAL_BY_COUNTRY = {
  India: "+91",
  UAE: "+971",
  "United States": "+1",
  Canada: "+1",
  "United Kingdom": "+44",
  Australia: "+61",
  Singapore: "+65",
  Germany: "+49",
  Japan: "+81",
  "South Korea": "+82",
  "Saudi Arabia": "+966",
  Oman: "+968",
  Switzerland: "+41",
};

const FALLBACK_PRODUCT_CATEGORIES = [
  "Plastics & Polymers",
  "Engineering & Industrial",
  "Chemicals & Raw Materials",
  "Food & Agro Products",
  "Packaging & Paper",
  "Textiles & Apparel",
  "Metals & Minerals",
  "Other",
];

const FALLBACK_UOM_OPTIONS = [
  "Bags",
  "Kg",
  "Liters",
  "Meters",
  "MT",
  "Nos",
  "Pieces",
];

const FALLBACK_CURRENCY_OPTIONS = ["AED", "EUR", "GBP", "INR", "USD"];

function normalizeOptionList(rawData, fieldKeys = []) {
  const list = Array.isArray(rawData)
    ? rawData
    : Array.isArray(rawData?.data)
      ? rawData.data
      : [];
  return Array.from(
    new Set(
      list
        .map((item) => {
          if (typeof item === "string") return item.trim();
          if (item && typeof item === "object") {
            for (const key of fieldKeys) {
              if (item[key]) return String(item[key]).trim();
            }
          }
          return "";
        })
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

const TRADE_DIRECTIONS = [
  "Export",
  "Import",
  "Distributors / Agents",
  "OEM / Contract Mfg",
];

const FTA_MARKET_GROUPS = [
  {
    group: "Bilateral FTAs / CEPAs / ECTAs",
    countries: [
      { name: "UAE", tag: "UAE CEPA" },
      { name: "Australia", tag: "Australia ECTA" },
      { name: "United Kingdom", tag: "UK CETA" },
      { name: "Oman", tag: "Oman CEPA" },
      { name: "Mauritius", tag: "Mauritius CECPA" },
      { name: "Japan", tag: "Japan CEPA" },
      { name: "South Korea", tag: "South Korea CEPA" },
    ],
  },
  {
    group: "ASEAN FTA & Singapore CECA",
    countries: [
      { name: "Singapore", tag: "CECA / ASEAN" },
      { name: "Malaysia", tag: "ASEAN" },
      { name: "Thailand", tag: "ASEAN" },
      { name: "Indonesia", tag: "ASEAN" },
      { name: "Vietnam", tag: "ASEAN" },
      { name: "Philippines", tag: "ASEAN" },
      { name: "Brunei", tag: "ASEAN" },
      { name: "Cambodia", tag: "ASEAN" },
      { name: "Laos", tag: "ASEAN" },
      { name: "Myanmar", tag: "ASEAN" },
    ],
  },
  {
    group: "EFTA TEPA",
    countries: [
      { name: "Switzerland", tag: "EFTA TEPA" },
      { name: "Norway", tag: "EFTA TEPA" },
      { name: "Iceland", tag: "EFTA TEPA" },
      { name: "Liechtenstein", tag: "EFTA TEPA" },
    ],
  },
  {
    group: "SAFTA",
    countries: [
      { name: "Bangladesh", tag: "SAFTA" },
      { name: "Bhutan", tag: "SAFTA" },
      { name: "Maldives", tag: "SAFTA" },
      { name: "Nepal", tag: "SAFTA" },
      { name: "Pakistan", tag: "SAFTA" },
      { name: "Sri Lanka", tag: "SAFTA" },
      { name: "Afghanistan", tag: "SAFTA" },
    ],
  },
  {
    group: "Major Global Markets",
    countries: [
      { name: "United States", tag: "Global" },
      { name: "European Union", tag: "EU" },
      { name: "Germany", tag: "EU" },
      { name: "Saudi Arabia", tag: "GCC" },
      { name: "Qatar", tag: "GCC" },
      { name: "Canada", tag: "Global" },
      { name: "New Zealand", tag: "Global" },
      { name: "Israel", tag: "Global" },
      { name: "South Africa", tag: "Global" },
      { name: "Brazil", tag: "Global" },
      { name: "Mexico", tag: "Global" },
    ],
  },
];

const FTA_AGREEMENT_BY_COUNTRY = FTA_MARKET_GROUPS.reduce((acc, grp) => {
  grp.countries.forEach((c) => {
    acc[c.name] = grp.group;
  });
  return acc;
}, {});

const PAYMENT_TERMS = [
  "Advance",
  "LC at Sight",
  "Usance LC",
  "D/P or D/A",
  "Open Credit",
  "Escrow / Negotiable",
];

const INCOTERMS = ["EXW", "FOB", "CFR", "CIF", "DAP", "DDP"];

const CERTIFICATIONS_LIST = [
  "ISO 9001",
  "ISO 14001",
  "FSSAI / HACCP",
  "IATF 16949",
  "BIS / CE / ASTM",
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createEmptyProduct(defaultCountry = "India") {
  return {
    productName: "",
    category: "",
    modelGrade: "",
    hsCode: "",
    countryOfOrigin: defaultCountry,
    capacity: {
      monthlyCapacity: "",
      moq: "",
    },
    volume: {
      uom: "",
    },
    files: {
      datasheet: null,
    },
  };
}

export default function GlobalTradeConnectModal({ onClose, onOpenLegal }) {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [touched, setTouched] = useState({});
  const [attemptedSteps, setAttemptedSteps] = useState({});
  const [countryFilter, setCountryFilter] = useState("");
  const [productCategories, setProductCategories] = useState(
    FALLBACK_PRODUCT_CATEGORIES
  );
  const [uomOptions, setUomOptions] = useState(FALLBACK_UOM_OPTIONS);
  const [currencyOptions, setCurrencyOptions] = useState(
    FALLBACK_CURRENCY_OPTIONS
  );
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingUoms, setLoadingUoms] = useState(true);
  const [loadingCurrencies, setLoadingCurrencies] = useState(true);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetch("/api/enquiry-categories")
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []),
      fetch("/api/units")
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []),
      fetch("/api/currencies")
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []),
    ])
      .then(([catData, uomData, curData]) => {
        if (cancelled) return;

        const cleanedCategories = normalizeOptionList(catData, ["Category"]);
        if (cleanedCategories.length > 0) {
          const withOther = cleanedCategories.some(
            (c) => c.toLowerCase() === "other"
          )
            ? cleanedCategories
            : [...cleanedCategories, "Other"];
          setProductCategories(withOther);
        }

        const cleanedUoms = normalizeOptionList(uomData, [
          "Unit_Of_Measurement",
          "uom",
        ]);
        if (cleanedUoms.length > 0) {
          setUomOptions(cleanedUoms);
        }

        const cleanedCurrencies = normalizeOptionList(curData, [
          "Currency_Code",
          "currency",
        ]);
        if (cleanedCurrencies.length > 0) {
          setCurrencyOptions(cleanedCurrencies);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingCategories(false);
          setLoadingUoms(false);
          setLoadingCurrencies(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const [company, setCompany] = useState({
    legalName: "",
    countryOfRegistration: "India",
    countryCode: "+91",
    website: "",
    email: "",
    contactNumber: "",
    registeredAddress: "",
    keyManagementContact: "",
    indianFields: {
      gstin: "",
      iec: "",
    },
    internationalFields: {
      taxId: "",
    },
  });

  const [business, setBusiness] = useState({
    categories: [],
    involvedInIntlTrade: false,
  });

  const [products, setProducts] = useState([createEmptyProduct("India")]);

  const [commercial, setCommercial] = useState({
    currency: "",
    paymentTerms: [],
    incoterms: [],
  });

  const [countries, setCountries] = useState({
    directions: ["Export"],
    selectedCountries: [],
    extraCountries: "",
  });

  const [certifications, setCertifications] = useState({
    selected: [],
  });

  const [docFiles, setDocFiles] = useState({
    companyProfile: null,
  });

  const [consent, setConsent] = useState({
    platformDeclaration: false,
    essentialConsent: false,
    marketingConsent: false,
    dpdpConsentAt: null,
  });

  const isIndia = company.countryOfRegistration === "India";

  const markTouched = (key) => {
    setTouched((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const toggleInArray = (list, item) =>
    list.includes(item) ? list.filter((v) => v !== item) : [...list, item];

  const updateProductField = (index, field, value) => {
    markTouched(`prod_${index}_${field}`);
    setProducts((prev) =>
      prev.map((p, i) => (i === index ? { ...p, [field]: value } : p))
    );
  };

  const updateProductNested = (index, group, field, value) => {
    markTouched(`prod_${index}_${field}`);
    setProducts((prev) =>
      prev.map((p, i) =>
        i === index ? { ...p, [group]: { ...p[group], [field]: value } } : p
      )
    );
  };

  const updateProductFile = (index, fileObj) => {
    setProducts((prev) =>
      prev.map((p, i) =>
        i === index ? { ...p, files: { ...p.files, datasheet: fileObj } } : p
      )
    );
  };

  const getStepErrors = (targetStep) => {
    const errs = {};
    if (targetStep === 0) {
      const nameTrim = company.legalName.trim();
      if (!nameTrim) {
        errs.legalName = "Company Legal Name is required.";
      } else if (nameTrim.length < 2) {
        errs.legalName = "Company Legal Name must be at least 2 characters.";
      }

      const emailTrim = company.email.trim();
      if (!emailTrim) {
        errs.email = "Official Company Email is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrim)) {
        errs.email = "Please enter a valid Official Company Email.";
      }

      const phoneRaw = company.contactNumber.trim();
      if (!phoneRaw) {
        errs.contactNumber = "10-digit mobile number is required.";
      } else if (!/^\d+$/.test(phoneRaw)) {
        errs.contactNumber = "Mobile number must contain 10 numeric digits only.";
      } else if (phoneRaw.length !== 10) {
        errs.contactNumber = `Mobile number must be 10 digits (currently ${phoneRaw.length} digits).`;
      }

      const webTrim = company.website.trim();
      if (webTrim && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(webTrim)) {
        errs.website = "Website URL must start with http:// or https://.";
      }

      if (isIndia) {
        const gstTrim = company.indianFields.gstin.trim();
        if (
          gstTrim &&
          !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(gstTrim)
        ) {
          errs.gstin = "Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5).";
        }
        const iecTrim = company.indianFields.iec.trim();
        if (iecTrim && !/^[A-Z0-9]{10}$/i.test(iecTrim)) {
          errs.iec = "Enter a valid 10-character alphanumeric IEC.";
        }
      }

      if (business.categories.length === 0) {
        errs.businessCategories = "Please select at least one Nature of Business category.";
      }
    }

    if (targetStep === 1) {
      if (products.length === 0) {
        errs.productsGeneral = "Please add at least one product in your portfolio.";
      }
      products.forEach((p, idx) => {
        if (!p.productName.trim()) {
          errs[`prod_${idx}_productName`] = "Product Name is required.";
        }
        if (!p.category.trim()) {
          errs[`prod_${idx}_category`] = "Please select a Product Category.";
        }
        const hsRaw = String(p.hsCode || "").trim();
        if (!hsRaw) {
          errs[`prod_${idx}_hsCode`] = "6 or 8-digit HS Code is required.";
        } else if (!/^\d+$/.test(hsRaw)) {
          errs[`prod_${idx}_hsCode`] = "HS Code must be a 6-digit or 8-digit number.";
        } else if (hsRaw.length !== 6 && hsRaw.length !== 8) {
          errs[`prod_${idx}_hsCode`] = `HS Code must be a 6-digit or 8-digit number (currently ${hsRaw.length} digits).`;
        }

        const cap = String(p.capacity?.monthlyCapacity || "").trim();
        if (cap && (!Number.isFinite(Number(cap)) || Number(cap) <= 0)) {
          errs[`prod_${idx}_monthlyCapacity`] =
            "Monthly Capacity must be a positive number.";
        }
        const moqVal = String(p.capacity?.moq || "").trim();
        if (moqVal && (!Number.isFinite(Number(moqVal)) || Number(moqVal) <= 0)) {
          errs[`prod_${idx}_moq`] = "MOQ must be a positive number.";
        }
        if ((cap || moqVal) && !String(p.volume?.uom || "").trim()) {
          errs[`prod_${idx}_uom`] = "Please select a Unit (UOM).";
        }
      });
    }

    if (targetStep === 2) {
      if (countries.directions.length === 0) {
        errs.directions = "Please select at least one Trade Direction.";
      }
      if (!commercial.currency.trim()) {
        errs.currency = "Please select a Preferred Currency.";
      }
    }

    if (targetStep === 3) {
      if (!consent.platformDeclaration) {
        errs.platformDeclaration = "Please agree to the Platform Declaration.";
      }
      if (!consent.essentialConsent) {
        errs.essentialConsent = "Please provide DPDP privacy consent to submit.";
      }
    }

    return errs;
  };

  const step0Errors = getStepErrors(0);
  const step1Errors = getStepErrors(1);
  const step2Errors = getStepErrors(2);
  const step3Errors = getStepErrors(3);

  const getFieldErr = (stepNum, key) => {
    const map =
      stepNum === 0
        ? step0Errors
        : stepNum === 1
          ? step1Errors
          : stepNum === 2
            ? step2Errors
            : step3Errors;
    if (!map[key]) return "";
    return Boolean(attemptedSteps[stepNum] || touched[key]) ? map[key] : "";
  };

  const validateStep = (targetStep) => {
    setErrorMsg("");
    setAttemptedSteps((prev) => ({ ...prev, [targetStep]: true }));
    const errs = getStepErrors(targetStep);
    return Object.keys(errs).length === 0;
  };

  const handleStepClick = (targetStep) => {
    if (targetStep <= step) {
      setErrorMsg("");
      setStep(targetStep);
      return;
    }
    for (let s = step; s < targetStep; s += 1) {
      if (!validateStep(s)) return;
    }
    setStep(targetStep);
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((prev) => Math.min(STEPS.length - 1, prev + 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!validateStep(0)) {
      setStep(0);
      return;
    }
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    if (!validateStep(2)) {
      setStep(2);
      return;
    }
    if (!validateStep(3)) return;

    setSubmitting(true);
    try {
      const extraCountryList = countries.extraCountries
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const mergedCountries = Array.from(
        new Set([...countries.selectedCountries, ...extraCountryList])
      );

      const primaryProductName = products[0]?.productName?.trim() || "";
      const primaryDirection = countries.directions[0] || "Export";
      const priorityRankings = mergedCountries.map((countryName) => ({
        country: countryName,
        agreementGroup: FTA_AGREEMENT_BY_COUNTRY[countryName] || "Other Global Market",
        direction: primaryDirection,
        priority: "High",
        targetProduct: primaryProductName,
      }));

      const sanitizedProducts = products.map(({ files, ...rest }) => ({
        ...rest,
        description: rest.modelGrade || "",
        countryOfOrigin: rest.countryOfOrigin || company.countryOfRegistration,
        volume: {
          ...rest.volume,
          expectedVolume: rest.capacity?.monthlyCapacity || "",
        },
      }));

      const payload = {
        company: {
          legalName: company.legalName.trim(),
          countryOfRegistration: company.countryOfRegistration,
          website: company.website.trim(),
          email: company.email.trim(),
          contactNumber: `${company.countryCode} ${company.contactNumber.trim()}`,
          mobileNumber: company.contactNumber.trim(),
          registeredAddress: company.registeredAddress.trim(),
          keyManagementContact: company.keyManagementContact.trim(),
          indianFields: {
            gstin: company.indianFields.gstin.trim().toUpperCase(),
            iec: company.indianFields.iec.trim().toUpperCase(),
          },
          internationalFields: {
            taxId: company.internationalFields.taxId.trim(),
          },
        },
        business: {
          categories: business.categories,
          involvedInIntlTrade: business.involvedInIntlTrade,
        },
        products: sanitizedProducts,
        commercial: {
          currency: commercial.currency,
          paymentTerms: commercial.paymentTerms,
          preferredPaymentTerm: commercial.paymentTerms[0] || "",
          incoterms: commercial.incoterms,
        },
        countries: {
          directions: countries.directions,
          selectedCountries: mergedCountries,
          priorityRankings,
          ftaReadiness: {},
        },
        certifications,
        partnerships: { interests: [] },
        consent,
        dpdpConsent: consent.essentialConsent,
        dpdpConsentAt: consent.dpdpConsentAt || new Date().toISOString(),
      };

      const formData = new FormData();
      formData.append("payload", JSON.stringify(payload));

      products.forEach((prod, idx) => {
        if (prod.files?.datasheet) {
          formData.append(`productFiles_${idx}_datasheet`, prod.files.datasheet);
        }
      });

      if (docFiles.companyProfile) {
        formData.append("doc_companyProfile", docFiles.companyProfile);
      }

      const res = await fetch("/api/global-trade-connect/register", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(
          data.message || "Failed to submit Global Trade Connect registration."
        );
        return;
      }

      onClose();
      await Swal.fire({
        icon: "success",
        title: "Global Trade Connect Registration Submitted",
        html: `<p style="margin:0 0 8px;">Thank you for registering <strong>${escapeHtml(company.legalName)}</strong>.</p>
               <p style="margin:0 0 8px;">Reference ID: <strong>${escapeHtml(data.referenceId)}</strong></p>
               <p style="margin:0;color:#475569;font-size:13.5px;">A confirmation email has been sent to <strong>${escapeHtml(company.email)}</strong>. Our trade facilitation team will review your profile and contact you back shortly.</p>`,
        confirmButtonColor: "#062f63",
      });
    } catch {
      setErrorMsg("Failed to communicate with backend server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="gtc-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="gtc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gtc-modal-heading"
      >
        <div className="gtc-modal-head">
          <div>
            <h2 id="gtc-modal-heading">Global Trade Connect — Vendor Registration</h2>
            <p>
              Quick 4-step registration for Indian &amp; international manufacturers, exporters, and buyers
            </p>
          </div>
          <button
            type="button"
            className="gtc-modal-close"
            onClick={onClose}
            aria-label="Close Global Trade Connect registration"
            disabled={submitting}
          >
            <X size={18} />
          </button>
        </div>

        <div className="gtc-stepper" role="tablist" aria-label="Registration steps">
          {STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={step === idx}
              className={`gtc-step-btn ${step === idx ? "is-active" : ""} ${
                idx < step ? "is-done" : ""
              }`}
              onClick={() => handleStepClick(idx)}
            >
              {idx < step && <Check size={13} />}
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
        >
          <div className="gtc-modal-body">
            {errorMsg && <div className="gtc-error-banner">{errorMsg}</div>}

            {step === 0 && (
              <div>
                <h3 className="gtc-sec-title">Section 1 — Company Identity &amp; Business Role</h3>
                <p className="gtc-sec-sub">
                  Essential company contact details and trade role. Only starred fields are mandatory.
                </p>

                <div className="gtc-grid-2">
                  <div className="gtc-field">
                    <label htmlFor="gtc-legal-name">
                      Company Legal Name <em>*</em>
                    </label>
                    <input
                      id="gtc-legal-name"
                      type="text"
                      required
                      className={getFieldErr(0, "legalName") ? "gtc-input-invalid" : ""}
                      placeholder="Registered company name"
                      value={company.legalName}
                      onChange={(e) => {
                        markTouched("legalName");
                        setCompany({ ...company, legalName: e.target.value });
                      }}
                    />
                    {getFieldErr(0, "legalName") && (
                      <span className="gtc-field-error" role="alert">
                        {getFieldErr(0, "legalName")}
                      </span>
                    )}
                  </div>

                  <div className="gtc-field">
                    <label htmlFor="gtc-country">
                      Country of Registration <em>*</em>
                    </label>
                    <select
                      id="gtc-country"
                      value={company.countryOfRegistration}
                      onChange={(e) => {
                        const nextCountry = e.target.value;
                        setCompany((prev) => ({
                          ...prev,
                          countryOfRegistration: nextCountry,
                          countryCode:
                            DEFAULT_DIAL_BY_COUNTRY[nextCountry] ||
                            prev.countryCode,
                        }));
                      }}
                    >
                      {COUNTRY_LIST.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="gtc-field">
                    <label htmlFor="gtc-email">
                      Official Company Email <em>*</em>
                    </label>
                    <input
                      id="gtc-email"
                      type="email"
                      required
                      className={getFieldErr(0, "email") ? "gtc-input-invalid" : ""}
                      placeholder="trade@company.com"
                      value={company.email}
                      onChange={(e) => {
                        markTouched("email");
                        setCompany({ ...company, email: e.target.value });
                      }}
                    />
                    {getFieldErr(0, "email") && (
                      <span className="gtc-field-error" role="alert">
                        {getFieldErr(0, "email")}
                      </span>
                    )}
                  </div>

                  <div className="gtc-field">
                    <label htmlFor="gtc-contact">
                      Contact Number (10-digit Mobile) <em>*</em>
                    </label>
                    <div style={{ display: "flex", gap: 8, width: "100%" }}>
                      <select
                        aria-label="Country code"
                        value={company.countryCode}
                        onChange={(e) =>
                          setCompany({ ...company, countryCode: e.target.value })
                        }
                        style={{ flex: "0 0 128px", minWidth: 0 }}
                      >
                        {COUNTRY_DIAL_CODES.map((dial) => (
                          <option key={dial.code} value={dial.code}>
                            {dial.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="gtc-contact"
                        type="tel"
                        inputMode="numeric"
                        required
                        className={getFieldErr(0, "contactNumber") ? "gtc-input-invalid" : ""}
                        placeholder="10-digit mobile number"
                        value={company.contactNumber}
                        onChange={(e) => {
                          markTouched("contactNumber");
                          setCompany({
                            ...company,
                            contactNumber: e.target.value,
                          });
                        }}
                        style={{ flex: 1, minWidth: 0 }}
                      />
                    </div>
                    {getFieldErr(0, "contactNumber") && (
                      <span className="gtc-field-error" role="alert">
                        {getFieldErr(0, "contactNumber")}
                      </span>
                    )}
                  </div>

                  <div className="gtc-field">
                    <label htmlFor="gtc-key-contact">Key Contact (Name &amp; Role)</label>
                    <input
                      id="gtc-key-contact"
                      type="text"
                      placeholder="e.g. Rajesh Kulkarni, Export Director"
                      value={company.keyManagementContact}
                      onChange={(e) =>
                        setCompany({
                          ...company,
                          keyManagementContact: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="gtc-field">
                    <label htmlFor="gtc-website">Company Website</label>
                    <input
                      id="gtc-website"
                      type="text"
                      className={getFieldErr(0, "website") ? "gtc-input-invalid" : ""}
                      placeholder="https://www.company.com"
                      value={company.website}
                      onChange={(e) => {
                        markTouched("website");
                        setCompany({ ...company, website: e.target.value });
                      }}
                    />
                    {getFieldErr(0, "website") && (
                      <span className="gtc-field-error" role="alert">
                        {getFieldErr(0, "website")}
                      </span>
                    )}
                  </div>

                  <div className="gtc-field gtc-span-full">
                    <label htmlFor="gtc-reg-address">Registered Address</label>
                    <input
                      id="gtc-reg-address"
                      type="text"
                      placeholder="City, State/Province, Country"
                      value={company.registeredAddress}
                      onChange={(e) =>
                        setCompany({
                          ...company,
                          registeredAddress: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                {isIndia ? (
                  <div className="gtc-subpanel">
                    <div className="gtc-subpanel-head">
                      <h4>Indian Company Statutory Credentials</h4>
                    </div>
                    <div className="gtc-grid-2">
                      <div className="gtc-field">
                        <label htmlFor="gtc-gstin">GSTIN</label>
                        <input
                          id="gtc-gstin"
                          type="text"
                          maxLength={15}
                          className={getFieldErr(0, "gstin") ? "gtc-input-invalid" : ""}
                          placeholder="15-digit GSTIN (optional)"
                          value={company.indianFields.gstin}
                          onChange={(e) => {
                            markTouched("gstin");
                            setCompany({
                              ...company,
                              indianFields: {
                                ...company.indianFields,
                                gstin: e.target.value.toUpperCase(),
                              },
                            });
                          }}
                        />
                        {getFieldErr(0, "gstin") && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(0, "gstin")}
                          </span>
                        )}
                      </div>
                      <div className="gtc-field">
                        <label htmlFor="gtc-iec">IEC (Import Export Code)</label>
                        <input
                          id="gtc-iec"
                          type="text"
                          maxLength={10}
                          className={getFieldErr(0, "iec") ? "gtc-input-invalid" : ""}
                          placeholder="10-digit IEC if applicable"
                          value={company.indianFields.iec}
                          onChange={(e) => {
                            markTouched("iec");
                            setCompany({
                              ...company,
                              indianFields: {
                                ...company.indianFields,
                                iec: e.target.value.toUpperCase(),
                              },
                            });
                          }}
                        />
                        {getFieldErr(0, "iec") && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(0, "iec")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="gtc-subpanel">
                    <div className="gtc-subpanel-head">
                      <h4>International Company Tax &amp; Trade Credentials</h4>
                    </div>
                    <div className="gtc-field">
                      <label htmlFor="gtc-intl-tax">
                        Tax / VAT / Company Registration No.
                      </label>
                      <input
                        id="gtc-intl-tax"
                        type="text"
                        placeholder="VAT / Tax ID / Business Registration No. (optional)"
                        value={company.internationalFields.taxId}
                        onChange={(e) =>
                          setCompany({
                            ...company,
                            internationalFields: {
                              ...company.internationalFields,
                              taxId: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>
                      Nature of Business <em style={{ color: "#e54d18", fontStyle: "normal" }}>*</em>
                    </h4>
                    <span className="gtc-badge-count">
                      {business.categories.length} categories selected
                    </span>
                  </div>
                  <div className="gtc-check-grid">
                    {BUSINESS_CATEGORIES.map((cat) => {
                      const selected = business.categories.includes(cat);
                      return (
                        <label
                          key={cat}
                          className={`gtc-check-chip ${selected ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => {
                              markTouched("businessCategories");
                              setBusiness({
                                ...business,
                                categories: toggleInArray(business.categories, cat),
                              });
                            }}
                          />
                          <span>{cat}</span>
                        </label>
                      );
                    })}
                  </div>
                  {getFieldErr(0, "businessCategories") && (
                    <span className="gtc-field-error" role="alert" style={{ display: "block", marginTop: 6 }}>
                      {getFieldErr(0, "businessCategories")}
                    </span>
                  )}

                  <label className="gtc-check-chip" style={{ marginTop: 10 }}>
                    <input
                      type="checkbox"
                      checked={business.involvedInIntlTrade}
                      onChange={(e) =>
                        setBusiness({
                          ...business,
                          involvedInIntlTrade: e.target.checked,
                        })
                      }
                    />
                    <span>Currently involved in international import / export trade</span>
                  </label>
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h3 className="gtc-sec-title">Section 2 — Product Portfolio</h3>
                <p className="gtc-sec-sub">
                  Add one or more products you supply or wish to source, with HS codes and capacity.
                </p>

                {products.map((prod, idx) => (
                  <div key={idx} className="gtc-repeater-card">
                    <div className="gtc-subpanel-head">
                      <h4>Product #{idx + 1}</h4>
                      {products.length > 1 && (
                        <button
                          type="button"
                          className="gtc-btn-danger-sm"
                          onClick={() =>
                            setProducts((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <div className="gtc-grid-3">
                      <div className="gtc-field">
                        <label htmlFor={`gtc-product-name-${idx}`}>
                          Product Name <em>*</em>
                        </label>
                        <input
                          id={`gtc-product-name-${idx}`}
                          type="text"
                          className={
                            getFieldErr(1, `prod_${idx}_productName`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          placeholder="e.g. PVC Resin K67"
                          value={prod.productName}
                          onChange={(e) =>
                            updateProductField(idx, "productName", e.target.value)
                          }
                        />
                        {getFieldErr(1, `prod_${idx}_productName`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_productName`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field">
                        <label htmlFor={`gtc-product-category-${idx}`}>
                          Product Category <em>*</em>
                        </label>
                        <select
                          id={`gtc-product-category-${idx}`}
                          className={
                            getFieldErr(1, `prod_${idx}_category`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          value={prod.category}
                          onChange={(e) =>
                            updateProductField(idx, "category", e.target.value)
                          }
                        >
                          <option value="">
                            {loadingCategories
                              ? "Loading categories..."
                              : "Select Product Category"}
                          </option>
                          {productCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {getFieldErr(1, `prod_${idx}_category`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_category`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field">
                        <label htmlFor={`gtc-hs-code-${idx}`}>
                          HS Code (6 or 8 digits) <em>*</em>
                        </label>
                        <input
                          id={`gtc-hs-code-${idx}`}
                          type="text"
                          inputMode="numeric"
                          className={
                            getFieldErr(1, `prod_${idx}_hsCode`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          placeholder="e.g. 390410 or 39041000"
                          value={prod.hsCode}
                          onChange={(e) =>
                            updateProductField(idx, "hsCode", e.target.value)
                          }
                        />
                        {getFieldErr(1, `prod_${idx}_hsCode`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_hsCode`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field gtc-span-full">
                        <label>Grade / Key Specifications</label>
                        <input
                          type="text"
                          placeholder="Grade, technical specs, packaging or applicable standard"
                          value={prod.modelGrade}
                          onChange={(e) =>
                            updateProductField(idx, "modelGrade", e.target.value)
                          }
                        />
                      </div>

                      <div className="gtc-field">
                        <label htmlFor={`gtc-monthly-cap-${idx}`}>
                          Monthly Capacity / Available Qty
                        </label>
                        <input
                          id={`gtc-monthly-cap-${idx}`}
                          type="text"
                          inputMode="decimal"
                          className={
                            getFieldErr(1, `prod_${idx}_monthlyCapacity`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          placeholder="e.g. 500"
                          value={prod.capacity.monthlyCapacity}
                          onChange={(e) =>
                            updateProductNested(
                              idx,
                              "capacity",
                              "monthlyCapacity",
                              e.target.value
                            )
                          }
                        />
                        {getFieldErr(1, `prod_${idx}_monthlyCapacity`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_monthlyCapacity`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field">
                        <label htmlFor={`gtc-moq-${idx}`}>
                          Minimum Order Quantity (MOQ)
                        </label>
                        <input
                          id={`gtc-moq-${idx}`}
                          type="text"
                          inputMode="decimal"
                          className={
                            getFieldErr(1, `prod_${idx}_moq`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          placeholder="e.g. 25"
                          value={prod.capacity.moq}
                          onChange={(e) =>
                            updateProductNested(idx, "capacity", "moq", e.target.value)
                          }
                        />
                        {getFieldErr(1, `prod_${idx}_moq`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_moq`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field">
                        <label htmlFor={`gtc-product-uom-${idx}`}>Unit (UOM)</label>
                        <select
                          id={`gtc-product-uom-${idx}`}
                          className={
                            getFieldErr(1, `prod_${idx}_uom`)
                              ? "gtc-input-invalid"
                              : ""
                          }
                          value={prod.volume.uom}
                          onChange={(e) =>
                            updateProductNested(idx, "volume", "uom", e.target.value)
                          }
                        >
                          <option value="">
                            {loadingUoms ? "Loading units..." : "Select Unit"}
                          </option>
                          {uomOptions.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        {getFieldErr(1, `prod_${idx}_uom`) && (
                          <span className="gtc-field-error" role="alert">
                            {getFieldErr(1, `prod_${idx}_uom`)}
                          </span>
                        )}
                      </div>

                      <div className="gtc-field gtc-span-full">
                        <label>Datasheet / Brochure (PDF or Image, Optional)</label>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          onChange={(e) =>
                            updateProductFile(idx, e.target.files?.[0] || null)
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="gtc-btn-outline"
                  onClick={() =>
                    setProducts((prev) => [
                      ...prev,
                      createEmptyProduct(company.countryOfRegistration),
                    ])
                  }
                >
                  <Plus size={15} />
                  <span>Add Product</span>
                </button>
              </div>
            )}

            {step === 2 && (
              <div>
                <h3 className="gtc-sec-title">Section 3 — Target Markets &amp; Commercial Terms</h3>
                <p className="gtc-sec-sub">
                  Select target export/import countries, preferred payment terms, and Incoterms.
                </p>

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>Trade Direction</h4>
                  </div>
                  <div className="gtc-check-grid">
                    {TRADE_DIRECTIONS.map((dir) => {
                      const selected = countries.directions.includes(dir);
                      return (
                        <label
                          key={dir}
                          className={`gtc-check-chip ${selected ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => {
                              markTouched("directions");
                              setCountries({
                                ...countries,
                                directions: toggleInArray(countries.directions, dir),
                              });
                            }}
                          />
                          <span>{dir}</span>
                        </label>
                      );
                    })}
                  </div>
                  {getFieldErr(2, "directions") && (
                    <span className="gtc-field-error" role="alert" style={{ display: "block", marginTop: 6 }}>
                      {getFieldErr(2, "directions")}
                    </span>
                  )}
                </div>

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>Target Countries / FTA Markets</h4>
                    <span className="gtc-badge-count">
                      {countries.selectedCountries.length} selected
                    </span>
                  </div>

                  <div className="gtc-field" style={{ marginBottom: 10 }}>
                    <input
                      id="gtc-country-search"
                      type="text"
                      aria-label="Filter target countries or FTA agreements"
                      placeholder="Filter countries or FTA (e.g. UAE, Vietnam, ASEAN, EFTA, SAFTA)..."
                      value={countryFilter}
                      onChange={(e) => setCountryFilter(e.target.value)}
                    />
                  </div>

                  {FTA_MARKET_GROUPS.map((grp) => {
                    const q = countryFilter.trim().toLowerCase();
                    const visibleCountries = q
                      ? grp.countries.filter(
                          (c) =>
                            c.name.toLowerCase().includes(q) ||
                            c.tag.toLowerCase().includes(q) ||
                            grp.group.toLowerCase().includes(q)
                        )
                      : grp.countries;
                    if (visibleCountries.length === 0) return null;

                    const groupNames = visibleCountries.map((c) => c.name);
                    const allSelectedInGroup = groupNames.every((name) =>
                      countries.selectedCountries.includes(name)
                    );

                    return (
                      <div key={grp.group} className="gtc-fta-group">
                        <div className="gtc-fta-group-head">
                          <h5>{grp.group}</h5>
                          <button
                            type="button"
                            className="gtc-fta-toggle-btn"
                            onClick={() => {
                              setCountries((prev) => ({
                                ...prev,
                                selectedCountries: allSelectedInGroup
                                  ? prev.selectedCountries.filter(
                                      (name) => !groupNames.includes(name)
                                    )
                                  : Array.from(
                                      new Set([
                                        ...prev.selectedCountries,
                                        ...groupNames,
                                      ])
                                    ),
                              }));
                            }}
                          >
                            {allSelectedInGroup ? "Clear Group" : "Select All"}
                          </button>
                        </div>
                        <div className="gtc-country-grid">
                          {visibleCountries.map((c) => {
                            const selected = countries.selectedCountries.includes(
                              c.name
                            );
                            return (
                              <label
                                key={c.name}
                                className={`gtc-check-chip ${
                                  selected ? "is-selected" : ""
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={c.name}
                                  checked={selected}
                                  onChange={() =>
                                    setCountries({
                                      ...countries,
                                      selectedCountries: toggleInArray(
                                        countries.selectedCountries,
                                        c.name
                                      ),
                                    })
                                  }
                                />
                                <span>{c.name}</span>
                                <span className="gtc-fta-tag" aria-hidden="true">
                                  {c.tag}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  <div className="gtc-field" style={{ marginTop: 12 }}>
                    <label htmlFor="gtc-extra-countries">
                      Additional Target Countries (Optional)
                    </label>
                    <input
                      id="gtc-extra-countries"
                      type="text"
                      placeholder="e.g. Kenya, Egypt, Chile (comma-separated)"
                      value={countries.extraCountries}
                      onChange={(e) =>
                        setCountries({ ...countries, extraCountries: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>Commercial &amp; Payment Preferences</h4>
                  </div>

                  <div className="gtc-field" style={{ maxWidth: 260, marginBottom: 12 }}>
                    <label htmlFor="gtc-currency">
                      Preferred Currency <em>*</em>
                    </label>
                    <select
                      id="gtc-currency"
                      className={getFieldErr(2, "currency") ? "gtc-input-invalid" : ""}
                      value={commercial.currency}
                      onChange={(e) => {
                        markTouched("currency");
                        setCommercial({ ...commercial, currency: e.target.value });
                      }}
                    >
                      <option value="">
                        {loadingCurrencies
                          ? "Loading currencies..."
                          : "Select Currency"}
                      </option>
                      {currencyOptions.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                    {getFieldErr(2, "currency") && (
                      <span className="gtc-field-error" role="alert">
                        {getFieldErr(2, "currency")}
                      </span>
                    )}
                  </div>

                  <label
                    style={{
                      display: "block",
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#334155",
                      marginBottom: 6,
                    }}
                  >
                    Acceptable Payment Terms
                  </label>
                  <div className="gtc-check-grid" style={{ marginBottom: 12 }}>
                    {PAYMENT_TERMS.map((term) => {
                      const selected = commercial.paymentTerms.includes(term);
                      return (
                        <label
                          key={term}
                          className={`gtc-check-chip ${selected ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              setCommercial({
                                ...commercial,
                                paymentTerms: toggleInArray(
                                  commercial.paymentTerms,
                                  term
                                ),
                              })
                            }
                          />
                          <span>{term}</span>
                        </label>
                      );
                    })}
                  </div>

                  <label
                    style={{
                      display: "block",
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#334155",
                      marginBottom: 6,
                    }}
                  >
                    Preferred Incoterms
                  </label>
                  <div className="gtc-grid-3">
                    {INCOTERMS.map((inc) => {
                      const selected = commercial.incoterms.includes(inc);
                      return (
                        <label
                          key={inc}
                          className={`gtc-check-chip ${selected ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              setCommercial({
                                ...commercial,
                                incoterms: toggleInArray(commercial.incoterms, inc),
                              })
                            }
                          />
                          <span>{inc}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>Quality Certifications (Optional)</h4>
                  </div>
                  <div className="gtc-check-grid">
                    {CERTIFICATIONS_LIST.map((cert) => {
                      const selected = certifications.selected.includes(cert);
                      return (
                        <label
                          key={cert}
                          className={`gtc-check-chip ${selected ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              setCertifications({
                                ...certifications,
                                selected: toggleInArray(
                                  certifications.selected,
                                  cert
                                ),
                              })
                            }
                          />
                          <span>{cert}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h3 className="gtc-sec-title">Section 4 — Verification &amp; Final Submit</h3>
                <p className="gtc-sec-sub">
                  Optionally attach a company profile or registration certificate, confirm the declaration, and submit.
                </p>

                <div className="gtc-field" style={{ marginBottom: 16 }}>
                  <label htmlFor="gtc-company-doc">
                    Company Profile / Registration Document (PDF or Image, Optional)
                  </label>
                  <input
                    id="gtc-company-doc"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) =>
                      setDocFiles({
                        ...docFiles,
                        companyProfile: e.target.files?.[0] || null,
                      })
                    }
                  />
                </div>

                <div className="gtc-subpanel">
                  <div className="gtc-subpanel-head">
                    <h4>
                      <ShieldCheck
                        size={16}
                        style={{
                          verticalAlign: "text-bottom",
                          marginRight: 6,
                          color: "#0e7c86",
                        }}
                      />
                      GLOBAL TRADE CONNECT — Company Registration Declaration
                    </h4>
                  </div>
                  <p
                    style={{
                      fontSize: 12.5,
                      lineHeight: 1.55,
                      color: "#334155",
                      margin: "0 0 12px",
                    }}
                  >
                    I/We declare that all submitted company, product, HS code, capacity and
                    commercial details are accurate, and confirm authorization to represent
                    the company on Synergy5M LLP&apos;s Global Trade Connect platform.
                    Registration does not guarantee orders, payment realization, or
                    preferential customs duty.
                  </p>

                  <label className="gtc-check-chip" style={{ marginBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={consent.platformDeclaration}
                      onChange={(e) => {
                        markTouched("platformDeclaration");
                        setConsent({
                          ...consent,
                          platformDeclaration: e.target.checked,
                        });
                      }}
                    />
                    <span>
                      I agree to the Platform Declaration and authorize Synergy5M LLP to
                      share relevant business and product details for verified international
                      trade facilitation. *
                    </span>
                  </label>
                  {getFieldErr(3, "platformDeclaration") && (
                    <span className="gtc-field-error" role="alert" style={{ display: "block", marginBottom: 8 }}>
                      {getFieldErr(3, "platformDeclaration")}
                    </span>
                  )}

                  <DpdpConsentField
                    checked={consent.essentialConsent}
                    onChange={(e) => {
                      markTouched("essentialConsent");
                      setConsent({
                        ...consent,
                        essentialConsent: e.target.checked,
                        dpdpConsentAt: e.target.checked
                          ? new Date().toISOString()
                          : null,
                      });
                    }}
                    onOpenLegal={onOpenLegal}
                  />
                  {getFieldErr(3, "essentialConsent") && (
                    <span className="gtc-field-error" role="alert" style={{ display: "block", marginTop: 4 }}>
                      {getFieldErr(3, "essentialConsent")}
                    </span>
                  )}

                  <label className="gtc-check-chip" style={{ marginTop: 8 }}>
                    <input
                      type="checkbox"
                      checked={consent.marketingConsent}
                      onChange={(e) =>
                        setConsent({
                          ...consent,
                          marketingConsent: e.target.checked,
                        })
                      }
                    />
                    <span>
                      Optional: I consent to receiving relevant international trade enquiries
                      and business opportunity notifications by email, phone, or WhatsApp.
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="gtc-modal-foot">
            <button
              type="button"
              className="gtc-btn-outline"
              onClick={() => {
                setErrorMsg("");
                if (step === 0) onClose();
                else setStep((prev) => prev - 1);
              }}
              disabled={submitting}
            >
              <ArrowLeft size={15} />
              <span>{step === 0 ? "Cancel" : "Previous Step"}</span>
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                Step {step + 1} of {STEPS.length}
              </span>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  className="gtc-btn-submit"
                  onClick={handleNext}
                >
                  <span>Save &amp; Next</span>
                  <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  type="submit"
                  className="gtc-btn-submit"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={15} className="gtc-spin" />
                      <span>Submitting Registration...</span>
                    </>
                  ) : (
                    <>
                      <Globe2 size={15} />
                      <span>Submit Global Trade Registration</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
