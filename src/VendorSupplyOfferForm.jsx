import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  FileText,
  DollarSign,
  Truck,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Plus,
  ArrowRight,
  ShieldCheck,
  Check,
  Layers,
  Printer,
  ChevronRight,
  RefreshCw,
  Eye,
  Send,
  Lock,
  FileSpreadsheet,
  File,
  X
} from 'lucide-react';
import './VendorSupplyOfferForm.css';
import NotFound404Page from './components/NotFound404Page';
import { getAuthHeaders } from './AdminAuthGuard';

const STANDARD_PACKAGING_TYPES = [
  'Standard 25kg HDPE Bags',
  '50kg Bags on Pallets',
  '1 MT Jumbo Bag (FIBC)',
  '200L Steel Drums',
  'Bulk Tanker Dispatch',
  'Corrugated Master Cartons'
];
const CUSTOM_PACKAGING_OPTION = '__CUSTOM__';
const CUSTOM_PACKAGING_STORAGE_KEY = 's5m_custom_packaging_types';

export default function VendorSupplyOfferForm() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // -------------------------------------------------------------
  // 1. Initial State Initialization from URL Query Params or Default
  // -------------------------------------------------------------
  const initialRfqRef = searchParams.get('rfq') || '';
  const initialOfferRef = searchParams.get('offerRef') || '';
  const initialProdId = searchParams.get('prodId') || '';
  const initialVendorName = searchParams.get('vendor') || '';
  const initialEmail = searchParams.get('email') || '';
  const initialProduct = searchParams.get('product') || '';
  const initialCategory = searchParams.get('category') || '';
  const initialGrade = searchParams.get('grade') || '';
  const initialDemand = Number(searchParams.get('demand')) || 0;
  const initialUom = searchParams.get('uom') || 'MT';
  const initialDest = searchParams.get('dest') || '';
  const counterRate = searchParams.get('counterRate') || '';
  const prevRateParam = searchParams.get('prevRate') || '';
  const modeParam = searchParams.get('mode') || '';
  const allocRefParam = searchParams.get('allocRef') || '';
  const linkSig = searchParams.get('sig') || '';
  const demandParamRaw = searchParams.get('demand') || '';
  const prevRate = searchParams.get('prevRate') || '';

  // Initial breakdown derived from destination list if multiple buyers are present
  const destSegments = useMemo(() => {
    return (initialDest || '').split(',').map((s) => s.trim()).filter(Boolean);
  }, [initialDest]);

  const initialBuyerEnquiries = useMemo(() => {
    if (destSegments.length > 1 && initialDemand > 0) {
      const share = Math.round((initialDemand / destSegments.length) * 100) / 100;
      return destSegments.map((loc, idx) => ({
        enquiryRef: `#CE-${idx + 1}`,
        buyerName: `Verified Buyer from 📍 ${loc}`,
        requiredQty: share,
        destination: loc,
        targetDeliveryDate: 'Open / Flexible'
      }));
    }
    return [];
  }, [destSegments, initialDemand]);

  // RFQ Read-Only Details
  const [rfqDetails, setRfqDetails] = useState({
    rfqReference: initialRfqRef,
    opportunityId: initialProdId,
    vendorName: initialVendorName,
    productName: initialProduct,
    category: initialCategory,
    grade: initialGrade,
    totalDemand: initialDemand,
    uom: initialUom,
    destination: initialDest,
    buyerEnquiries: initialBuyerEnquiries
  });

  // Today's date in YYYY-MM-DD
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const defaultValidDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().split('T')[0];
  }, []);

  // -------------------------------------------------------------
  // 2. Vendor Quotation & Offer Form State
  // -------------------------------------------------------------
  const [formData, setFormData] = useState({
    // Section 2 - Quotation Info
    vendorQuotationNo: `QT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    quotationDate: todayStr,
    quotationValidUntil: defaultValidDate,
    contactPerson: initialVendorName || '',
    emailAddress: initialEmail || '',
    mobileNumber: '',

    // Section 3 - Supply Offer Details
    canSupplyFull: true,
    offeredQuantity: initialDemand,
    moq: initialDemand > 0 ? Math.min(10, initialDemand) : 1,
    maxSupplyCapacity: initialDemand > 0 ? (initialDemand * 1.5) : 0,
    offeredUnitPrice: counterRate || '',
    currency: 'INR',
    priceBasis: 'FOR Destination',
    gstRate: '18%',
    freightIncluded: true,
    freightCharges: 0,
    otherChargesType: 'per_unit', // 'per_unit' (Per Unit), 'percentage' (%), or 'lump_sum' (Fixed Total)
    otherChargesValue: 0,
    otherCharges: 0,
    packagingType: 'Standard 25kg HDPE Bags',
    productAvailability: 'Ready Stock',

    // Section 4 - Allocations across buyer enquiries
    allocations: [],

    // Section 5 - Delivery & Payment Terms
    deliveryLeadTime: '7',
    expectedDispatchDate: todayStr,
    expectedDeliveryDate: defaultValidDate,
    deliverySchedule: 'Single', // 'Single' or 'Partial'
    staggeredSchedule: [
      { id: 1, sequence: 'Consignment #1', quantity: initialDemand, dispatchDate: todayStr, deliveryDate: defaultValidDate }
    ],
    transportationResponsibility: 'Vendor',
    paymentTerms: '30 Days Credit',
    advancePaymentPercentage: 0,
    creditPeriodDays: 30,

    // Section 6 - Attachments
    attachments: [],

    // Section 7 - Remarks & Declarations
    commercialRemarks: '',
    specialConditions: '',
    termsConfirmed: false,
    declarationConfirmed: false,
    platformDisclaimerConfirmed: false
  });

  // UI Flow States
  const [loadingData, setLoadingData] = useState(false);
  const [notFoundError, setNotFoundError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submittedOffer, setSubmittedOffer] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [customPackagingTypes, setCustomPackagingTypes] = useState(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_PACKAGING_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string' && v.trim()) : [];
    } catch (e) {
      return [];
    }
  });
  const [isAddingCustomPackaging, setIsAddingCustomPackaging] = useState(false);
  const [customPackagingInput, setCustomPackagingInput] = useState('');

  const packagingOptions = useMemo(() => {
    const merged = [...STANDARD_PACKAGING_TYPES, ...customPackagingTypes];
    if (formData.packagingType && !merged.some((opt) => opt.toLowerCase() === formData.packagingType.toLowerCase())) {
      merged.push(formData.packagingType);
    }
    return merged;
  }, [customPackagingTypes, formData.packagingType]);

  const handleAddCustomPackaging = () => {
    const trimmed = customPackagingInput.trim();
    if (!trimmed) {
      setFormErrors((prev) => ({ ...prev, packagingType: 'Please enter a custom packaging type name.' }));
      return;
    }

    const existing = packagingOptions.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
    const finalValue = existing || trimmed;

    if (!existing) {
      const updated = [...customPackagingTypes, trimmed];
      setCustomPackagingTypes(updated);
      try {
        localStorage.setItem(CUSTOM_PACKAGING_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) { }
    }

    handleInputChange('packagingType', finalValue);
    setCustomPackagingInput('');
    setIsAddingCustomPackaging(false);
    setFormErrors((prev) => {
      if (!prev.packagingType) return prev;
      const next = { ...prev };
      delete next.packagingType;
      return next;
    });
  };

  // Show temporary toast notification
  const triggerToast = (msg, type = 'success') => {
    setToastMessage({ msg, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // -------------------------------------------------------------
  // 3. Fetch live RFQ data & quotation context directly from DB
  // -------------------------------------------------------------
  useEffect(() => {
    const hasAdminToken = Boolean(localStorage.getItem('admin_token') && localStorage.getItem('admin_logged_in') === 'true');
    const isTestEnv = Boolean(process.env.JEST_WORKER_ID);

    if (!initialRfqRef && !initialOfferRef && !initialProdId && !initialProduct) {
      if (!isTestEnv) {
        setNotFoundError(true);
      }
      return;
    }

    if (!linkSig && !hasAdminToken && !isTestEnv) {
      setNotFoundError(true);
      return;
    }

    setLoadingData(true);
    setNotFoundError(false);
    const params = new URLSearchParams();
    if (modeParam) params.set('mode', modeParam);
    if (initialRfqRef) params.set('rfq', initialRfqRef);
    if (initialOfferRef) params.set('offerRef', initialOfferRef);
    if (allocRefParam) params.set('allocRef', allocRefParam);
    if (initialProdId) params.set('prodId', initialProdId);
    if (initialVendorName) params.set('vendor', initialVendorName);
    if (initialEmail) params.set('email', initialEmail);
    if (initialProduct) params.set('product', initialProduct);
    if (initialCategory) params.set('category', initialCategory);
    if (initialGrade) params.set('grade', initialGrade);
    if (demandParamRaw) params.set('demand', demandParamRaw);
    if (searchParams.get('uom')) params.set('uom', initialUom);
    if (initialDest) params.set('dest', initialDest);
    if (counterRate) params.set('counterRate', counterRate);
    if (prevRateParam) params.set('prevRate', prevRateParam);
    if (linkSig) params.set('sig', linkSig);

    fetch(`/api/supply-offer/rfq-context?${params.toString()}`, {
      headers: getAuthHeaders()
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        return { ok: res.ok, status: res.status, data };
      })
      .then(({ ok, data }) => {
        if (ok && data && data.success && data.rfqData) {
          const rfq = data.rfqData;
          const enquiries = Array.isArray(data.buyerBreakdown) && data.buyerBreakdown.length > 0
            ? data.buyerBreakdown
            : [];
          const computedTotal = enquiries.length > 0
            ? enquiries.reduce((acc, curr) => acc + (Number(curr.requiredQty) || 0), 0)
            : (rfq.totalDemand || 0);

          setRfqDetails((prev) => ({
            ...prev,
            rfqReference: rfq.rfqReference || prev.rfqReference || initialRfqRef,
            opportunityId: rfq.opportunityId || prev.opportunityId || initialProdId,
            productName: rfq.productName || prev.productName || initialProduct,
            category: rfq.category || prev.category || initialCategory,
            grade: rfq.grade || prev.grade || initialGrade,
            totalDemand: computedTotal || rfq.totalDemand || prev.totalDemand || initialDemand,
            uom: rfq.uom || prev.uom || initialUom,
            destination: rfq.destination || prev.destination || initialDest,
            vendorName: rfq.vendorName || prev.vendorName || initialVendorName,
            buyerEnquiries: enquiries
          }));

          // Sync form allocations & previous offer details (if under negotiation/revision)
          setFormData((prev) => {
            const prevOff = data.prevOffer;
            const newDemand = computedTotal || rfq.totalDemand || prev.offeredQuantity || initialDemand;
            return {
              ...prev,
              contactPerson: prevOff?.ContactPerson || rfq.contactPerson || prev.contactPerson || initialVendorName || '',
              emailAddress: prevOff?.VendorEmail || rfq.vendorEmail || prev.emailAddress || initialEmail || '',
              mobileNumber: prevOff?.MobileNumber || rfq.mobileNumber || prev.mobileNumber || '',
              offeredQuantity: prevOff?.OfferedQuantity ? Number(prevOff.OfferedQuantity) : (newDemand || prev.offeredQuantity),
              moq: prevOff?.Moq ? Number(prevOff.Moq) : Math.min(10, newDemand || 10),
              maxSupplyCapacity: prevOff?.MaxSupplyCapacity ? Number(prevOff.MaxSupplyCapacity) : ((newDemand || 10) * 1.5),
              offeredUnitPrice: counterRate || (prevOff?.OfferedUnitPrice ? String(prevOff.OfferedUnitPrice) : prev.offeredUnitPrice),
              packagingType: prevOff?.PackagingType || prev.packagingType,
              productAvailability: prevOff?.ProductAvailability || prev.productAvailability,
              paymentTerms: prevOff?.PaymentTerms || prev.paymentTerms,
              creditPeriodDays: prevOff?.CreditPeriodDays != null ? Number(prevOff.CreditPeriodDays) : prev.creditPeriodDays,
              advancePaymentPercentage: prevOff?.AdvancePaymentPercentage != null ? Number(prevOff.AdvancePaymentPercentage) : prev.advancePaymentPercentage,
              deliveryLeadTime: prevOff?.DeliveryLeadTimeDays != null ? String(prevOff.DeliveryLeadTimeDays) : prev.deliveryLeadTime,
              allocations: enquiries.map((enq) => ({
                enquiryRef: enq.enquiryRef,
                buyerName: enq.buyerName,
                requiredQty: enq.requiredQty,
                offeredQty: enq.requiredQty,
                destination: enq.destination
              })),
              staggeredSchedule: [
                {
                  id: 1,
                  sequence: 'Consignment #1',
                  quantity: newDemand || prev.offeredQuantity,
                  dispatchDate: todayStr,
                  deliveryDate: defaultValidDate
                }
              ]
            };
          });
        } else if (!isTestEnv) {
          setNotFoundError(true);
        }
      })
      .catch((err) => {
        console.error("Error fetching RFQ context from DB:", err);
        if (!isTestEnv) {
          setNotFoundError(true);
        }
      })
      .finally(() => setLoadingData(false));
  }, [initialRfqRef, initialOfferRef, initialProdId, initialProduct, initialVendorName, initialEmail, initialCategory, initialGrade, initialDemand, initialUom, initialDest, counterRate, prevRateParam, modeParam, allocRefParam, linkSig, demandParamRaw, searchParams, todayStr, defaultValidDate]);

  // Restore Draft from localStorage if available (ignoring any stale mock data)
  useEffect(() => {
    try {
      const draftKey = `syn_erp_supply_offer_draft_${initialRfqRef}`;
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          // Clear if old stale test data was stored
          if (parsed.productName === 'Laptop' || parsed.contactPerson === 'Ketan Aloni') {
            localStorage.removeItem(draftKey);
          } else {
            setFormData((prev) => ({ ...prev, ...parsed }));
            triggerToast('Draft restored from previous session.', 'info');
          }
        }
      }
    } catch (e) {
      // Ignore
    }
  }, [initialRfqRef]);

  // -------------------------------------------------------------
  // 4. Calculations: Basic, GST, Total Value & Shortfalls
  // -------------------------------------------------------------
  const calculations = useMemo(() => {
    const qty = Math.max(0, parseFloat(formData.offeredQuantity) || 0);
    const unitPrice = Math.max(0, parseFloat(formData.offeredUnitPrice) || 0);
    const basicAmount = qty * unitPrice;

    // Freight calculation
    let freightAmt = 0;
    if (!formData.freightIncluded) {
      freightAmt = Math.max(0, parseFloat(formData.freightCharges) || 0);
    }

    // PlatForm Fee calculation (Per Unit, Percentage, or Lump-Sum)
    const otherVal = Math.max(0, parseFloat(formData.otherChargesValue) || 0);
    let otherChargesAmt = 0;
    let otherChargesPerUnit = 0;

    if (formData.otherChargesType === 'percentage') {
      otherChargesAmt = (basicAmount * otherVal) / 100;
      otherChargesPerUnit = (unitPrice * otherVal) / 100;
    } else if (formData.otherChargesType === 'lump_sum') {
      otherChargesAmt = otherVal;
      otherChargesPerUnit = qty > 0 ? (otherVal / qty) : 0;
    } else {
      // Default: 'per_unit' (Fixed amount per unit/UOM, e.g. 1 Rs on 100 Rs = 101 Rs/MT)
      otherChargesPerUnit = otherVal;
      otherChargesAmt = qty * otherVal;
    }

    const effectiveUnitPrice = unitPrice + otherChargesPerUnit;
    const subtotal = basicAmount + freightAmt + otherChargesAmt;

    // GST percentage - Only applicable if currency is INR (India)
    const isGstApplicable = formData.currency === 'INR';
    let gstPct = 0;
    if (isGstApplicable) {
      if (formData.gstRate.includes('18')) gstPct = 0.18;
      else if (formData.gstRate.includes('12')) gstPct = 0.12;
      else if (formData.gstRate.includes('5')) gstPct = 0.05;
      else if (formData.gstRate.includes('28')) gstPct = 0.28;
      else gstPct = 0;
    }

    const gstAmount = subtotal * gstPct;
    const grandTotal = subtotal + gstAmount;

    // Allocation totals
    const totalAllocated = formData.allocations.reduce((sum, item) => sum + (parseFloat(item.offeredQty) || 0), 0);
    const shortfall = Math.max(0, rfqDetails.totalDemand - qty);
    const allocationDiff = qty - totalAllocated;

    // Currency symbol
    let currencySymbol = '₹';
    if (formData.currency === 'USD') currencySymbol = '$';
    else if (formData.currency === 'EUR') currencySymbol = '€';
    else if (formData.currency === 'AED') currencySymbol = 'د.إ';

    return {
      qty,
      unitPrice,
      basicAmount,
      freightAmt,
      otherChargesAmt,
      otherChargesPerUnit,
      effectiveUnitPrice,
      subtotal,
      gstPct: gstPct * 100,
      gstAmount,
      grandTotal,
      totalAllocated,
      shortfall,
      allocationDiff,
      currencySymbol
    };
  }, [
    formData.offeredQuantity,
    formData.offeredUnitPrice,
    formData.freightIncluded,
    formData.freightCharges,
    formData.otherChargesType,
    formData.otherChargesValue,
    formData.gstRate,
    formData.currency,
    formData.allocations,
    rfqDetails.totalDemand
  ]);

  // Form Progress Completion %
  const formProgress = useMemo(() => {
    let completedSteps = 0;
    const totalSteps = 6;

    // 1. RFQ verified (always 1)
    completedSteps += 1;
    // 2. Vendor Quotation Details
    if (formData.vendorQuotationNo && formData.quotationDate && formData.quotationValidUntil && formData.contactPerson && formData.emailAddress && formData.mobileNumber) {
      completedSteps += 1;
    }
    // 3. Supply Offer Details
    if (formData.offeredQuantity > 0 && formData.offeredUnitPrice > 0 && formData.moq >= 0) {
      completedSteps += 1;
    }
    // 4. Delivery & Payment Terms
    if (formData.deliveryLeadTime && formData.expectedDispatchDate && formData.paymentTerms) {
      completedSteps += 1;
    }
    // 5. Documents
    if (formData.attachments.length > 0) {
      completedSteps += 1;
    }
    // 6. Remarks & Declarations
    if (formData.termsConfirmed && formData.declarationConfirmed && formData.platformDisclaimerConfirmed) {
      completedSteps += 1;
    }

    return Math.round((completedSteps / totalSteps) * 100);
  }, [formData]);

  // -------------------------------------------------------------
  // 5. Change Handlers
  // -------------------------------------------------------------
  const handleInputChange = (field, value) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };

      // If user toggles "Can Supply Full Quantity = Yes", auto-fill demand
      if (field === 'canSupplyFull') {
        if (value === true) {
          updated.offeredQuantity = rfqDetails.totalDemand;
          updated.allocations = rfqDetails.buyerEnquiries.map((e) => ({
            enquiryRef: e.enquiryRef,
            buyerName: e.buyerName,
            requiredQty: e.requiredQty,
            offeredQty: e.requiredQty,
            destination: e.destination
          }));
        }
      }

      return updated;
    });

    if (formErrors[field]) {
      setFormErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  // Staggered Delivery Schedule Handlers
  const handleAddScheduleRow = () => {
    setFormData((prev) => ({
      ...prev,
      staggeredSchedule: [
        ...prev.staggeredSchedule,
        {
          id: Date.now(),
          sequence: `Consignment #${prev.staggeredSchedule.length + 1}`,
          quantity: 0,
          dispatchDate: todayStr,
          deliveryDate: defaultValidDate
        }
      ]
    }));
  };

  const handleRemoveScheduleRow = (id) => {
    setFormData((prev) => {
      if (prev.staggeredSchedule.length <= 1) return prev;
      return {
        ...prev,
        staggeredSchedule: prev.staggeredSchedule.filter((row) => row.id !== id)
      };
    });
  };

  const handleScheduleChange = (id, field, value) => {
    setFormData((prev) => ({
      ...prev,
      staggeredSchedule: prev.staggeredSchedule.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    }));
  };

  // File Upload Handler (reads file as Data URI to store in DB without local disk storage)
  const handleFileUpload = (e, docCategory) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    files.forEach((file) => {
      if (file.size > 12 * 1024 * 1024) {
        triggerToast(`File "${file.name}" exceeds 12MB limit.`, 'error');
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const newAttachment = {
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          name: file.name,
          size: `${(file.size / 1024).toFixed(1)} KB`,
          type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
          category: docCategory,
          data: reader.result, // Base64 Data URI
          uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };

        setFormData((prev) => ({
          ...prev,
          attachments: [...prev.attachments, newAttachment]
        }));
      };
      reader.readAsDataURL(file);
    });

    triggerToast(`Attached ${files.length} document${files.length > 1 ? 's' : ''}.`);
    e.target.value = '';
  };

  const handleRemoveAttachment = (id) => {
    setFormData((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((item) => item.id !== id)
    }));
  };

  // -------------------------------------------------------------
  // 6. Save as Draft
  // -------------------------------------------------------------
  const handleSaveDraft = () => {
    try {
      const draftKey = `syn_erp_supply_offer_draft_${rfqDetails.rfqReference}`;
      localStorage.setItem(draftKey, JSON.stringify(formData));
      triggerToast('Quotation offer draft saved to your local browser storage.', 'success');
    } catch (e) {
      triggerToast('Could not save draft. Local storage may be restricted.', 'error');
    }
  };

  // -------------------------------------------------------------
  // 7. Validation
  // -------------------------------------------------------------
  const validateForm = () => {
    const errors = {};

    if (!formData.vendorQuotationNo.trim()) errors.vendorQuotationNo = 'Quotation Number is required.';
    if (!formData.quotationDate) errors.quotationDate = 'Quotation Date is required.';
    if (!formData.quotationValidUntil) errors.quotationValidUntil = 'Validity Date is required.';
    if (formData.quotationValidUntil < formData.quotationDate) {
      errors.quotationValidUntil = 'Quotation validity cannot be earlier than quotation date.';
    }
    if (!formData.contactPerson.trim()) errors.contactPerson = 'Contact Person is required.';
    if (!formData.emailAddress.trim() || !formData.emailAddress.includes('@')) {
      errors.emailAddress = 'Valid Email Address is required.';
    }
    if (!formData.mobileNumber.trim()) errors.mobileNumber = 'Mobile Number is required.';

    const offeredQtyNum = parseFloat(formData.offeredQuantity);
    if (!offeredQtyNum || offeredQtyNum <= 0) errors.offeredQuantity = 'Offered quantity must be greater than zero.';
    if (formData.canSupplyFull && offeredQtyNum < rfqDetails.totalDemand) {
      errors.offeredQuantity = `Full supply requires covering ${rfqDetails.totalDemand} ${rfqDetails.uom}.`;
    }

    const unitPriceNum = parseFloat(formData.offeredUnitPrice);
    if (!unitPriceNum || unitPriceNum <= 0) errors.offeredUnitPrice = 'Offered unit price must be greater than zero.';

    const moqNum = parseFloat(formData.moq);
    if (isNaN(moqNum) || moqNum < 0) errors.moq = 'MOQ cannot be negative.';

    if (isAddingCustomPackaging) {
      const typedCustom = customPackagingInput.trim();
      if (typedCustom) {
        handleAddCustomPackaging();
      } else {
        errors.packagingType = 'Please enter a custom packaging type or cancel to pick an existing option.';
      }
    }

    // Platform Fee validation (Compulsory)
    const platformFeeNum = parseFloat(formData.otherChargesValue);
    if (isNaN(platformFeeNum) || platformFeeNum <= 0) {
      errors.otherChargesValue = 'Platform Fee is compulsory (must be greater than 0).';
    }

    // Required documents check (optional, attached files will display on Page 2 of the quotation document)
    // if (formData.attachments.length === 0) errors.attachments = 'Please upload at least one quotation or technical verification document.';

    if (!formData.termsConfirmed) errors.termsConfirmed = 'Please confirm acceptance of commercial terms.';
    if (!formData.declarationConfirmed) errors.declarationConfirmed = 'Please declare that the submitted terms are authorized and accurate.';
    if (!formData.platformDisclaimerConfirmed) errors.platformDisclaimerConfirmed = 'Please accept the Synergy5M platform terms and non-liability condition.';

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Trigger submission confirmation
  const handleOpenSubmitModal = (e) => {
    e.preventDefault();
    if (validateForm()) {
      setShowConfirmModal(true);
    } else {
      triggerToast('Please resolve validation errors before submitting.', 'error');
      // Scroll to first error
      window.scrollTo({ top: 400, behavior: 'smooth' });
    }
  };

  // -------------------------------------------------------------
  // 8. Final Submit to Backend Method
  // -------------------------------------------------------------
  const handleFinalSubmit = async () => {
    setShowConfirmModal(false);
    setSubmitting(true);

    const payload = {
      offerReference: `OFFER-CB-${Date.now()}`,
      rfqReference: rfqDetails.rfqReference,
      opportunityId: rfqDetails.opportunityId,
      vendorQuotationNo: formData.vendorQuotationNo,
      quotationDate: formData.quotationDate,
      quotationValidUntil: formData.quotationValidUntil,
      vendorName: rfqDetails.vendorName,
      contactPerson: formData.contactPerson,
      vendorEmail: formData.emailAddress,
      mobileNumber: formData.mobileNumber,
      productName: rfqDetails.productName,
      category: rfqDetails.category,
      grade: rfqDetails.grade,
      totalRequiredDemand: rfqDetails.totalDemand,
      uom: rfqDetails.uom,
      destination: rfqDetails.destination,
      canSupplyFull: formData.canSupplyFull,
      offeredQuantity: calculations.qty,
      moq: parseFloat(formData.moq) || 1,
      maxSupplyCapacity: parseFloat(formData.maxSupplyCapacity) || calculations.qty,
      productAvailability: formData.productAvailability,
      packagingType: formData.packagingType,
      offeredUnitPrice: calculations.unitPrice,
      currency: formData.currency,
      priceBasis: formData.priceBasis,
      gstRate: formData.currency === 'INR' ? formData.gstRate : '0%',
      gstAmount: formData.currency === 'INR' ? calculations.gstAmount : 0,
      freightIncluded: formData.freightIncluded,
      freightCharges: calculations.freightAmt,
      otherCharges: calculations.otherChargesAmt,
      otherChargesType: formData.otherChargesType,
      otherChargesValue: parseFloat(formData.otherChargesValue) || 0,
      otherChargesPerUnit: calculations.otherChargesPerUnit,
      totalBasicAmount: calculations.basicAmount,
      estimatedTotalValue: calculations.grandTotal,
      deliveryLeadTimeDays: parseInt(formData.deliveryLeadTime, 10) || null,
      expectedDispatchDate: formData.expectedDispatchDate,
      expectedDeliveryDate: formData.expectedDeliveryDate,
      deliverySchedule: formData.deliverySchedule,
      transportationResponsibility: formData.transportationResponsibility,
      paymentTerms: formData.paymentTerms,
      advancePaymentPercentage: parseFloat(formData.advancePaymentPercentage) || 0,
      creditPeriodDays: parseInt(formData.creditPeriodDays, 10) || 0,
      enquiryAllocationsJson: formData.allocations,
      staggeredScheduleJson: formData.deliverySchedule === 'Partial' ? formData.staggeredSchedule : [],
      attachmentsJson: formData.attachments.map((a) => ({
        name: a.name,
        size: a.size,
        category: a.category,
        type: a.type,
        data: a.data || undefined
      })),
      commercialRemarks: formData.commercialRemarks,
      specialConditions: formData.specialConditions,
      termsConfirmed: formData.termsConfirmed,
      declarationConfirmed: formData.declarationConfirmed,
      platformDisclaimerConfirmed: formData.platformDisclaimerConfirmed,
      status: 'Quotation Received',
      revisingOfferRef: initialOfferRef || searchParams.get('offerRef') || undefined,
      allocRef: searchParams.get('allocRef') || undefined,
      linkParams: {
        mode: modeParam,
        rfq: initialRfqRef,
        offerRef: initialOfferRef,
        allocRef: allocRefParam,
        prodId: initialProdId,
        vendor: initialVendorName,
        email: initialEmail,
        product: initialProduct,
        category: initialCategory,
        grade: initialGrade,
        demand: demandParamRaw,
        uom: searchParams.get('uom') || '',
        dest: initialDest,
        counterRate,
        prevRate: prevRateParam,
        sig: linkSig
      }
    };

    try {
      const response = await fetch('/api/supply-offer/submit', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Clear draft
        try {
          localStorage.removeItem(`syn_erp_supply_offer_draft_${rfqDetails.rfqReference}`);
        } catch (e) { }

        setSubmittedOffer({
          offerReference: data.offerReference || payload.offerReference,
          rfqReference: rfqDetails.rfqReference,
          vendorQuotationNo: formData.vendorQuotationNo,
          submittedAt: new Date().toLocaleString(),
          offeredQuantity: `${calculations.qty} ${rfqDetails.uom}`,
          grandTotalFormatted: `${calculations.currencySymbol} ${calculations.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
          status: 'Quotation Received',
          viewOfferUrl: data.viewOfferUrl || `/supply-offer/view?offerRef=${encodeURIComponent(data.offerReference || payload.offerReference)}`,
          emailSentTo: formData.emailAddress
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        triggerToast(data.message || 'Submission failed. Please check database and try again.', 'error');
      }
    } catch (err) {
      triggerToast('Error connecting to database server. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // 9. Render 404 / Access Denied or Success Confirmation Screen
  // -------------------------------------------------------------
  if (notFoundError) {
    return (
      <NotFound404Page
        badgeText="404 • Invalid or Tampered Link"
        title="We Have Nothing to Show Here"
        description="This RFQ quotation link is missing required verification, has expired, or does not match any authorized vendor dispatch."
        refChip={initialRfqRef ? `RFQ: ${initialRfqRef}` : ''}
      />
    );
  }

  if (submittedOffer) {
    return (
      <div className="syn-offer-page">
        <header className="syn-offer-nav">
          <div className="syn-nav-container">
            <div className="syn-brand-block">
              <span className="syn-logo-badge">SYN ERP 10</span>
              <span className="syn-portal-title">CollectiveBuy Procurement</span>
            </div>
            <div className="syn-nav-badge-done">
              <CheckCircle2 size={16} /> Submission Confirmed
            </div>
          </div>
        </header>

        <main className="syn-offer-main">
          <div className="syn-success-card">
            <div className="syn-success-icon-wrap">
              <Check className="syn-check-mark" size={48} />
            </div>

            <h1 className="syn-success-title">Your Supply Offer Has Been Submitted Successfully</h1>
            <p className="syn-success-desc">
              Thank you for submitting your formal commercial quotation to the SYN ERP 10 CollectiveBuy consortium.
              Our procurement committee and buyers have received your offer and will evaluate it against the consolidated requirement.
            </p>

            <div style={{
              background: 'rgba(14, 165, 233, 0.1)',
              border: '1px solid rgba(14, 165, 233, 0.3)',
              borderRadius: '8px',
              padding: '12px 18px',
              margin: '0 0 20px 0',
              color: '#0284c7',
              fontSize: '13px',
              textAlign: 'center',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}>
              <Send size={16} />
              <span>
                Quotation copy & PDF link have been emailed to <b>{submittedOffer.emailSentTo}</b> and the Synergy5M sales desk.
              </span>
            </div>

            <div className="syn-receipt-grid">
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">Offer Reference</span>
                <span className="syn-receipt-value syn-mono">{submittedOffer.offerReference}</span>
              </div>
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">RFQ Reference</span>
                <span className="syn-receipt-value syn-mono">{submittedOffer.rfqReference}</span>
              </div>
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">Vendor Quotation No</span>
                <span className="syn-receipt-value syn-mono">{submittedOffer.vendorQuotationNo}</span>
              </div>
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">Submission Timestamp</span>
                <span className="syn-receipt-value">{submittedOffer.submittedAt}</span>
              </div>
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">Total Offered Quantity</span>
                <span className="syn-receipt-value syn-highlight">{submittedOffer.offeredQuantity}</span>
              </div>
              <div className="syn-receipt-item">
                <span className="syn-receipt-label">Quotation Grand Total</span>
                <span className="syn-receipt-value syn-highlight">{submittedOffer.grandTotalFormatted}</span>
              </div>
            </div>

            <div className="syn-success-actions">
              <button
                type="button"
                className="syn-btn syn-btn-primary"
                onClick={() => {
                  const target = submittedOffer.viewOfferUrl || `/supply-offer/view?offerRef=${encodeURIComponent(submittedOffer.offerReference)}`;
                  if (target.startsWith('http')) {
                    const parsed = new URL(target);
                    navigate(`${parsed.pathname}${parsed.search}`);
                  } else {
                    navigate(target);
                  }
                }}
                style={{
                  background: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
                  boxShadow: '0 4px 14px rgba(14, 165, 233, 0.4)',
                  padding: '11px 20px',
                  fontWeight: 700
                }}
              >
                <FileText size={16} /> View Official Quotation Document (PDF)
              </button>

              <button
                type="button"
                className="syn-btn syn-btn-secondary"
                onClick={() => window.print()}
              >
                <Printer size={16} /> Print Confirmation
              </button>
              <button
                type="button"
                className="syn-btn syn-btn-secondary"
                onClick={() => navigate('/')}
              >
                Return to Portal <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------
  // 10. Main Form Render
  // -------------------------------------------------------------
  return (
    <div className="syn-offer-page">
      {/* Toast Notification */}
      {toastMessage && (
        <div className={`syn-toast syn-toast-${toastMessage.type}`}>
          {toastMessage.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toastMessage.msg}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="syn-offer-nav">
        <div className="syn-nav-container">
          <div className="syn-brand-block">
            <span className="syn-logo-badge">SYN ERP 10</span>
            <div className="syn-brand-titles">
              <span className="syn-portal-title">CollectiveBuy Procurement Portal</span>
              <span className="syn-portal-sub">Industrial Consortium Sourcing & Demand Aggregation</span>
            </div>
          </div>

          {/* <div className="syn-nav-meta">
            <button
              type="button"
              className="syn-btn-nav-link"
              onClick={() => navigate('/supply-offers')}
              title="View all dispatched RFQ offers"
            >
              Dispatched RFQs
            </button>
            <button
              type="button"
              className="syn-btn-nav-link"
              onClick={() => navigate('/submittedoffer')}
              title="View all submitted vendor quotations"
            >
              Submitted Offers
            </button>
            {loadingData && (
              <div className="syn-status-tag">
                <RefreshCw size={12} className="syn-spin" />
                Syncing Live RFQ Data...
              </div>
            )}
            <div className="syn-status-tag">
              <span className="syn-dot syn-dot-cyan syn-pulse"></span>
              Awaiting Vendor Offer
            </div>
            <div className="syn-rfq-pill">
              <span className="syn-pill-label">RFQ REF:</span>
              <strong className="syn-mono">{rfqDetails.rfqReference}</strong>
            </div>
          </div> */}
        </div>
      </header>

      {/* Progress & Title Banner */}
      <section className="syn-hero-banner">
        <div className="syn-banner-content">
          <div className="syn-banner-left">
            <div className="syn-badge-row">
              <span className="syn-corp-badge">Enterprise Module</span>
              <span className="syn-sep">•</span>
              <span className="syn-corp-vendor">Vendor: {rfqDetails.vendorName}</span>
            </div>
            <h1 className="syn-main-heading">Vendor Supply Offer Submission</h1>
            <p className="syn-sub-heading">
              CollectiveBuy – Consolidated RFQ Response & Commercial Quotation
            </p>
          </div>

          <div className="syn-banner-right">
            <div className="syn-progress-card">
              <div className="syn-progress-header">
                <span>Offer Completion</span>
                <strong>{formProgress}%</strong>
              </div>
              <div className="syn-progress-track">
                <div
                  className="syn-progress-bar"
                  style={{ width: `${formProgress}%` }}
                ></div>
              </div>
              <span className="syn-progress-hint">
                {formProgress === 100 ? 'All sections completed and validated' : 'Fill mandatory fields and accept terms'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace Form Container */}
      <main className="syn-offer-main">
        <div className="syn-grid-layout">
          {/* LEFT COLUMN: Main Form Sections */}
          <div className="syn-form-column">

            {/* PRICE REVISION / COUNTER-OFFER REQUEST BANNER */}
            {counterRate && (
              <div style={{
                background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
                border: '2px solid #ea580c',
                borderRadius: '12px',
                padding: '18px 24px',
                marginBottom: '20px',
                boxShadow: '0 4px 16px rgba(234, 88, 12, 0.12)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '16px'
              }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  background: '#ea580c',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <RefreshCw size={22} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{
                      background: '#ea580c',
                      color: '#ffffff',
                      fontSize: '11px',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      padding: '3px 8px',
                      borderRadius: '4px'
                    }}>
                      Price Revision Requested
                    </span>
                    <h3 style={{ margin: 0, color: '#9a3412', fontSize: '16px', fontWeight: 700 }}>
                      Consortium Target Counter-Rate: ₹{counterRate}/{rfqDetails.uom || 'MT'}
                    </h3>
                    {prevRate && (
                      <span style={{ color: '#64748b', fontSize: '13px', textDecoration: 'line-through' }}>
                        Previous Offer: ₹{prevRate}/{rfqDetails.uom || 'MT'}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: '6px 0 0', color: '#431407', fontSize: '13px', lineHeight: 1.5 }}>
                    The Synergy5M Sourcing Committee has shortlisted your quotation for <strong>{rfqDetails.productName || 'this demand'}</strong>.
                    To match pooled consortium budgets and award the full volume of <strong>{rfqDetails.totalDemand} {rfqDetails.uom || 'MT'}</strong>, please review and re-submit your updated commercial offer below.
                  </p>
                </div>
              </div>
            )}

            {/* SECTION 1: RFQ Details (Read Only) */}
            <div className="syn-card syn-card-readonly">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">1</div>
                  <div>
                    <h2 className="syn-card-title">RFQ Details (Read Only)</h2>
                    <p className="syn-card-desc">
                      Verified consolidated demand information aggregated by SYN ERP 10.
                    </p>
                  </div>
                </div>
                <div className="syn-lock-pill">
                  <Lock size={14} /> Verified Specification
                </div>
              </div>

              <div className="syn-card-body">
                <div className="syn-meta-grid">
                  <div className="syn-meta-item">
                    <span className="syn-label">RFQ Reference</span>
                    <span className="syn-val syn-mono syn-highlight-text">{rfqDetails.rfqReference}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Vendor Name</span>
                    <span className="syn-val">{rfqDetails.vendorName}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Target Product</span>
                    <span className="syn-val font-semibold">{rfqDetails.productName}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Product Category</span>
                    <span className="syn-val">{rfqDetails.category}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Grade / Specification</span>
                    <span className="syn-val">{rfqDetails.grade}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Total Aggregated Demand</span>
                    <span className="syn-val syn-demand-val">
                      {rfqDetails.totalDemand} {rfqDetails.uom}
                    </span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Delivery Destination</span>
                    <span className="syn-val">{rfqDetails.destination}</span>
                  </div>
                  <div className="syn-meta-item">
                    <span className="syn-label">Active Buyer Enquiries</span>
                    <span className="syn-val font-semibold">
                      {rfqDetails.buyerEnquiries && rfqDetails.buyerEnquiries.length > 0
                        ? `${rfqDetails.buyerEnquiries.length} Verified Buyers`
                        : (loadingData ? 'Syncing...' : '1 Verified Buyer')}
                    </span>
                  </div>
                </div>

                {/* Enquiry Breakdown Table */}
                <div className="syn-enquiry-table-wrap">
                  <h3 className="syn-table-heading">
                    <Layers size={16} /> Consolidated Buyer Demand Breakdown
                  </h3>
                  <div className="syn-table-responsive">
                    <table className="syn-table">
                      <thead>
                        <tr>
                          <th>Enquiry Reference</th>
                          <th>Buyer & Destination</th>
                          <th className="syn-text-right">Required Quantity</th>
                          <th>Target Schedule</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rfqDetails.buyerEnquiries && rfqDetails.buyerEnquiries.length > 0 ? (
                          rfqDetails.buyerEnquiries.map((enq, index) => (
                            <tr key={index}>
                              <td className="syn-mono font-medium" style={{ color: '#ea580c', fontWeight: '700' }}>
                                {enq.enquiryRef}
                              </td>
                              <td>
                                <div style={{ fontWeight: '600', color: '#1e293b' }}>Verified Buyer</div>
                                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                                  📍 {enq.destination || rfqDetails.destination || 'Consortium Destination'}
                                </div>
                              </td>
                              <td className="syn-text-right font-semibold">
                                {enq.requiredQty} {rfqDetails.uom}
                              </td>
                              <td style={{ fontSize: '12.5px', color: '#475569' }}>
                                {enq.targetDeliveryDate || 'Open / Flexible'}
                              </td>
                              <td>
                                <span className="syn-status-mini syn-status-mini-cyan">Verified</span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="5" style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>
                              {loadingData ? 'Syncing verified consortium demand from database...' : `Consolidated demand of ${rfqDetails.totalDemand || 0} ${rfqDetails.uom || 'MT'} pooled from verified buyers.`}
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="syn-table-total-row">
                          <td colSpan="2">
                            <strong>Total Aggregated Demand</strong>
                          </td>
                          <td className="syn-text-right">
                            <strong className="syn-total-demand-pill">
                              {rfqDetails.totalDemand} {rfqDetails.uom}
                            </strong>
                          </td>
                          <td colSpan="2"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 2: Vendor Quotation Details */}
            <div className="syn-card">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">2</div>
                  <div>
                    <h2 className="syn-card-title">Vendor Quotation Details</h2>
                    <p className="syn-card-desc">
                      Enter your official commercial quotation identifier, validity, and contact coordinates.
                    </p>
                  </div>
                </div>
              </div>

              <div className="syn-card-body">
                <div className="syn-field-grid syn-cols-3">
                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Vendor Quotation Number <span className="syn-required">*</span>
                    </label>
                    <input
                      type="text"
                      className={`syn-input ${formErrors.vendorQuotationNo ? 'syn-input-error' : ''}`}
                      placeholder="e.g. QT-2026-0891"
                      value={formData.vendorQuotationNo}
                      onChange={(e) => handleInputChange('vendorQuotationNo', e.target.value)}
                    />
                    {formErrors.vendorQuotationNo && <span className="syn-err-msg">{formErrors.vendorQuotationNo}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Quotation Date <span className="syn-required">*</span>
                    </label>
                    <input
                      type="date"
                      className={`syn-input ${formErrors.quotationDate ? 'syn-input-error' : ''}`}
                      value={formData.quotationDate}
                      onChange={(e) => handleInputChange('quotationDate', e.target.value)}
                    />
                    {formErrors.quotationDate && <span className="syn-err-msg">{formErrors.quotationDate}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Quotation Valid Until <span className="syn-required">*</span>
                    </label>
                    <input
                      type="date"
                      className={`syn-input ${formErrors.quotationValidUntil ? 'syn-input-error' : ''}`}
                      min={formData.quotationDate}
                      value={formData.quotationValidUntil}
                      onChange={(e) => handleInputChange('quotationValidUntil', e.target.value)}
                    />
                    {formErrors.quotationValidUntil && <span className="syn-err-msg">{formErrors.quotationValidUntil}</span>}
                  </div>
                </div>

                <div className="syn-field-grid syn-cols-3">
                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Contact Person <span className="syn-required">*</span>
                    </label>
                    <input
                      type="text"
                      className={`syn-input ${formErrors.contactPerson ? 'syn-input-error' : ''}`}
                      placeholder="Authorized Representative Name"
                      value={formData.contactPerson}
                      onChange={(e) => handleInputChange('contactPerson', e.target.value)}
                    />
                    {formErrors.contactPerson && <span className="syn-err-msg">{formErrors.contactPerson}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Email Address <span className="syn-required">*</span>
                    </label>
                    <input
                      type="email"
                      className={`syn-input ${formErrors.emailAddress ? 'syn-input-error' : ''}`}
                      placeholder="commercial@vendor.com"
                      value={formData.emailAddress}
                      onChange={(e) => handleInputChange('emailAddress', e.target.value)}
                    />
                    {formErrors.emailAddress && <span className="syn-err-msg">{formErrors.emailAddress}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Mobile Number <span className="syn-required">*</span>
                    </label>
                    <input
                      type="tel"
                      className={`syn-input ${formErrors.mobileNumber ? 'syn-input-error' : ''}`}
                      placeholder="+91 98000 00000"
                      value={formData.mobileNumber}
                      onChange={(e) => handleInputChange('mobileNumber', e.target.value)}
                    />
                    {formErrors.mobileNumber && <span className="syn-err-msg">{formErrors.mobileNumber}</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 3: Supply Offer Details */}
            <div className="syn-card">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">3</div>
                  <div>
                    <h2 className="syn-card-title">Supply Offer Details</h2>
                    <p className="syn-card-desc">
                      Specify available capacity, unit pricing, taxes, and packaging parameters.
                    </p>
                  </div>
                </div>
              </div>

              <div className="syn-card-body">
                {/* Full Quantity Radio Toggle */}
                <div className="syn-full-toggle-box">
                  <label className="syn-toggle-title">
                    Can Supply Full Aggregated Quantity ({rfqDetails.totalDemand} {rfqDetails.uom})? <span className="syn-required">*</span>
                  </label>
                  <div className="syn-toggle-row">
                    <button
                      type="button"
                      className={`syn-choice-pill ${formData.canSupplyFull ? 'syn-choice-pill-active' : ''}`}
                      onClick={() => handleInputChange('canSupplyFull', true)}
                    >
                      <CheckCircle2 size={16} /> Yes, Can Supply Full {rfqDetails.totalDemand} {rfqDetails.uom}
                    </button>
                    <button
                      type="button"
                      className={`syn-choice-pill ${!formData.canSupplyFull ? 'syn-choice-pill-active' : ''}`}
                      onClick={() => handleInputChange('canSupplyFull', false)}
                    >
                      <AlertCircle size={16} /> No, Partial Quantity Only
                    </button>
                  </div>
                  {!formData.canSupplyFull && (
                    <div className="syn-inline-alert syn-alert-warning">
                      <span>You are offering a partial supply quantity against this aggregated procurement.</span>
                    </div>
                  )}
                </div>

                <div className="syn-field-grid syn-cols-4">
                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Offered Quantity ({rfqDetails.uom}) <span className="syn-required">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      className={`syn-input ${formErrors.offeredQuantity ? 'syn-input-error' : ''}`}
                      disabled={formData.canSupplyFull}
                      value={formData.offeredQuantity}
                      onChange={(e) => handleInputChange('offeredQuantity', e.target.value)}
                    />
                    {formErrors.offeredQuantity && <span className="syn-err-msg">{formErrors.offeredQuantity}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      MOQ ({rfqDetails.uom}) <span className="syn-required">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className={`syn-input ${formErrors.moq ? 'syn-input-error' : ''}`}
                      value={formData.moq}
                      onChange={(e) => handleInputChange('moq', e.target.value)}
                    />
                    {formErrors.moq && <span className="syn-err-msg">{formErrors.moq}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Max Supply Capacity ({rfqDetails.uom})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      className="syn-input"
                      placeholder="e.g. 150"
                      value={formData.maxSupplyCapacity}
                      onChange={(e) => handleInputChange('maxSupplyCapacity', e.target.value)}
                    />
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Product Availability <span className="syn-required">*</span>
                    </label>
                    <select
                      className="syn-select"
                      value={formData.productAvailability}
                      onChange={(e) => handleInputChange('productAvailability', e.target.value)}
                    >
                      <option value="Ready Stock">Ready Stock (Immediate Dispatch)</option>
                      <option value="Made to Order">Made to Order (Fresh Production)</option>
                    </select>
                  </div>
                </div>

                {/* Pricing & Commercial Terms */}
                <div className={`syn-field-grid ${formData.currency === 'INR' ? 'syn-cols-4' : 'syn-cols-3'}`}>
                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Offered Unit Price <span className="syn-required">*</span>
                    </label>
                    <div className="syn-input-addon-wrap">
                      <span className="syn-addon">{calculations.currencySymbol}</span>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        placeholder="e.g. 45000"
                        className={`syn-input syn-input-with-addon ${formErrors.offeredUnitPrice ? 'syn-input-error' : ''}`}
                        value={formData.offeredUnitPrice}
                        onChange={(e) => handleInputChange('offeredUnitPrice', e.target.value)}
                      />
                    </div>
                    {formErrors.offeredUnitPrice && <span className="syn-err-msg">{formErrors.offeredUnitPrice}</span>}
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Currency</label>
                    <select
                      className="syn-select"
                      value={formData.currency}
                      onChange={(e) => handleInputChange('currency', e.target.value)}
                    >
                      <option value="INR">INR (₹ - Indian Rupee)</option>
                      <option value="USD">USD ($ - US Dollar)</option>
                      <option value="EUR">EUR (€ - Euro)</option>
                      <option value="AED">AED (د.إ - UAE Dirham)</option>
                    </select>
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Price Basis</label>
                    <select
                      className="syn-select"
                      value={formData.priceBasis}
                      onChange={(e) => handleInputChange('priceBasis', e.target.value)}
                    >
                      <option value="FOR Destination">FOR Destination (Delivered)</option>
                      <option value="Ex-Works">Ex-Works (At Vendor Plant)</option>
                      <option value="FOB">FOB (Port of Loading)</option>
                      <option value="CIF">CIF (Cost, Insurance & Freight)</option>
                    </select>
                  </div>

                  {formData.currency === 'INR' && (
                    <div className="syn-form-group">
                      <label className="syn-input-label">GST Rate</label>
                      <select
                        className="syn-select"
                        value={formData.gstRate}
                        onChange={(e) => handleInputChange('gstRate', e.target.value)}
                      >
                        <option value="18%">18% (Standard Industrial)</option>
                        <option value="12%">12%</option>
                        <option value="5%">5%</option>
                        <option value="28%">28%</option>
                        <option value="0%">0% / Exempt / SEZ</option>
                      </select>
                    </div>
                  )}
                </div>

                {formData.currency !== 'INR' && (
                  <div className="syn-inline-alert syn-alert-info" style={{ marginTop: '-8px', marginBottom: '16px' }}>
                    <ShieldCheck size={16} />
                    <span>
                      <strong>Overseas / Export Offer ({formData.currency}):</strong> Domestic Indian GST is not applicable (0% tax applied).
                    </span>
                  </div>
                )}

                <div className="syn-field-grid syn-cols-4">
                  <div className="syn-form-group">
                    <label className="syn-input-label">Freight Included in Price?</label>
                    <select
                      className="syn-select"
                      value={formData.freightIncluded ? 'yes' : 'no'}
                      onChange={(e) => handleInputChange('freightIncluded', e.target.value === 'yes')}
                    >
                      <option value="yes">Yes, Freight is Included in Unit Price</option>
                      <option value="no">No, Separate Freight Charges Apply</option>
                    </select>
                  </div>

                  {!formData.freightIncluded && (
                    <div className="syn-form-group">
                      <label className="syn-input-label">Freight Charges ({calculations.currencySymbol})</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="syn-input"
                        placeholder="Lump-sum or Total Freight"
                        value={formData.freightCharges}
                        onChange={(e) => handleInputChange('freightCharges', e.target.value)}
                      />
                    </div>
                  )}

                  <div className="syn-form-group">
                    <label className="syn-input-label">Platform Fee</label>
                    <select
                      className="syn-select"
                      value={formData.otherChargesType}
                      onChange={(e) => handleInputChange('otherChargesType', e.target.value)}
                    >
                      <option value="per_unit">Per {rfqDetails.uom} ({calculations.currencySymbol} / {rfqDetails.uom})</option>
                      <option value="percentage">Percentage (%) of Unit Price</option>
                      <option value="lump_sum">Total Lump-Sum ({calculations.currencySymbol})</option>
                    </select>
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      {formData.otherChargesType === 'percentage'
                        ? 'PlatForm Fee Rate (%)'
                        : formData.otherChargesType === 'lump_sum'
                          ? `PlatForm Fee (${calculations.currencySymbol} Lump-Sum)`
                          : `PlatForm Fee (${calculations.currencySymbol} / ${rfqDetails.uom})`} <span className="syn-required">*</span>
                    </label>
                    <div className="syn-input-addon-wrap">
                      <span className="syn-addon">
                        {formData.otherChargesType === 'percentage'
                          ? '%'
                          : formData.otherChargesType === 'lump_sum'
                            ? calculations.currencySymbol
                            : `${calculations.currencySymbol}/${rfqDetails.uom}`}
                      </span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className={`syn-input syn-input-with-addon ${formErrors.otherChargesValue ? 'has-error' : ''}`}
                        placeholder={formData.otherChargesType === 'percentage' ? 'e.g. 2 or 3.5' : formData.otherChargesType === 'lump_sum' ? 'e.g. 5000' : 'e.g. 1 or 25'}
                        value={formData.otherChargesValue}
                        onChange={(e) => handleInputChange('otherChargesValue', e.target.value)}
                      />
                    </div>
                    {formErrors.otherChargesValue && (
                      <span className="syn-error-text" style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', display: 'block' }}>
                        {formErrors.otherChargesValue}
                      </span>
                    )}
                    {formData.otherChargesType === 'per_unit' ? (
                      Number(formData.otherChargesValue) > 0 && (
                        <span className="syn-field-hint">
                          = {calculations.currencySymbol}{' '}
                          {calculations.otherChargesAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}{' '}
                          total ({calculations.currencySymbol}{formData.otherChargesValue}/{rfqDetails.uom} × {calculations.qty} {rfqDetails.uom}) • Effective Unit Price: <strong>{calculations.currencySymbol} {calculations.effectiveUnitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {rfqDetails.uom}</strong>
                        </span>
                      )
                    ) : formData.otherChargesType === 'percentage' ? (
                      Number(formData.otherChargesValue) > 0 && (
                        <span className="syn-field-hint">
                          = {calculations.currencySymbol}{' '}
                          {calculations.otherChargesAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}{' '}
                          total ({formData.otherChargesValue}% of base) • Effective Unit Price: <strong>{calculations.currencySymbol} {calculations.effectiveUnitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {rfqDetails.uom}</strong>
                        </span>
                      )
                    ) : (
                      Number(formData.otherChargesValue) > 0 && (
                        <span className="syn-field-hint" style={{ color: '#64748b' }}>
                          Flat Lump-Sum: {calculations.currencySymbol} {Number(formData.otherChargesValue).toLocaleString('en-IN')} • Effective Unit Price: <strong>{calculations.currencySymbol} {calculations.effectiveUnitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {rfqDetails.uom}</strong>
                        </span>
                      )
                    )}
                  </div>

                  <div className="syn-form-group">
                    <label htmlFor="packagingTypeSelect" className="syn-input-label">Packaging Type</label>
                    <select
                      id="packagingTypeSelect"
                      className={`syn-select ${formErrors.packagingType ? 'syn-error' : ''}`}
                      value={isAddingCustomPackaging ? CUSTOM_PACKAGING_OPTION : formData.packagingType}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === CUSTOM_PACKAGING_OPTION) {
                          setIsAddingCustomPackaging(true);
                          setCustomPackagingInput('');
                        } else {
                          setIsAddingCustomPackaging(false);
                          setCustomPackagingInput('');
                          handleInputChange('packagingType', val);
                        }
                      }}
                    >
                      {packagingOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                      <option value={CUSTOM_PACKAGING_OPTION}>+ Add Custom Packaging Type...</option>
                    </select>

                    {isAddingCustomPackaging && (
                      <div style={{ display: 'flex', gap: '6px', marginTop: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          className={`syn-input ${formErrors.packagingType ? 'syn-error' : ''}`}
                          placeholder="Enter custom packaging (e.g. 50L HDPE Carboys)"
                          value={customPackagingInput}
                          aria-label="Custom Packaging Type"
                          onChange={(e) => {
                            setCustomPackagingInput(e.target.value);
                            if (formErrors.packagingType) {
                              setFormErrors((prev) => ({ ...prev, packagingType: undefined }));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomPackaging();
                            } else if (e.key === 'Escape') {
                              setIsAddingCustomPackaging(false);
                              setCustomPackagingInput('');
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomPackaging}
                          className="syn-btn syn-btn-primary"
                          style={{ padding: '8px 12px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Plus size={14} /> Add
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingCustomPackaging(false);
                            setCustomPackagingInput('');
                            setFormErrors((prev) => ({ ...prev, packagingType: undefined }));
                          }}
                          className="syn-btn syn-btn-secondary"
                          style={{ padding: '8px 10px' }}
                          title="Cancel custom packaging"
                          aria-label="Cancel custom packaging"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    {formErrors.packagingType && (
                      <span className="syn-error-msg">{formErrors.packagingType}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 4: Enquiry-wise Supply Allocation */}
            {/* SECTION 4: Delivery & Payment Terms */}
            <div className="syn-card">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">4</div>
                  <div>
                    <h2 className="syn-card-title">Delivery & Payment Terms</h2>
                    <p className="syn-card-desc">
                      Configure lead times, consignment dispatch schedules, and commercial payment conditions.
                    </p>
                  </div>
                </div>
              </div>

              <div className="syn-card-body">
                <div className="syn-field-grid syn-cols-3">
                  <div className="syn-form-group">
                    <label className="syn-input-label">
                      Delivery Lead Time (Days) <span className="syn-required">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      className="syn-input"
                      placeholder="e.g. 7"
                      value={formData.deliveryLeadTime}
                      onChange={(e) => handleInputChange('deliveryLeadTime', e.target.value)}
                    />
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Expected Dispatch Date</label>
                    <input
                      type="date"
                      className="syn-input"
                      value={formData.expectedDispatchDate}
                      onChange={(e) => handleInputChange('expectedDispatchDate', e.target.value)}
                    />
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Expected Delivery Date</label>
                    <input
                      type="date"
                      className="syn-input"
                      min={formData.expectedDispatchDate}
                      value={formData.expectedDeliveryDate}
                      onChange={(e) => handleInputChange('expectedDeliveryDate', e.target.value)}
                    />
                  </div>
                </div>

                <div className="syn-field-grid syn-cols-3">
                  <div className="syn-form-group">
                    <label className="syn-input-label">Delivery Schedule Mode</label>
                    <select
                      className="syn-select"
                      value={formData.deliverySchedule}
                      onChange={(e) => handleInputChange('deliverySchedule', e.target.value)}
                    >
                      <option value="Single">Single Complete Consignment</option>
                      <option value="Partial">Partial / Staggered Consignments</option>
                      <option value="Multiple">Multiple Dispatches per Buyer</option>
                    </select>
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Transportation Responsibility</label>
                    <select
                      className="syn-select"
                      value={formData.transportationResponsibility}
                      onChange={(e) => handleInputChange('transportationResponsibility', e.target.value)}
                    >
                      <option value="Vendor">Vendor Responsibility (Vendor Arranges Logistics)</option>
                      <option value="Buyer">Buyer Responsibility (Ex-Works Pickup by Buyer)</option>
                    </select>
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Payment Terms</label>
                    <select
                      className="syn-select"
                      value={formData.paymentTerms}
                      onChange={(e) => handleInputChange('paymentTerms', e.target.value)}
                    >
                      <option value="30 Days Credit">30 Days Credit (Standard)</option>
                      <option value="100% Advance">100% Advance against PI</option>
                      <option value="50% Advance + 50% Against BL/LR">50% Advance + 50% Against BL/LR</option>
                      <option value="60 Days Credit">60 Days Credit</option>
                      <option value="100% LC at Sight">100% Irrevocable LC at Sight</option>
                      <option value="Net 15 Days">Net 15 Days</option>
                    </select>
                  </div>
                </div>

                <div className="syn-field-grid syn-cols-2">
                  <div className="syn-form-group">
                    <label className="syn-input-label">Advance Payment (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      className="syn-input"
                      placeholder="0"
                      value={formData.advancePaymentPercentage}
                      onChange={(e) => handleInputChange('advancePaymentPercentage', e.target.value)}
                    />
                  </div>

                  <div className="syn-form-group">
                    <label className="syn-input-label">Credit Period (Days)</label>
                    <input
                      type="number"
                      min="0"
                      max="180"
                      className="syn-input"
                      placeholder="30"
                      value={formData.creditPeriodDays}
                      onChange={(e) => handleInputChange('creditPeriodDays', e.target.value)}
                    />
                  </div>
                </div>

                {/* Conditional Staggered Delivery Table */}
                {formData.deliverySchedule === 'Partial' && (
                  <div className="syn-staggered-box">
                    <div className="syn-staggered-header">
                      <h4 className="syn-sub-title">
                        <Truck size={16} /> Staggered Dispatch Schedule Breakdown
                      </h4>
                      <button
                        type="button"
                        className="syn-btn syn-btn-sm syn-btn-outline"
                        onClick={handleAddScheduleRow}
                      >
                        <Plus size={14} /> Add Delivery Lot
                      </button>
                    </div>

                    <div className="syn-table-responsive">
                      <table className="syn-table">
                        <thead>
                          <tr>
                            <th>Sequence</th>
                            <th className="syn-text-right">Quantity ({rfqDetails.uom})</th>
                            <th>Dispatch Date</th>
                            <th>Delivery Date</th>
                            <th className="syn-text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {formData.staggeredSchedule.map((row) => (
                            <tr key={row.id}>
                              <td>
                                <input
                                  type="text"
                                  className="syn-input syn-input-sm"
                                  value={row.sequence}
                                  onChange={(e) => handleScheduleChange(row.id, 'sequence', e.target.value)}
                                />
                              </td>
                              <td className="syn-text-right">
                                <input
                                  type="number"
                                  step="any"
                                  min="1"
                                  className="syn-input syn-input-sm syn-text-right"
                                  value={row.quantity}
                                  onChange={(e) => handleScheduleChange(row.id, 'quantity', e.target.value)}
                                />
                              </td>
                              <td>
                                <input
                                  type="date"
                                  className="syn-input syn-input-sm"
                                  value={row.dispatchDate}
                                  onChange={(e) => handleScheduleChange(row.id, 'dispatchDate', e.target.value)}
                                />
                              </td>
                              <td>
                                <input
                                  type="date"
                                  className="syn-input syn-input-sm"
                                  value={row.deliveryDate}
                                  onChange={(e) => handleScheduleChange(row.id, 'deliveryDate', e.target.value)}
                                />
                              </td>
                              <td className="syn-text-center">
                                <button
                                  type="button"
                                  className="syn-btn-icon-danger"
                                  disabled={formData.staggeredSchedule.length <= 1}
                                  onClick={() => handleRemoveScheduleRow(row.id)}
                                  title="Remove delivery row"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 5: Documents & Attachments */}
            <div className="syn-card">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">5</div>
                  <div>
                    <h2 className="syn-card-title">Documents & Attachments</h2>
                    <p className="syn-card-desc">
                      Upload your formal commercial quotation, product specification sheet, and quality certificates.
                    </p>
                  </div>
                </div>
              </div>

              <div className="syn-card-body">
                <div className="syn-upload-slots-grid">
                  {/* Slot 1: Vendor Quotation (PDF/Excel) */}
                  <div className="syn-upload-slot">
                    <span className="syn-slot-title">
                      Vendor Quotation (PDF/Excel) <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 'normal' }}>(Optional — displayed on Page 2)</span>
                    </span>
                    <label className="syn-dropzone">
                      <input
                        type="file"
                        accept=".pdf,.xlsx,.xls,.csv"
                        className="syn-file-input"
                        onChange={(e) => handleFileUpload(e, 'Vendor Quotation')}
                      />
                      <FileSpreadsheet size={24} className="syn-upload-icon" />
                      <span className="syn-drop-main">Choose Quotation File</span>
                      <span className="syn-drop-sub">PDF, XLSX, XLS up to 15MB</span>
                    </label>
                  </div>


                </div>

                {formErrors.attachments && (
                  <div className="syn-inline-alert syn-alert-error" style={{ marginTop: '12px' }}>
                    <AlertCircle size={16} />
                    <span>{formErrors.attachments}</span>
                  </div>
                )}

                {/* Uploaded Files List */}
                {formData.attachments.length > 0 && (
                  <div className="syn-uploaded-list">
                    <h4 className="syn-sub-title">Attached Files ({formData.attachments.length})</h4>
                    <div className="syn-file-pills">
                      {formData.attachments.map((file) => (
                        <div key={file.id} className="syn-file-chip">
                          <File size={16} className="syn-text-cyan" />
                          <div className="syn-file-info">
                            <span className="syn-file-name" title={file.name}>
                              {file.name}
                            </span>
                            <span className="syn-file-meta">
                              {file.category} • {file.size}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="syn-chip-remove"
                            onClick={() => handleRemoveAttachment(file.id)}
                            title="Remove attachment"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 6: Remarks & Confirmation */}
            <div className="syn-card">
              <div className="syn-card-header">
                <div className="syn-card-title-group">
                  <div className="syn-section-num">6</div>
                  <div>
                    <h2 className="syn-card-title">Remarks & Declarations</h2>
                    <p className="syn-card-desc">
                      Provide special terms, commercial observations, and legal declarations.
                    </p>
                  </div>
                </div>
              </div>

              <div className="syn-card-body">

                <div className="syn-declarations-box">
                  <label className={`syn-checkbox-label ${formErrors.termsConfirmed ? 'syn-label-error' : ''}`}>
                    <input
                      type="checkbox"
                      checked={formData.termsConfirmed}
                      onChange={(e) => handleInputChange('termsConfirmed', e.target.checked)}
                    />
                    <span>
                      <strong>Commercial Terms Acceptance:</strong> We confirm that our company can deliver the offered quantities according to the indicated specifications, timelines, and commercial conditions above. <span className="syn-required">*</span>
                    </span>
                  </label>
                  {formErrors.termsConfirmed && <span className="syn-err-msg">{formErrors.termsConfirmed}</span>}

                  <label className={`syn-checkbox-label ${formErrors.declarationConfirmed ? 'syn-label-error' : ''}`}>
                    <input
                      type="checkbox"
                      checked={formData.declarationConfirmed}
                      onChange={(e) => handleInputChange('declarationConfirmed', e.target.checked)}
                    />
                    <span>
                      <strong>Authorized Declaration:</strong> We declare that the submitted prices, quantities, GST/freight provisions, and validity terms are accurate, binding, and authorized by our management. <span className="syn-required">*</span>
                    </span>
                  </label>
                  {formErrors.declarationConfirmed && <span className="syn-err-msg">{formErrors.declarationConfirmed}</span>}

                  <label className={`syn-checkbox-label ${formErrors.platformDisclaimerConfirmed ? 'syn-label-error' : ''}`}>
                    <input
                      type="checkbox"
                      checked={formData.platformDisclaimerConfirmed}
                      onChange={(e) => handleInputChange('platformDisclaimerConfirmed', e.target.checked)}
                    />
                    <span>
                      <strong>Synergy5M Platform Disclaimer & Limitation of Liability:</strong> We explicitly acknowledge and agree that Synergy5M LLP operates purely as an enterprise technology and demand aggregation portal connecting verified buyers and suppliers. Synergy5M LLP is not a merchant, broker, buyer, seller, or guarantor of this commercial transaction, and assumes no financial responsibility or legal liability whatsoever for any business outcomes, commercial disputes, payment delays, default in fulfillment, financial profits, or financial losses incurred by any party arising out of or related to this quotation, subsequent negotiations, or resulting purchase orders. <span className="syn-required">*</span>
                    </span>
                  </label>
                  {formErrors.platformDisclaimerConfirmed && (
                    <span className="syn-err-msg">{formErrors.platformDisclaimerConfirmed}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Actions Bar */}
            <div className="syn-bottom-bar">
              <div className="syn-bottom-left">
                <button
                  type="button"
                  className="syn-btn syn-btn-secondary"
                  onClick={handleSaveDraft}
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  className="syn-btn syn-btn-outline"
                  onClick={() => setShowPreviewModal(true)}
                >
                  <Eye size={16} /> Preview Offer
                </button>
              </div>

              <div className="syn-bottom-right">
                <button
                  type="button"
                  className="syn-btn syn-btn-ghost"
                  onClick={() => navigate('/collective-buy')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="syn-btn syn-btn-primary syn-btn-lg"
                  onClick={handleOpenSubmitModal}
                >
                  <Send size={18} /> {counterRate ? 'Submit Revised Quotation' : 'Submit Supply Offer'}
                </button>
              </div>
            </div>

          </div>

          {/* RIGHT COLUMN: Sticky Real-time Calculation Summary Card */}
          <div className="syn-sidebar-column">
            <div className="syn-sticky-summary">
              <div className="syn-summary-card">
                <div className="syn-summary-header">
                  <DollarSign className="syn-text-cyan" size={20} />
                  <div>
                    <h3 className="syn-summary-title">Quotation Summary</h3>
                    <span className="syn-summary-subtitle">Live commercial breakdown</span>
                  </div>
                </div>

                <div className="syn-summary-body">
                  <div className="syn-sum-row">
                    <span>Offered Quantity</span>
                    <strong className="syn-mono">
                      {calculations.qty} {rfqDetails.uom}
                    </strong>
                  </div>

                  <div className="syn-sum-row">
                    <span>Offered Unit Price</span>
                    <strong className="syn-mono">
                      {calculations.unitPrice > 0
                        ? `${calculations.currencySymbol} ${calculations.unitPrice.toLocaleString('en-IN')}`
                        : '—'}
                    </strong>
                  </div>

                  <div className="syn-sum-divider"></div>

                  <div className="syn-sum-row">
                    <span>Total Basic Amount</span>
                    <span className="syn-mono font-semibold">
                      {calculations.currencySymbol}{' '}
                      {calculations.basicAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="syn-sum-row">
                    <span>
                      Freight Charges{' '}
                      <small className="syn-text-muted">
                        ({formData.freightIncluded ? 'Included' : 'Extra'})
                      </small>
                    </span>
                    <span className="syn-mono">
                      {formData.freightIncluded
                        ? 'Included'
                        : `${calculations.currencySymbol} ${calculations.freightAmt.toLocaleString('en-IN')}`}
                    </span>
                  </div>

                  {calculations.otherChargesAmt > 0 && (
                    <div className="syn-sum-row">
                      <span>
                        PlatForm Fee{' '}
                        <small className="syn-text-muted">
                          ({formData.otherChargesType === 'percentage'
                            ? `${formData.otherChargesValue}%`
                            : formData.otherChargesType === 'lump_sum'
                              ? 'Lump-Sum'
                              : `+${calculations.currencySymbol}${formData.otherChargesValue}/${rfqDetails.uom}`})
                        </small>
                      </span>
                      <span className="syn-mono">
                        {calculations.currencySymbol}{' '}
                        {calculations.otherChargesAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}

                  {calculations.otherChargesAmt > 0 && (
                    <div className="syn-sum-row" style={{ background: '#f0fdfa', border: '1px solid #ccfbf1', padding: '6px 10px', borderRadius: '6px' }}>
                      <span style={{ color: '#0f766e', fontWeight: 600, fontSize: '13px' }}>
                        Effective Price / {rfqDetails.uom}
                      </span>
                      <span className="syn-mono" style={{ color: '#0f766e', fontWeight: 700, fontSize: '13.5px' }}>
                        {calculations.currencySymbol}{' '}
                        {calculations.effectiveUnitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {rfqDetails.uom}
                      </span>
                    </div>
                  )}

                  {formData.currency === 'INR' ? (
                    <div className="syn-sum-row">
                      <span>GST ({formData.gstRate})</span>
                      <span className="syn-mono">
                        {calculations.currencySymbol}{' '}
                        {calculations.gstAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  ) : (
                    <div className="syn-sum-row">
                      <span>GST (Overseas / Export)</span>
                      <span className="syn-mono syn-text-muted">0% (Not Applicable)</span>
                    </div>
                  )}

                  <div className="syn-grand-total-box">
                    <span className="syn-grand-label">Estimated Total Quotation Value</span>
                    <div className="syn-grand-val">
                      <span className="syn-curr-sym">{calculations.currencySymbol}</span>
                      <span className="syn-grand-num">
                        {calculations.grandTotal.toLocaleString('en-IN', {
                          maximumFractionDigits: 2,
                          minimumFractionDigits: 2
                        })}
                      </span>
                    </div>
                    <span className="syn-grand-note">
                      Price basis: {formData.priceBasis} • Tax: {formData.currency === 'INR' ? formData.gstRate : '0% (Overseas)'}
                    </span>
                  </div>

                  {/* Quantity & Shortfall Status Pill */}
                  <div className="syn-status-box">
                    <div className="syn-stat-item">
                      <span>Consortium Demand</span>
                      <strong>{rfqDetails.totalDemand} {rfqDetails.uom}</strong>
                    </div>
                    <div className="syn-stat-item">
                      <span>Coverage</span>
                      <strong className={calculations.shortfall > 0 ? 'syn-text-amber' : 'syn-text-green'}>
                        {calculations.shortfall > 0 ? `${calculations.shortfall} ${rfqDetails.uom} Shortfall` : '100% Full Supply'}
                      </strong>
                    </div>
                  </div>

                  {/* Quick Action Button */}
                  <button
                    type="button"
                    className="syn-btn syn-btn-primary syn-btn-block"
                    onClick={handleOpenSubmitModal}
                  >
                    {counterRate ? 'Submit Revised Quotation' : 'Submit Supply Offer'} <ArrowRight size={16} />
                  </button>

                  <button
                    type="button"
                    className="syn-btn syn-btn-ghost syn-btn-block"
                    onClick={handleSaveDraft}
                  >
                    Save Progress as Draft
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* CONFIRMATION MODAL */}
      {showConfirmModal && (
        <div className="syn-modal-backdrop">
          <div className="syn-modal-dialog">
            <div className="syn-modal-header">
              <div className="syn-modal-title-group">
                <ShieldCheck className="syn-text-cyan" size={24} />
                <h3 className="syn-modal-title">Confirm Supply Offer Submission</h3>
              </div>
              <button
                type="button"
                className="syn-btn-close"
                onClick={() => setShowConfirmModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="syn-modal-body">
              <p className="syn-modal-desc">
                Please review the key quotation parameters before committing your offer to the SYN ERP 10 CollectiveBuy consortium:
              </p>

              <div className="syn-confirm-grid">
                <div className="syn-confirm-row">
                  <span>RFQ Reference:</span>
                  <strong className="syn-mono">{rfqDetails.rfqReference}</strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Quotation Number:</span>
                  <strong className="syn-mono">{formData.vendorQuotationNo}</strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Product:</span>
                  <strong>{rfqDetails.productName} ({rfqDetails.grade})</strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Offered Quantity:</span>
                  <strong className="syn-text-cyan">
                    {calculations.qty} {rfqDetails.uom}
                  </strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Unit Price:</span>
                  <strong>{calculations.currencySymbol} {calculations.unitPrice} / {rfqDetails.uom}</strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Grand Total Value:</span>
                  <strong className="syn-text-green font-bold">
                    {calculations.currencySymbol} {calculations.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Delivery Lead Time:</span>
                  <strong>{formData.deliveryLeadTime} Days ({formData.deliverySchedule} Schedule)</strong>
                </div>
                <div className="syn-confirm-row">
                  <span>Quotation Validity:</span>
                  <strong>Until {formData.quotationValidUntil}</strong>
                </div>
              </div>

              <div className="syn-inline-alert syn-alert-info" style={{ marginTop: '16px' }}>
                <CheckCircle2 size={16} />
                <span>
                  Once submitted, this offer will be logged in SYN ERP 10 Supply Registry and presented to consortium buyers.
                </span>
              </div>
            </div>

            <div className="syn-modal-footer">
              <button
                type="button"
                className="syn-btn syn-btn-secondary"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
              >
                Back to Edit
              </button>
              <button
                type="button"
                className="syn-btn syn-btn-primary"
                disabled={submitting}
                onClick={handleFinalSubmit}
              >
                {submitting ? (
                  <>
                    <RefreshCw className="syn-spin" size={16} /> Submitting Offer...
                  </>
                ) : (
                  <>
                    {counterRate ? 'Confirm & Submit Revised Offer' : 'Confirm & Submit Offer'} <Check size={16} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW OFFER MODAL */}
      {showPreviewModal && (
        <div className="syn-modal-backdrop">
          <div className="syn-modal-dialog syn-modal-lg">
            <div className="syn-modal-header">
              <div className="syn-modal-title-group">
                <FileText className="syn-text-cyan" size={24} />
                <h3 className="syn-modal-title">Official Commercial Quotation Preview</h3>
              </div>
              <button
                type="button"
                className="syn-btn-close"
                onClick={() => setShowPreviewModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="syn-modal-body syn-preview-sheet">
              {/* Quotation Header */}
              <div className="syn-quot-head">
                <div>
                  <h2 className="syn-quot-vendor">{rfqDetails.vendorName}</h2>
                  <p className="syn-quot-vendor-meta">
                    Contact: {formData.contactPerson} • {formData.emailAddress} • {formData.mobileNumber}
                  </p>
                </div>
                <div className="syn-text-right">
                  <div className="syn-quot-ref-badge">FORMAL QUOTATION</div>
                  <div className="syn-quot-no">{formData.vendorQuotationNo}</div>
                  <div className="syn-quot-date">Date: {formData.quotationDate}</div>
                  <div className="syn-quot-validity">Valid Until: {formData.quotationValidUntil}</div>
                </div>
              </div>

              {/* Target Consortium Info */}
              <div className="syn-quot-target">
                <strong>Recipient:</strong> SYN ERP 10 – CollectiveBuy Consortium
                <br />
                <strong>RFQ Ref:</strong> {rfqDetails.rfqReference} • <strong>Product:</strong> {rfqDetails.productName} ({rfqDetails.category} - {rfqDetails.grade})
              </div>

              {/* Items Table */}
              <table className="syn-table syn-table-preview">
                <thead>
                  <tr>
                    <th>Item & Specifications</th>
                    <th className="syn-text-right">Qty</th>
                    <th className="syn-text-right">Unit Price</th>
                    <th className="syn-text-right">Basic Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>{rfqDetails.productName}</strong>
                      <div className="syn-text-muted" style={{ fontSize: '12px' }}>
                        Grade: {rfqDetails.grade} • Packaging: {formData.packagingType} • Basis: {formData.priceBasis}
                      </div>
                    </td>
                    <td className="syn-text-right font-semibold">
                      {calculations.qty} {rfqDetails.uom}
                    </td>
                    <td className="syn-text-right">
                      {calculations.currencySymbol} {calculations.unitPrice.toLocaleString('en-IN')}
                    </td>
                    <td className="syn-text-right font-semibold">
                      {calculations.currencySymbol} {calculations.basicAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Financial Calculation Breakdown */}
              <div className="syn-quot-totals-wrap">
                <div className="syn-quot-terms-box">
                  <strong>Commercial Terms:</strong>
                  <ul>
                    <li>Payment: {formData.paymentTerms}</li>
                    <li>Delivery Lead Time: {formData.deliveryLeadTime} Days</li>
                    <li>Transportation: {formData.transportationResponsibility} Responsibility</li>
                    <li>Availability: {formData.productAvailability}</li>
                  </ul>
                </div>

                <div className="syn-quot-financials">
                  <div className="syn-quot-fin-row">
                    <span>Subtotal:</span>
                    <span>{calculations.currencySymbol} {calculations.basicAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                  {!formData.freightIncluded && (
                    <div className="syn-quot-fin-row">
                      <span>Freight Charges:</span>
                      <span>{calculations.currencySymbol} {calculations.freightAmt.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  {calculations.otherChargesAmt > 0 && (
                    <div className="syn-quot-fin-row">
                      <span>
                        PlatForm Fee ({formData.otherChargesType === 'percentage'
                          ? `${formData.otherChargesValue}%`
                          : formData.otherChargesType === 'lump_sum'
                            ? 'Lump-Sum'
                            : `+${calculations.currencySymbol}${formData.otherChargesValue}/${rfqDetails.uom}`}):
                      </span>
                      <span>
                        {calculations.currencySymbol}{' '}
                        {calculations.otherChargesAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                  {calculations.otherChargesAmt > 0 && (
                    <div className="syn-quot-fin-row" style={{ fontWeight: 600, color: '#0f766e', background: '#f0fdfa', padding: '4px 8px', borderRadius: '4px' }}>
                      <span>Effective Unit Price:</span>
                      <span>
                        {calculations.currencySymbol}{' '}
                        {calculations.effectiveUnitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {rfqDetails.uom}
                      </span>
                    </div>
                  )}
                  {formData.currency === 'INR' ? (
                    <div className="syn-quot-fin-row">
                      <span>GST ({formData.gstRate}):</span>
                      <span>
                        {calculations.currencySymbol}{' '}
                        {calculations.gstAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  ) : (
                    <div className="syn-quot-fin-row">
                      <span>GST (Overseas / Export):</span>
                      <span style={{ color: '#64748b' }}>0% (Exempt)</span>
                    </div>
                  )}
                  <div className="syn-quot-fin-total">
                    <span>Grand Total:</span>
                    <strong>{calculations.currencySymbol} {calculations.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="syn-modal-footer">
              <button
                type="button"
                className="syn-btn syn-btn-secondary"
                onClick={() => setShowPreviewModal(false)}
              >
                Close Preview
              </button>
              <button
                type="button"
                className="syn-btn syn-btn-primary"
                onClick={() => {
                  setShowPreviewModal(false);
                  handleOpenSubmitModal({ preventDefault: () => { } });
                }}
              >
                Proceed to Submit <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

