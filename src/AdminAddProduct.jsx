import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getAuthHeaders, clearAdminSession } from './AdminAuthGuard';
import { confirmDelete, showDeleteAlert } from './utils/confirmDelete';
import {
  Package,
  Layers,
  Inbox,
  Plus,
  Trash2,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowLeft,
  Eye,
  Building2,
  Check,
  Calendar,
  X,
  FileText,
  AlertTriangle,
  Menu,
  ExternalLink,
  Search,
  Database,
  RefreshCw,
  Mail,
  Phone,
  MapPin,
  User,
  Warehouse,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  LayoutDashboard,
  ArrowRight,
  FileCheck,
  Send,
  TrendingUp,
  ArrowUpRight,

  Award,
  ShieldCheck,
  LogOut,
  Pencil
} from 'lucide-react';
import './AdminAddProduct.css';

// Initial empty state for Add/Edit Product form
const INITIAL_FORM_DATA = {
  // 1. Basic details
  productName: '',
  category: '',
  gradeVariant: '',
  sku: '',
  hsnCode: '',
  shortDescription: '',
  primaryImage: null,
  additionalImages: [],

  // 2. Specifications
  specifications: [],
  applicationEndUse: '',
  packagingType: '',
  tdsDocument: null,

  // 3. Quantity and units
  uom: 'MT',
  minEnquiryQuantity: '',
  maxEnquiryQuantity: '',

  // 4. Sourcing
  sourcingOptions: ['Domestic'],
  allowedImportOrigins: [],
  defaultDeliveryWindow: '',

  // 5. Enquiry window
  opportunityStatus: 'Open for Enquiries',
  enquiryOpeningDate: '',
  enquiryClosingDate: '',

  // 6. Public display and visibility
  showOnHomepage: true,
  showEnquiryCountPublicly: false,
  showAggregateDemandPublicly: false,
  showToSuppliers: false,
  eligibleSuppliers: [],
  displayOrder: 1,

  // 7. Commercial settings (Admin only)
  successFeeDomesticPercent: '',
  successFeeImportPercent: '',
  feeNotes: '',
  internalNotes: '',

  // 8. SEO
  seoTitle: '',
  seoDescription: ''
};

// Format ISO / SQL Date strings into YYYY-MM-DD for HTML <input type="date">
const formatDateForInput = (value) => {
  if (!value) return '';
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
};

// Sample categories for industrial MSME raw materials
const CATEGORIES = [
  'PVC Resin',
  'Engineering Polymers',
  'Polyolefins (HDPE/LLDPE/PP)',
  'Industrial Chemicals',
  'Specialty Additives & Stabilizers',
  'Solvents & Plasticizers',
  'SOLVENTS',
  'GASES',
  'DRUG INTERMEDIATES',
  'BAGS, ROLLS, SHEETS, LINER(LD, HD, PP, HM)'
];

const DEFAULT_UOM_OPTIONS = ['MT', 'Kg', 'Liters', 'Nos', 'Pieces', 'Bags', 'Meters'];

// Pre-defined import countries
const IMPORT_COUNTRIES = [
  'China',
  'Taiwan',
  'South Korea',
  'Japan',
  'USA',
  'Saudi Arabia',
  'UAE',
  'Germany',
  'Thailand',
  'Vietnam'
];

export default function AdminAddProduct({ initialTab }) {
  const navigate = useNavigate();
  const location = useLocation();

  // Determine initial active view: 'dashboard' | 'form' | 'table' | 'enquiries'
  const getTabFromLocation = useCallback(() => {
    const path = (location.pathname || '').toLowerCase();
    const params = new URLSearchParams(location.search || '');
    const tabParam = params.get('tab');
    if (tabParam && ['dashboard', 'form', 'table', 'enquiries'].includes(tabParam)) return tabParam;
    if (path.includes('dashboard')) return 'dashboard';
    if (path.includes('enquiries') || path.includes('collective-enquiries')) return 'enquiries';
    if (path.includes('/add')) return 'form';
    if (path.includes('products')) return 'table';
    if (initialTab) return initialTab;
    return 'dashboard';
  }, [initialTab, location.pathname, location.search]);

  // View switch: 'dashboard' | 'form' | 'table' | 'enquiries'
  const [activeAdminTab, setActiveAdminTab] = useState(getTabFromLocation);

  // Database Products state
  const [dbProducts, setDbProducts] = useState([]);
  const [loadingDbProducts, setLoadingDbProducts] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [tableCategoryFilter, setTableCategoryFilter] = useState('All');
  const [productViewMode, setProductViewMode] = useState('table'); // 'table' | 'cards'
  const [selectedProductForDetail, setSelectedProductForDetail] = useState(null);
  const [editingProductId, setEditingProductId] = useState(null);
  const [editingProductSnapshot, setEditingProductSnapshot] = useState(null);

  // Collective Enquiries state
  const [enquiries, setEnquiries] = useState([]);
  const [loadingEnquiries, setLoadingEnquiries] = useState(false);
  const [enquirySearch, setEnquirySearch] = useState('');
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState('All');

  // Potential Vendor Categories & UOM Master states (dynamically fetched)
  const [categories, setCategories] = useState(CATEGORIES);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [uomOptions, setUomOptions] = useState(DEFAULT_UOM_OPTIONS);
  const [loadingUoms, setLoadingUoms] = useState(false);

  // Sidebar mobile toggle
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Sidebar desktop collapse toggle (minimized to icon only)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Mobile preview view switch ('form' | 'preview')
  const [mobileTab, setMobileTab] = useState('form');

  // Status & toast notifications
  const [toast, setToast] = useState(null); // { type: 'success' | 'info' | 'error', message: '' }
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // File drag states
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  // Form State (no pre-entered dummy data)
  const [formData, setFormData] = useState(() => ({ ...INITIAL_FORM_DATA }));

  // Notification helper
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  // Change handlers
  const updateField = (field, value) => {
    setIsDirty(true);
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Image upload handling (max 5MB, JPG/PNG/WebP)
  const handleImageFileSelect = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Only JPG, PNG, and WebP images are allowed.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image size must be 5MB or smaller.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setIsDirty(true);
      setFormData((prev) => ({
        ...prev,
        primaryImage: {
          name: file.name,
          size: `${(file.size / 1024).toFixed(1)} KB`,
          url: e.target.result
        }
      }));
    };
    reader.readAsDataURL(file);
  };

  // Additional image gallery handling
  const handleAdditionalImageSelect = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Only JPG, PNG, and WebP images are allowed.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Gallery image size must be 5MB or smaller.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setIsDirty(true);
      setFormData((prev) => ({
        ...prev,
        additionalImages: [
          ...prev.additionalImages,
          {
            name: file.name,
            size: `${(file.size / 1024).toFixed(1)} KB`,
            url: e.target.result
          }
        ]
      }));
    };
    reader.readAsDataURL(file);
  };

  // Sourcing checkboxes
  const toggleSourcingOption = (option) => {
    setIsDirty(true);
    setFormData((prev) => {
      const exists = prev.sourcingOptions.includes(option);
      let updated;
      if (exists) {
        updated = prev.sourcingOptions.filter((o) => o !== option);
      } else {
        updated = [...prev.sourcingOptions, option];
      }
      return { ...prev, sourcingOptions: updated };
    });
  };

  // Allowed import origin tag toggle
  const toggleImportOrigin = (country) => {
    setIsDirty(true);
    setFormData((prev) => {
      const exists = prev.allowedImportOrigins.includes(country);
      const updated = exists
        ? prev.allowedImportOrigins.filter((c) => c !== country)
        : [...prev.allowedImportOrigins, country];
      return { ...prev, allowedImportOrigins: updated };
    });
  };

  // Data Loaders from Database (Strictly from SQL Server Database)
  const loadDbProducts = async () => {
    try {
      setLoadingDbProducts(true);
      // Purge any legacy localStorage cache
      try {
        localStorage.removeItem('s5m_published_products');
      } catch (e) { }

      const res = await fetch('/api/admin/products', { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          // Strictly use database data (even if empty array [])
          setDbProducts(json.data);
          setLoadingDbProducts(false);
          return;
        }
      }
    } catch (e) {
      console.warn('Could not load db products:', e);
    } finally {
      setLoadingDbProducts(false);
    }
    setDbProducts([]);
  };

  const loadEnquiries = async () => {
    try {
      setLoadingEnquiries(true);
      const res = await fetch('/api/admin/collective-enquiries', { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setEnquiries(json.data);
        }
      }
    } catch (e) {
      console.warn('Could not load collective enquiries:', e);
    } finally {
      setLoadingEnquiries(false);
    }
  };

  const handleUpdateEnquiryStatus = async (id, status) => {
    try {
      const res = await fetch(`/api/admin/collective-enquiries/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`Enquiry #${id} marked as ${status}`, 'success');
        loadEnquiries();
      } else {
        showToast('Failed to update status', 'error');
      }
    } catch (err) {
      showToast('Error updating enquiry: ' + err.message, 'error');
    }
  };

  const handleDeleteEnquiry = async (id, company) => {
    const confirmed = await confirmDelete({
      title: 'Do you want to delete?',
      text: `Do you want to delete enquiry #${id} from "${company}"? This action cannot be undone.`
    });
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/admin/collective-enquiries/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`Enquiry #${id} deleted from database`, 'success');
        showDeleteAlert({
          success: true,
          title: 'Deleted!',
          text: `Enquiry #${id} has been deleted successfully.`
        });
        loadEnquiries();
      } else {
        showToast('Failed to delete enquiry', 'error');
        showDeleteAlert({
          success: false,
          text: json.message || 'Failed to delete enquiry.'
        });
      }
    } catch (err) {
      showToast('Error deleting enquiry: ' + err.message, 'error');
      showDeleteAlert({
        success: false,
        text: err.message || 'Error deleting enquiry.'
      });
    }
  };

  // Fetch Potential Vendor Categories (matching other pages)
  const loadVendorCategories = async () => {
    try {
      setLoadingCategories(true);
      const res = await fetch('/api/vendor-filters', { credentials: 'include', headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.categories) && data.categories.length > 0) {
          const sorted = [...data.categories].filter(Boolean).sort((a, b) => a.localeCompare(b));
          setCategories(sorted);
          return;
        }
      }
    } catch (e) {
      // Fallback if needed
    }

    try {
      const fallbackRes = await fetch('/api/enquiry-categories');
      if (fallbackRes.ok) {
        const fallbackData = await fallbackRes.json();
        if (Array.isArray(fallbackData) && fallbackData.length > 0) {
          setCategories(fallbackData.filter(Boolean).sort((a, b) => a.localeCompare(b)));
        }
      }
    } catch (e) {
    } finally {
      setLoadingCategories(false);
    }
  };

  // Fetch Units of Measurement dynamically from [dbo].[UOMTbl]
  const loadUomOptions = async () => {
    try {
      setLoadingUoms(true);
      const res = await fetch('/api/units');
      if (res.ok) {
        const data = await res.json();
        const rawList = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
        const cleaned = Array.from(
          new Set(
            rawList
              .map((u) => (typeof u === 'string' ? u.trim() : String(u?.Unit_Of_Measurement || u || '').trim()))
              .filter(Boolean)
          )
        );
        if (cleaned.length > 0) {
          setUomOptions(cleaned);
          setFormData((prev) => {
            if (!prev.uom) return prev;
            const exact = cleaned.find((u) => u === prev.uom);
            if (exact) return prev;
            const caseMatch = cleaned.find((u) => u.toLowerCase() === prev.uom.toLowerCase());
            return caseMatch ? { ...prev, uom: caseMatch } : prev;
          });
        }
      }
    } catch (e) {
      console.warn('Could not load UOM options:', e);
    } finally {
      setLoadingUoms(false);
    }
  };

  // Live Supply Offer & RFQ Metrics state
  const [supplyMetrics, setSupplyMetrics] = useState({
    totalSent: 0,
    distinctProducts: 0,
    totalSubmitted: 0,
    responseRate: 0
  });

  const loadSupplyMetrics = useCallback(async () => {
    try {
      const [sentRes, subRes] = await Promise.all([
        fetch('/api/supply-offers/sent', { headers: getAuthHeaders() }).then(r => r.json()).catch(() => ({ success: false, data: [] })),
        fetch('/api/supply-offers/submitted', { headers: getAuthHeaders() }).then(r => r.json()).catch(() => ({ success: false, data: [] }))
      ]);

      const sentData = (sentRes.success && Array.isArray(sentRes.data)) ? sentRes.data : [];
      const subData = (subRes.success && Array.isArray(subRes.data)) ? subRes.data : [];

      const totalSent = sentData.length;
      const totalSubmitted = subData.length;
      const distinctProducts = new Set([
        ...sentData.map(s => s.ProductName),
        ...subData.map(o => o.ProductName)
      ].filter(Boolean)).size;

      const sentWithSubmissions = sentData.filter(s => (s.SubmittedOffersCount || 0) > 0).length;
      const responseRate = totalSent > 0 ? Math.round((sentWithSubmissions / totalSent) * 100) : (totalSubmitted > 0 ? 100 : 0);

      setSupplyMetrics({
        totalSent,
        distinctProducts,
        totalSubmitted,
        responseRate
      });
    } catch (e) { }
  }, []);

  // Initial load from Database on mount
  useEffect(() => {
    loadDbProducts();
    loadEnquiries();
    loadVendorCategories();
    loadUomOptions();
    loadSupplyMetrics();
  }, [loadSupplyMetrics]);

  // Sync activeAdminTab if location or initialTab changes
  useEffect(() => {
    const tab = getTabFromLocation();
    setActiveAdminTab(tab);
    if (tab === 'dashboard') {
      loadDbProducts();
      loadEnquiries();
      loadSupplyMetrics();
    } else if (tab === 'enquiries') {
      loadEnquiries();
    } else if (tab === 'table') {
      loadDbProducts();
    }
  }, [getTabFromLocation, loadSupplyMetrics]);

  // Reset form to clean empty Add state
  const resetToEmptyForm = useCallback(() => {
    setEditingProductId(null);
    setEditingProductSnapshot(null);
    setFormData({ ...INITIAL_FORM_DATA });
    setHasAttemptedSubmit(false);
    setIsDirty(false);
  }, []);

  // Populate form from an existing product and open Edit mode
  const handleStartEditProduct = (product) => {
    if (!product) return;
    const pm = product.productMaster || {};
    const opp = product.opportunity || {};
    const vis = opp.visibility || {};
    const comm = opp.commercial || {};
    const seo = opp.seo || {};

    const rawUom = (pm.uom || product.uom || 'MT').trim();
    const matchedUom =
      uomOptions.find((u) => u.toLowerCase() === rawUom.toLowerCase()) || rawUom || 'MT';

    const rawImg =
      pm.primaryImage?.url
        ? pm.primaryImage
        : product.primaryImage?.url
          ? product.primaryImage
          : product.image
            ? { name: 'Current Product Image', size: 'Saved', url: product.image }
            : null;

    setSelectedProductForDetail(null);
    setEditingProductId(product.id);
    setEditingProductSnapshot(product);
    setHasAttemptedSubmit(false);
    setIsDirty(false);

    setFormData({
      productName: pm.productName || product.productName || '',
      category: pm.category || product.category || '',
      gradeVariant: pm.gradeVariant || product.gradeVariant || '',
      sku: pm.sku || product.sku || '',
      hsnCode: pm.hsnCode || product.hsnCode || '',
      shortDescription: pm.shortDescription || product.shortDescription || '',
      primaryImage: rawImg,
      additionalImages: Array.isArray(pm.additionalImages) ? pm.additionalImages : [],

      specifications: Array.isArray(pm.specifications) ? pm.specifications : [],
      applicationEndUse: pm.applicationEndUse || product.applicationEndUse || '',
      packagingType: pm.packagingType || product.packagingType || '',
      tdsDocument: pm.tdsDocument || null,

      uom: matchedUom,
      minEnquiryQuantity:
        opp.minEnquiryQuantity !== null && opp.minEnquiryQuantity !== undefined
          ? String(opp.minEnquiryQuantity)
          : product.minEnquiryQuantity !== null && product.minEnquiryQuantity !== undefined
            ? String(product.minEnquiryQuantity)
            : '',
      maxEnquiryQuantity:
        opp.maxEnquiryQuantity !== null && opp.maxEnquiryQuantity !== undefined
          ? String(opp.maxEnquiryQuantity)
          : product.maxEnquiryQuantity !== null && product.maxEnquiryQuantity !== undefined
            ? String(product.maxEnquiryQuantity)
            : '',

      sourcingOptions:
        Array.isArray(opp.sourcingOptions) && opp.sourcingOptions.length > 0
          ? opp.sourcingOptions
          : ['Domestic'],
      allowedImportOrigins: Array.isArray(opp.allowedImportOrigins) ? opp.allowedImportOrigins : [],
      defaultDeliveryWindow: opp.defaultDeliveryWindow || product.defaultDeliveryWindow || '',

      opportunityStatus: opp.status || product.opportunityStatus || product.status || 'Open for Enquiries',
      enquiryOpeningDate: formatDateForInput(opp.enquiryOpeningDate || product.enquiryOpeningDate),
      enquiryClosingDate: formatDateForInput(opp.enquiryClosingDate || product.enquiryClosingDate),

      showOnHomepage: vis.showOnHomepage !== undefined ? vis.showOnHomepage : true,
      showEnquiryCountPublicly: Boolean(vis.showEnquiryCountPublicly),
      showAggregateDemandPublicly: Boolean(vis.showAggregateDemandPublicly),
      showToSuppliers: Boolean(vis.showToSuppliers),
      eligibleSuppliers: Array.isArray(vis.eligibleSuppliers) ? vis.eligibleSuppliers : [],
      displayOrder: vis.displayOrder !== undefined ? vis.displayOrder : 1,

      successFeeDomesticPercent: comm.successFeeDomesticPercent || '',
      successFeeImportPercent: comm.successFeeImportPercent || '',
      feeNotes: comm.feeNotes || '',
      internalNotes: comm.internalNotes || '',

      seoTitle: seo.title || '',
      seoDescription: seo.description || ''
    });

    setActiveAdminTab('form');
    navigate('/admin/products/add', { replace: false });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Tab switch handler with URL synchronization
  const switchTab = (tab) => {
    setActiveAdminTab(tab);
    if (tab === 'dashboard') {
      resetToEmptyForm();
      loadDbProducts();
      loadEnquiries();
      loadSupplyMetrics();
      navigate('/admin/dashboard', { replace: false });
    } else if (tab === 'enquiries') {
      resetToEmptyForm();
      loadEnquiries();
      navigate('/admin/collective-enquiries', { replace: false });
    } else if (tab === 'table') {
      resetToEmptyForm();
      loadDbProducts();
      navigate('/admin/products', { replace: false });
    } else {
      resetToEmptyForm();
      navigate('/admin/products/add', { replace: false });
    }
  };

  // Delete product
  const handleDeleteProduct = async (id, name) => {
    const confirmed = await confirmDelete({
      title: 'Do you want to delete?',
      text: `Do you want to delete "${name || id}"? This action cannot be undone.`
    });
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (res.ok && json.success) {
        // Clear any localStorage cache
        try {
          localStorage.removeItem('s5m_published_products');
        } catch (e) { }

        showToast(json.message || 'Product removed from database', 'success');
        showDeleteAlert({
          success: true,
          title: 'Deleted!',
          text: json.message || `"${name || id}" has been deleted successfully.`
        });
        loadDbProducts();
      } else {
        showToast('Failed to delete product', 'error');
        showDeleteAlert({
          success: false,
          text: json.message || 'Failed to delete product.'
        });
      }
    } catch (err) {
      showToast('Error deleting product: ' + err.message, 'error');
      showDeleteAlert({
        success: false,
        text: err.message || 'Error deleting product.'
      });
    }
  };

  // Filtered DB products for the Database Table view
  const availableCategories = useMemo(() => {
    const cats = new Set();
    dbProducts.forEach((p) => {
      const c = p.productMaster?.category || p.category;
      if (c) cats.add(c);
    });
    return Array.from(cats);
  }, [dbProducts]);

  const filteredDbProducts = useMemo(() => {
    return dbProducts.filter((item) => {
      const name = item.productMaster?.productName || item.productName || '';
      const cat = item.productMaster?.category || item.category || '';
      const grade = item.productMaster?.gradeVariant || item.gradeVariant || '';
      const sku = item.productMaster?.sku || item.sku || '';
      const q = tableSearch.toLowerCase().trim();

      const matchesSearch =
        !q ||
        name.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        grade.toLowerCase().includes(q) ||
        sku.toLowerCase().includes(q) ||
        (item.id && item.id.toLowerCase().includes(q));

      const matchesCat =
        tableCategoryFilter === 'All' ||
        cat.toLowerCase() === tableCategoryFilter.toLowerCase();

      return matchesSearch && matchesCat;
    });
  }, [dbProducts, tableSearch, tableCategoryFilter]);

  // Filtered enquiries for the Enquiries Table view
  const filteredEnquiries = useMemo(() => {
    return enquiries.filter((item) => {
      const q = enquirySearch.toLowerCase().trim();
      const company = (item.CompanyName || item.companyName || '').toLowerCase();
      const person = (item.ContactPerson || item.contactPerson || '').toLowerCase();
      const product = (item.ProductName || item.productName || '').toLowerCase();
      const email = (item.Email || item.email || '').toLowerCase();
      const phone = (item.Phone || item.phone || '').toLowerCase();
      const location = (item.DeliveryLocation || item.deliveryLocation || '').toLowerCase();
      const idStr = String(item.Id || item.id || '');

      const matchesSearch =
        !q ||
        company.includes(q) ||
        person.includes(q) ||
        product.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        location.includes(q) ||
        idStr.includes(q);

      const status = item.Status || item.status || 'Submitted';
      const matchesStatus =
        enquiryStatusFilter === 'All' || status === enquiryStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [enquiries, enquirySearch, enquiryStatusFilter]);

  // Validation rules (aligned with active form fields only)
  const validationErrors = useMemo(() => {
    const errors = {};

    if (!formData.productName.trim()) {
      errors.productName = 'Product name is required';
    }
    if (!formData.category) {
      errors.category = 'Category selection is required';
    }
    if (!formData.gradeVariant.trim()) {
      errors.gradeVariant = 'Grade / variant is required';
    }
    if (formData.hsnCode && formData.hsnCode.trim() && !/^\d{4,10}$/.test(formData.hsnCode.trim())) {
      errors.hsnCode = 'HSN code must be 4 to 10 digits';
    }
    if (!formData.shortDescription.trim()) {
      errors.shortDescription = 'Short description is required';
    } else if (formData.shortDescription.length > 150) {
      errors.shortDescription = 'Description must not exceed 150 characters';
    }
    if (!formData.primaryImage) {
      errors.primaryImage = 'Product image is required';
    }
    if (!formData.uom) {
      errors.uom = 'Unit of measure is required';
    }
    const minQty = parseFloat(formData.minEnquiryQuantity);
    if (!formData.minEnquiryQuantity || isNaN(minQty) || minQty <= 0) {
      errors.minEnquiryQuantity = 'Valid minimum enquiry quantity (> 0) is required';
    }
    if (formData.maxEnquiryQuantity !== '' && formData.maxEnquiryQuantity !== null && formData.maxEnquiryQuantity !== undefined) {
      const maxQty = parseFloat(formData.maxEnquiryQuantity);
      if (isNaN(maxQty) || maxQty <= 0) {
        errors.maxEnquiryQuantity = 'Maximum quantity must be greater than 0';
      } else if (!isNaN(minQty) && maxQty < minQty) {
        errors.maxEnquiryQuantity = 'Maximum quantity must be >= minimum quantity';
      }
    }
    if (formData.sourcingOptions.length === 0) {
      errors.sourcingOptions = 'Select at least one sourcing option (Domestic or Import)';
    }
    if (!formData.opportunityStatus) {
      errors.opportunityStatus = 'Opportunity status is required';
    }
    if (!formData.enquiryClosingDate) {
      errors.enquiryClosingDate = 'Enquiry closing date is required';
    } else if (
      formData.enquiryOpeningDate &&
      new Date(formData.enquiryClosingDate) < new Date(formData.enquiryOpeningDate)
    ) {
      errors.enquiryClosingDate = 'Closing date must be on or after the opening date';
    }

    return errors;
  }, [formData]);

  const isValid = Object.keys(validationErrors).length === 0;

  // Duplicate master product warning check against live DB products
  const duplicateWarning = useMemo(() => {
    const nameMatch = formData.productName.trim().toLowerCase();
    const gradeMatch = formData.gradeVariant.trim().toLowerCase();
    if (!nameMatch || !gradeMatch) return null;

    const exists = dbProducts.some((item) => {
      if (editingProductId && item.id === editingProductId) return false;
      const pm = item.productMaster || {};
      return (pm.productName || '').toLowerCase() === nameMatch &&
        (pm.gradeVariant || '').toLowerCase() === gradeMatch;
    });

    if (exists) {
      return `Notice: A product record for "${formData.productName} (${formData.gradeVariant})" already exists in the database. Publishing will update or add a new round.`;
    }
    return null;
  }, [formData.productName, formData.gradeVariant, dbProducts, editingProductId]);

  // Form Completion Percentage (aligned with active form fields)
  const completionPercentage = useMemo(() => {
    const minQty = parseFloat(formData.minEnquiryQuantity);
    const requiredChecks = [
      Boolean(formData.productName.trim()),
      Boolean(formData.category),
      Boolean(formData.gradeVariant.trim()),
      Boolean(formData.shortDescription.trim() && formData.shortDescription.length <= 150),
      Boolean(formData.primaryImage),
      Boolean(formData.uom),
      Boolean(formData.minEnquiryQuantity && !isNaN(minQty) && minQty > 0),
      formData.sourcingOptions.length > 0,
      Boolean(formData.opportunityStatus),
      Boolean(
        formData.enquiryClosingDate &&
        (!formData.enquiryOpeningDate || new Date(formData.enquiryClosingDate) >= new Date(formData.enquiryOpeningDate))
      )
    ];

    const completed = requiredChecks.filter(Boolean).length;
    return Math.round((completed / requiredChecks.length) * 100);
  }, [formData]);

  // Structured payload separating Product Master and Opportunity Round
  const formattedPayload = useMemo(
    () => ({
      productMaster: {
        productName: formData.productName,
        category: formData.category,
        gradeVariant: formData.gradeVariant,
        sku: formData.sku || null,
        hsnCode: formData.hsnCode || null,
        shortDescription: formData.shortDescription,
        primaryImage: formData.primaryImage,
        additionalImages: formData.additionalImages,
        specifications: formData.specifications,
        applicationEndUse: formData.applicationEndUse || null,
        packagingType: formData.packagingType || null,
        tdsDocument: formData.tdsDocument || null,
        uom: formData.uom
      },
      opportunity: {
        status: formData.opportunityStatus,
        enquiryOpeningDate: formData.enquiryOpeningDate || null,
        enquiryClosingDate: formData.enquiryClosingDate,
        minEnquiryQuantity: formData.minEnquiryQuantity ? parseFloat(formData.minEnquiryQuantity) : 0,
        maxEnquiryQuantity: formData.maxEnquiryQuantity ? parseFloat(formData.maxEnquiryQuantity) : null,
        sourcingOptions: formData.sourcingOptions,
        allowedImportOrigins: formData.allowedImportOrigins,
        defaultDeliveryWindow: formData.defaultDeliveryWindow || null,
        visibility: {
          showOnHomepage: formData.showOnHomepage,
          showEnquiryCountPublicly: formData.showEnquiryCountPublicly,
          showAggregateDemandPublicly: formData.showAggregateDemandPublicly,
          showToSuppliers: formData.showToSuppliers,
          eligibleSuppliers: formData.eligibleSuppliers,
          displayOrder: formData.displayOrder
        },
        commercial: {
          successFeeDomesticPercent: formData.successFeeDomesticPercent || null,
          successFeeImportPercent: formData.successFeeImportPercent || null,
          feeNotes: formData.feeNotes || null,
          internalNotes: formData.internalNotes || null
        },
        seo: {
          title: formData.seoTitle || null,
          description: formData.seoDescription || null
        }
      }
    }),
    [formData]
  );


  // Actions
  const handleSaveDraft = () => {
    setIsSubmitting(true);
    try {
      localStorage.setItem('s5m_product_draft', JSON.stringify(formData));
    } catch (e) {
      console.warn('LocalStorage draft save error:', e);
    }
    setTimeout(() => {
      setIsSubmitting(false);
      setIsDirty(false);
      showToast('Product draft saved to browser storage (localStorage)! You can resume editing anytime.', 'info');
    }, 600);
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);

    if (!isValid) {
      showToast('Please fix all highlighted errors before saving.', 'error');
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    setIsSubmitting(true);
    const isEditing = Boolean(editingProductId);
    const targetId = isEditing ? editingProductId : `PROD-${Date.now()}`;
    const productRecord = {
      id: targetId,
      publishedAt: isEditing
        ? (editingProductSnapshot?.publishedAt || new Date().toISOString())
        : new Date().toISOString(),
      ...formattedPayload
    };

    const endpoint = isEditing
      ? `/api/admin/products/${encodeURIComponent(editingProductId)}`
      : '/api/admin/products';
    const method = isEditing ? 'PUT' : 'POST';

    // Post / Put to backend database
    try {
      const response = await fetch(endpoint, {
        method,
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(productRecord)
      });
      const result = await response.json();
      setIsSubmitting(false);

      if (response.ok && result.success) {
        // Clear drafts and caches
        try {
          localStorage.removeItem('s5m_product_draft');
          localStorage.removeItem('s5m_published_products');
        } catch (err) { }

        showToast(
          result.message || (isEditing ? 'Product updated successfully!' : 'Product published successfully!'),
          'success'
        );
        resetToEmptyForm();
        loadDbProducts();
        setActiveAdminTab('table');
        navigate('/admin/products', { replace: false });
      } else {
        showToast(result.message || 'Failed to save product. Please verify inputs and try again.', 'error');
      }
    } catch (apiErr) {
      console.error('Backend API dispatch error:', apiErr);
      setIsSubmitting(false);
      showToast('Unable to reach the server. Please check your network connection and try again.', 'error');
    }
  };

  const handleCancelClick = () => {
    if (isDirty) {
      setShowCancelModal(true);
    } else if (editingProductId) {
      switchTab('table');
    } else {
      navigate('/admin');
    }
  };

  // Status badge styling helper
  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'Open for Enquiries':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Closing Soon':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'Upcoming':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'Closed':
        return 'bg-slate-100 text-slate-700 border-slate-300';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="b2b-dashboard-page flex flex-col min-h-screen">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-lg shadow-xl border text-sm font-medium transition-all transform animate-bounce-subtle ${toast.type === 'error'
            ? 'bg-rose-50 text-rose-900 border-rose-200'
            : toast.type === 'info'
              ? 'bg-sky-50 text-sky-900 border-sky-200'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
            }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
          ) : toast.type === 'info' ? (
            <HelpCircle className="w-5 h-5 text-sky-600 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          )}
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-slate-400 hover:text-slate-600 focus:outline-none"
            aria-label="Close notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unsaved Changes Confirmation Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 border border-slate-200 animate-scale-up">
            <div className="flex items-center gap-3 text-amber-600 mb-3">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-lg font-bold text-slate-900">Unsaved Changes</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              You have unsaved changes in this product record. If you leave now, your modifications will be discarded.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCancelModal(false);
                  if (editingProductId) {
                    switchTab('table');
                  } else {
                    resetToEmptyForm();
                    navigate('/admin');
                  }
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md shadow-sm transition-colors"
              >
                Discard & Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Layout Wrapper: Sidebar + Main Workspace */}
      <div className="flex flex-1">
        {/* Left Sidebar (Collapsible on Mobile and Desktop) */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 bg-[#0F2A47] text-slate-200 transform transition-all duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-auto flex flex-col ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'
            } ${sidebarCollapsed ? 'w-64 lg:w-[68px]' : 'w-64'}`}
        >
          {/* Sidebar Header */}
          <div className={`h-16 flex items-center border-b border-slate-700/60 bg-[#0A1E33] transition-all duration-300 ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}>
            {!sidebarCollapsed ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#0E7C86] flex items-center justify-center text-white font-bold text-sm shadow-sm flex-shrink-0">
                  A
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-sm tracking-tight text-white block truncate">Synergy5M</span>
                  <span className="text-[10px] text-teal-300 tracking-wider uppercase font-semibold block truncate">
                    Collective Buy
                  </span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="w-9 h-9 rounded-lg bg-[#0E7C86] hover:bg-[#0A626A] flex items-center justify-center text-white font-bold text-sm shadow-sm transition-colors group relative"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                A
                {/* Floating Tooltip when collapsed */}
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Expand Sidebar
                  </div>
                </div>
              </button>
            )}

            {/* Desktop collapse toggle button */}
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="hidden lg:flex text-slate-400 hover:text-white hover:bg-slate-800/80 p-1.5 rounded-md transition-colors"
                title="Minimize sidebar (show icons only)"
                aria-label="Minimize sidebar"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}

            {/* Mobile close button */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white p-1 rounded"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 py-4 px-2 space-y-1.5 overflow-y-auto b2b-custom-scrollbar text-sm font-medium">

            {/* 1. Dashboard */}
            <div className="relative group">
              <a
                href="/admin/dashboard"
                onClick={(e) => {
                  e.preventDefault();
                  switchTab('dashboard');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  } ${activeAdminTab === 'dashboard'
                    ? 'bg-[#0E7C86] text-white shadow-sm font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                title="Dashboard"
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <LayoutDashboard className="w-4 h-4 text-teal-100 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Dashboard</span>}
                </div>
              </a>

              {/* Tooltip on hover when sidebar is minimized */}
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Dashboard
                  </div>
                </div>
              )}
            </div>

            {/* 2. Add Product */}
            <div className="relative group">
              <a
                href="/admin/products/add"
                onClick={(e) => {
                  e.preventDefault();
                  switchTab('form');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  } ${activeAdminTab === 'form'
                    ? 'bg-[#0E7C86] text-white shadow-sm font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                title="Add Product"
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <Warehouse className="w-4 h-4 text-teal-100 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Add Product</span>}
                </div>
              </a>

              {/* Tooltip on hover when sidebar is minimized */}
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Add Product
                  </div>
                </div>
              )}
            </div>

            {/* 2. View Products */}
            <div className="relative group">
              <a
                href="/admin/products/add?tab=table"
                onClick={(e) => {
                  e.preventDefault();
                  switchTab('table');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  } ${activeAdminTab === 'table'
                    ? 'bg-[#0E7C86] text-white shadow-sm font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                title={`View Products (${dbProducts.length})`}
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <Database className="w-4 h-4 text-teal-100 flex-shrink-0" />
                  {!sidebarCollapsed && <span>View Products</span>}
                </div>
                {!sidebarCollapsed && (
                  <span className={`text-[11px] px-2 py-0.5 rounded ${activeAdminTab === 'table' ? 'bg-teal-900/50 text-teal-200' : 'bg-slate-700/80 text-slate-300'
                    }`}>
                    {dbProducts.length}
                  </span>
                )}
              </a>

              {/* Tooltip on hover when sidebar is minimized */}
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap flex items-center gap-2">
                    <span>View Products</span>
                    <span className="bg-[#0E7C86] text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      {dbProducts.length}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Aggregate Enquiries */}
            <div className="relative group">
              <a
                href="/admin/collective-enquiries"
                onClick={(e) => {
                  e.preventDefault();
                  switchTab('enquiries');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  } ${activeAdminTab === 'enquiries'
                    ? 'bg-[#0E7C86] text-white shadow-sm font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                title={`Aggregate Enquiries (${enquiries.length})`}
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <Inbox className="w-4 h-4 text-teal-300 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Aggregate Enquiries</span>}
                </div>
                {!sidebarCollapsed && (
                  <span className={`text-[11px] px-2 py-0.5 rounded font-bold ${activeAdminTab === 'enquiries' ? 'bg-teal-900/60 text-teal-100' : 'bg-slate-700/80 text-slate-300'
                    }`}>
                    {enquiries.length}
                  </span>
                )}
              </a>

              {/* Tooltip on hover when sidebar is minimized */}
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap flex items-center gap-2">
                    <span>Aggregate Enquiries</span>
                    <span className="bg-[#0E7C86] text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      {enquiries.length}
                    </span>
                  </div>
                </div>
              )}
            </div>


            {/* 5. Opportunity View */}
            <div className="relative group">
              <a
                href="/admin/opportunity-view"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/admin/opportunity-view');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  }`}
                title="Opportunity View "
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <FileCheck className="w-4 h-4 text-teal-300 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Opportunity View</span>}
                </div>

              </a>

              {/* Tooltip on hover when sidebar is minimized */}
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap flex items-center gap-2">
                    <span>Opportunity View</span>
                    <span className="bg-emerald-500/20 text-emerald-300 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      Live Pool
                    </span>
                  </div>
                </div>
              )}
            </div>


            {/* 6. Sent offers */}
            <div className="relative group">
              <a
                href="/supply-offers"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/supply-offers');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  }`}
                title="Sent offers"
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <Send className="w-4 h-4 text-orange-400 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Sent offers</span>}
                </div>
                {!sidebarCollapsed && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 font-bold uppercase tracking-wider">
                    Sent
                  </span>
                )}
              </a>
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Sent offers
                  </div>
                </div>
              )}
            </div>

            {/* 7. Admin Panel */}


            {/* 8. Submitted Offer */}
            <div className="relative group">
              <a
                href="/submittedoffer"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/submittedoffer');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  }`}
                title="Submitted Offer"
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <FileText className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Submitted Offer</span>}
                </div>

              </a>
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Submitted Offer
                  </div>
                </div>
              )}
            </div>

            {/* 9. Commercial Evaluation (Step 5) */}
            <div className="relative group">
              <a
                href="/commercial-evaluation"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/commercial-evaluation');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  }`}
                title="Commercial Evaluation & Comparison "
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <Award className="w-4 h-4 text-amber-400 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Commercial Evaluation</span>}
                </div>

              </a>
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Commercial Evaluation
                  </div>
                </div>
              )}
            </div>




            <div className="relative group">
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/admin');
                  setSidebarOpen(false);
                }}
                className={`flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all ${sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'
                  }`}
                title="Admin Panel"
              >
                <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
                  <ShieldCheck className="w-4 h-4 text-orange-400 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Admin Panel</span>}
                </div>
                {!sidebarCollapsed && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 font-bold uppercase tracking-wider">
                    Admin
                  </span>
                )}
              </a>
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Admin Panel
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Pinned Sidebar Logout Footer */}
          <div className="p-2 border-t border-slate-700/60 bg-[#0A1E33]">
            <div className="relative group">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  clearAdminSession(navigate);
                }}
                className={`w-full flex items-center rounded-md text-red-300 hover:bg-red-500/20 hover:text-white transition-all text-sm font-medium ${sidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'}`}
                title="Log out"
                aria-label="Log out"
              >
                <LogOut className="w-4 h-4 flex-shrink-0" />
                {!sidebarCollapsed && <span>Log out</span>}
              </button>
              {sidebarCollapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                    Log out
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Backdrop for mobile sidebar */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          ></div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar Header */}
          <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Mobile menu trigger */}
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md focus:outline-none"
                aria-label="Open sidebar"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Desktop sidebar toggle button */}
              <button
                type="button"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="hidden lg:flex items-center justify-center p-2 text-slate-600 hover:text-[#0E7C86] hover:bg-slate-100 rounded-md transition-colors"
                title={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
              >
                {sidebarCollapsed ? (
                  <ChevronRight className="w-5 h-5" />
                ) : (
                  <ChevronLeft className="w-5 h-5" />
                )}
              </button>

              {/* Breadcrumb Navigation */}
              {/* <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm">
                <span className="text-slate-500">
                  {activeAdminTab === 'enquiries' ? 'Procurement Core' : 'Master Data'}
                </span>
                <span className="text-slate-400">/</span>
                <span className="text-slate-500 font-medium">Collective Buy</span>
                <span className="text-slate-400">/</span>
                <span className="text-[#0F2A47] font-semibold">
                  {activeAdminTab === 'form' ? 'Add Product Form' : activeAdminTab === 'table' ? 'Products Table' : 'Collective Enquiries'}
                </span>
              </nav> */}
            </div>

            {/* View Switcher: Dashboard vs Add Form vs Database Products Table vs Collective Enquiries */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => switchTab('dashboard')}
                className={`db-tab-btn ${activeAdminTab === 'dashboard' ? 'active' : ''}`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
                <span className="sm:hidden">Dash</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('form')}
                className={`db-tab-btn ${activeAdminTab === 'form' ? 'active' : ''}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add Product Form</span>
                <span className="sm:hidden">Form</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('table')}
                className={`db-tab-btn ${activeAdminTab === 'table' ? 'active' : ''}`}
              >
                <Database className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">View Products</span>
                <span className="sm:hidden">Products</span>
                <span className="ml-1 px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded-full font-bold">
                  {dbProducts.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('enquiries')}
                className={`db-tab-btn ${activeAdminTab === 'enquiries' ? 'active' : ''}`}
              >
                <Inbox className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Collective Enquiries</span>
                <span className="sm:hidden">Enquiries</span>
                <span className="ml-1 px-1.5 py-0.5 text-[10px] bg-emerald-200 text-emerald-800 rounded-full font-bold">
                  {enquiries.length}
                </span>
              </button>
            </div>

            {/* Quick Actions in Header */}
            <div className="flex items-center gap-2 sm:gap-3">
              {activeAdminTab === 'form' ? (
                <>
                  <button
                    type="button"
                    onClick={handleCancelClick}
                    className="b2b-btn-secondary text-xs sm:text-sm !min-h-[38px] !py-1.5 !px-3"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={handlePublish}
                    disabled={isSubmitting}
                    className="b2b-btn-primary text-xs sm:text-sm !min-h-[38px] !py-1.5 !px-4"
                    title={editingProductId ? 'Save product changes' : 'Publish product'}
                  >
                    {isSubmitting ? (
                      <span className="inline-block animate-spin mr-1">⌛</span>
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>{editingProductId ? 'Save Changes' : 'Publish Product'}</span>
                  </button>
                </>
              ) : null}
            </div>
          </header>

          {/* Mobile View Tab Switcher (Visible on mobile/tablet) */}
          <div className="lg:hidden flex border-b border-slate-200 bg-white px-4 pt-2">
            <button
              type="button"
              onClick={() => setMobileTab('form')}
              className={`flex-1 py-2.5 text-sm font-semibold text-center border-b-2 transition-colors ${mobileTab === 'form'
                ? 'border-[#0E7C86] text-[#0E7C86]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
            >
              {editingProductId ? 'Edit Product Form' : 'Add Product Form'} ({completionPercentage}%)
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('preview')}
              className={`flex-1 py-2.5 text-sm font-semibold text-center border-b-2 transition-colors flex items-center justify-center gap-1.5 ${mobileTab === 'preview'
                ? 'border-[#0E7C86] text-[#0E7C86]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
            >
              <Eye className="w-4 h-4" />
              <span>Public Card Preview</span>
            </button>
          </div>

          {/* Main Body Layout */}
          <main className="flex-1 p-4 sm:p-6  max-w-7xl mx-auto w-full">
            {/* Top Page Title & Subtitle */}
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                {/* <h1 className="text-2xl font-bold text-[#0F2A47] tracking-tight">
                  {activeAdminTab === 'dashboard'
                    ? 'Procurement Dashboard'
                    : activeAdminTab === 'form'
                      ? 'Add New Product'
                      : activeAdminTab === 'table'
                        ? 'Products'
                        : 'Collective Enquiries'}
                </h1> */}
                <p className="text-xl ">
                  {activeAdminTab === 'dashboard'
                    ? 'Overview of collective buying catalogue, pooling rounds, and buyer demands.'
                    : activeAdminTab === 'form'
                      ? (editingProductId
                        ? `Editing collective buy product: ${formData.productName || editingProductId}`
                        : 'Create a product listing and set requirements for collective buying.')
                      : activeAdminTab === 'table'
                        ? 'View and manage all active collective buy products.'
                        : 'Review and manage incoming buyer requirements and volume requests.'}
                </p>
              </div>

              {/* Duplicate Catalog Warning if triggered */}
              {activeAdminTab === 'form' && duplicateWarning && (
                <div className="max-w-md bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-3 text-xs flex items-start gap-2 shadow-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p>{duplicateWarning}</p>
                </div>
              )}
            </div>

            {/* Error summary banner on failed submit */}
            {activeAdminTab === 'form' && hasAttemptedSubmit && !isValid && (
              <div
                role="alert"
                className="mb-6 bg-rose-50 border-l-4 border-rose-500 p-4 rounded-r-lg shadow-xs"
              >
                <div className="flex items-center gap-2 text-rose-800 font-semibold text-sm mb-1">
                  <AlertCircle className="w-4 h-4 text-rose-600" />
                  <span>Please review and complete the following required fields:</span>
                </div>
                <ul className="list-disc list-inside text-xs text-rose-700 space-y-0.5 ml-1">
                  {Object.values(validationErrors).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {activeAdminTab === 'dashboard' ? (
              /* Dedicated Procurement & Collective Buy Dashboard */
              <div className="space-y-6">
                {/* 1. Metric Summary Cards - Dashboard of Numbers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Total Products */}
                  <div className="b2b-card p-5 flex items-center gap-4 bg-gradient-to-br from-white to-slate-50/70 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
                    <div className="w-12 h-12 rounded-xl bg-teal-50 text-[#0E7C86] flex items-center justify-center flex-shrink-0 border border-teal-100">
                      <Package className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Products</p>
                      <h4 className="text-2xl font-bold text-[#0F2A47] mt-0.5">{dbProducts.length}</h4>
                      <p className="text-xs text-teal-700 font-medium mt-0.5">Active Catalogue</p>
                    </div>
                  </div>

                  {/* Open Rounds */}
                  <div className="b2b-card p-5 flex items-center gap-4 bg-gradient-to-br from-white to-slate-50/70 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0 border border-emerald-100">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Open Rounds</p>
                      <h4 className="text-2xl font-bold text-[#0F2A47] mt-0.5">
                        {dbProducts.filter(p => (p.opportunity?.status || p.opportunityStatus || p.status || 'Open for Enquiries') === 'Open for Enquiries').length}
                      </h4>
                      <p className="text-xs text-emerald-700 font-medium mt-0.5">Accepting Demands</p>
                    </div>
                  </div>

                  {/* Categories */}
                  <div className="b2b-card p-5 flex items-center gap-4 bg-gradient-to-br from-white to-slate-50/70 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#0F2A47] flex items-center justify-center flex-shrink-0 border border-blue-100">
                      <Layers className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Categories</p>
                      <h4 className="text-2xl font-bold text-[#0F2A47] mt-0.5">{availableCategories.length}</h4>
                      <p className="text-xs text-blue-700 font-medium mt-0.5">Chemical & Polymer</p>
                    </div>
                  </div>

                  {/* Buyer Enquiries */}
                  <div className="b2b-card p-5 flex items-center gap-4 bg-gradient-to-br from-white to-slate-50/70 border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
                    <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 border border-amber-100">
                      <Inbox className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Buyer Enquiries</p>
                      <h4 className="text-2xl font-bold text-[#0F2A47] mt-0.5">{enquiries.length}</h4>
                      <p className="text-xs text-amber-700 font-medium mt-0.5">Aggregated Leads</p>
                    </div>
                  </div>
                </div>

                {/* 2. Interactive Collective Procurement & RFQ Lifecycle Metric Block */}
                <div className="bg-gradient-to-r from-[#0F2A47] via-[#133357] to-[#0A1E33] p-5 sm:p-6 rounded-2xl border border-slate-700/60 shadow-lg text-white">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-white/10">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-teal-400 animate-pulse"></span>
                        <h3 className="text-sm font-bold uppercase tracking-wider text-teal-300">
                          RFQ Dispatches & Supplier Quotes Pipeline
                        </h3>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Interactive metrics linked directly to your collective procurement & supplier response records.
                      </p>
                    </div>
                    <span className="text-[11px] text-teal-200 font-medium self-start sm:self-auto bg-teal-500/10 px-3 py-1 rounded-full border border-teal-500/30">
                      Click any card to open specific data view
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Card 1: Dispatched RFQ Emails -> /supply-offers */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate('/supply-offers')}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate('/supply-offers'); }}
                      className="group cursor-pointer bg-white/5 hover:bg-white/10 border border-white/10 hover:border-teal-400/60 rounded-xl p-4 transition-all duration-200 transform hover:-translate-y-0.5 hover:shadow-lg relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-teal-400"
                      title="Click to view all Dispatched RFQ Emails"
                    >
                      <div className="flex items-start justify-between">
                        <div className="w-10 h-10 rounded-lg bg-teal-500/20 text-teal-300 flex items-center justify-center border border-teal-500/30 group-hover:scale-105 transition-transform">
                          <Send className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-teal-300 opacity-80 group-hover:opacity-100 transition-opacity">
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5 transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </div>
                      </div>
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                          Dispatched RFQ Emails
                        </p>
                        <h4 className="text-3xl font-extrabold text-white mt-1 group-hover:text-teal-300 transition-colors">
                          {supplyMetrics.totalSent}
                        </h4>
                        <p className="text-xs text-teal-200/90 font-medium mt-1">
                          Vendor procurement invites sent
                        </p>
                      </div>
                    </div>

                    {/* Card 2: Active Aggregated Products -> /admin/opportunity-view */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate('/admin/opportunity-view')}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate('/admin/opportunity-view'); }}
                      className="group cursor-pointer bg-white/5 hover:bg-white/10 border border-white/10 hover:border-amber-400/60 rounded-xl p-4 transition-all duration-200 transform hover:-translate-y-0.5 hover:shadow-lg relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-amber-400"
                      title="Click to view Active Aggregated Products and live pooling"
                    >
                      <div className="flex items-start justify-between">
                        <div className="w-10 h-10 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center border border-amber-500/30 group-hover:scale-105 transition-transform">
                          <Package className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-amber-300 opacity-80 group-hover:opacity-100 transition-opacity">
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5 transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </div>
                      </div>
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                          Active Aggregated Products
                        </p>
                        <h4 className="text-3xl font-extrabold text-white mt-1 group-hover:text-amber-300 transition-colors">
                          {supplyMetrics.distinctProducts}
                        </h4>
                        <p className="text-xs text-amber-200/90 font-medium mt-1">
                          Categories undergoing pooling
                        </p>
                      </div>
                    </div>

                    {/* Card 3: Offers Submitted -> /submittedoffer */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate('/submittedoffer')}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate('/submittedoffer'); }}
                      className="group cursor-pointer bg-white/5 hover:bg-white/10 border border-white/10 hover:border-emerald-400/60 rounded-xl p-4 transition-all duration-200 transform hover:-translate-y-0.5 hover:shadow-lg relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      title="Click to view all Submitted Offers and formal supplier quotations"
                    >
                      <div className="flex items-start justify-between">
                        <div className="w-10 h-10 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center border border-emerald-500/30 group-hover:scale-105 transition-transform">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-emerald-300 opacity-80 group-hover:opacity-100 transition-opacity">
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5 transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </div>
                      </div>
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                          Offers Submitted
                        </p>
                        <h4 className="text-3xl font-extrabold text-white mt-1 group-hover:text-emerald-300 transition-colors">
                          {supplyMetrics.totalSubmitted}
                        </h4>
                        <p className="text-xs text-emerald-200/90 font-medium mt-1">
                          Formal supplier quotations
                        </p>
                      </div>
                    </div>

                    {/* Card 4: Supplier Response Rate -> /submittedoffer */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate('/submittedoffer')}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate('/submittedoffer'); }}
                      className="group cursor-pointer bg-white/5 hover:bg-white/10 border border-white/10 hover:border-blue-400/60 rounded-xl p-4 transition-all duration-200 transform hover:-translate-y-0.5 hover:shadow-lg relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-blue-400"
                      title="Click to view supplier response quotations and rate breakdown"
                    >
                      <div className="flex items-start justify-between">
                        <div className="w-10 h-10 rounded-lg bg-blue-500/20 text-blue-300 flex items-center justify-center border border-blue-500/30 group-hover:scale-105 transition-transform">
                          <TrendingUp className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-blue-300 opacity-80 group-hover:opacity-100 transition-opacity">
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5 transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </div>
                      </div>
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                          Supplier Response Rate
                        </p>
                        <h4 className="text-3xl font-extrabold text-white mt-1 group-hover:text-blue-300 transition-colors">
                          {supplyMetrics.responseRate}%
                        </h4>
                        <p className="text-xs text-blue-200/90 font-medium mt-1">
                          RFQs with active quotations
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Quick Actions Bar */}
                {/* <div className="b2b-card p-4 sm:p-5 bg-gradient-to-r from-[#0F2A47] to-[#163a61] text-white">
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Warehouse className="w-5 h-5 text-teal-300" />
                        <span>Procurement & Demand Management Hub</span>
                      </h3>
                      <p className="text-xs text-slate-300 mt-1 max-w-xl">
                        Add raw materials, aggregate collective volume demands across MSME buyers, or review inbound procurement leads.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => switchTab('form')}
                        className="px-3.5 py-2 bg-[#0E7C86] hover:bg-[#0a626a] text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add New Product</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchTab('table')}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 border border-white/20"
                      >
                        <Database className="w-4 h-4" />
                        <span>View All Products ({dbProducts.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchTab('enquiries')}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 border border-white/20"
                      >
                        <Inbox className="w-4 h-4" />
                        <span>View Enquiries ({enquiries.length})</span>
                      </button>
                    </div>
                  </div>
                </div> */}

                {/* 3. Two-Column Dashboard Content Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left Column: Recent Products (~60%) */}
                  <div className="lg:col-span-7 space-y-6">
                    <div className="b2b-card overflow-hidden">
                      <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Database className="w-4 h-4 text-[#0E7C86]" />
                          <h3 className="text-sm font-bold text-[#0F2A47]">Recent Published Products</h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 font-semibold border border-teal-100">
                            {dbProducts.length} Total
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => switchTab('table')}
                          className="text-xs text-[#0E7C86] hover:text-[#0a5c63] font-bold flex items-center gap-1"
                        >
                          <span>Explore All</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {dbProducts.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                          <Package className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                          <p className="text-xs font-semibold text-slate-600">No products published yet</p>
                          <button
                            type="button"
                            onClick={() => switchTab('form')}
                            className="b2b-btn-primary text-xs !py-1.5 !px-3 mt-3 mx-auto"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add First Product</span>
                          </button>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {dbProducts.slice(0, 4).map((p) => {
                            const name = p.productMaster?.productName || p.productName || 'Raw Material';
                            const cat = p.productMaster?.category || p.category || 'Chemicals';
                            const grade = p.productMaster?.gradeVariant || p.gradeVariant || '-';
                            const minQty = p.opportunity?.minEnquiryQuantity || p.minEnquiryQuantity || '1';
                            const uom = p.productMaster?.uom || p.uom || 'MT';
                            const status = p.opportunity?.status || p.opportunityStatus || p.status || 'Open for Enquiries';
                            const imgUrl = p.productMaster?.primaryImage?.url || p.primaryImage?.url || p.image;

                            return (
                              <div key={p.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                                <div className="flex items-center gap-3 min-w-0">
                                  {imgUrl ? (
                                    <img
                                      src={imgUrl}
                                      alt={name}
                                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 flex-shrink-0"
                                    />
                                  ) : (
                                    <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0">
                                      <Package className="w-5 h-5" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="font-bold text-xs text-[#0F2A47] truncate">{name}</p>
                                    <p className="text-[11px] text-slate-400 mt-0.5">
                                      {cat} • <span className="text-slate-600 font-medium">Grade: {grade}</span>
                                    </p>
                                    <span className="text-[10px] text-teal-700 font-bold mt-0.5 block">
                                      Min: {minQty} {uom}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${status === 'Open for Enquiries'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600'
                                    }`}>
                                    {status}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedProductForDetail(p)}
                                    className="px-2.5 py-1 text-xs font-semibold text-[#0E7C86] bg-teal-50 hover:bg-teal-100 rounded border border-teal-200 transition-colors flex items-center gap-1"
                                    title="View Product Details"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Recent Inbound Enquiries & Platform Guide (~40%) */}
                  <div className="lg:col-span-5 space-y-6">
                    <div className="b2b-card overflow-hidden">
                      <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Inbox className="w-4 h-4 text-amber-600" />
                          <h3 className="text-sm font-bold text-[#0F2A47]">Recent Inbound Enquiries</h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold border border-amber-100">
                            {enquiries.length} Total
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => switchTab('enquiries')}
                          className="text-xs text-[#0E7C86] hover:text-[#0a5c63] font-bold flex items-center gap-1"
                        >
                          <span>Manage</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {enquiries.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                          <Inbox className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                          <p className="text-xs font-semibold text-slate-600">No buyer enquiries yet</p>
                          <p className="text-[11px] text-slate-400 mt-1">Enquiries submitted by buyers in public portal will appear here.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {enquiries.slice(0, 4).map((enq) => {
                            const company = enq.CompanyName || enq.companyName || 'MSME Buyer';
                            const contact = enq.ContactPerson || enq.contactPerson || '-';
                            const prod = enq.ProductName || enq.productName || 'Material';
                            const qty = enq.Quantity || enq.quantity || '-';
                            const uom = enq.UOM || enq.uom || 'MT';
                            const status = enq.Status || enq.status || 'Submitted';

                            return (
                              <div key={enq.Id || enq.id} className="p-3.5 hover:bg-slate-50/70 transition-colors">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-bold text-xs text-[#0F2A47] truncate">{company}</p>
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                    {status}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                                  <span>{prod}</span>
                                  <span className="font-bold text-slate-700">{qty} {uom}</span>
                                </div>
                                <p className="text-[10px] text-slate-400 mt-0.5">Contact: {contact}</p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* How Collective Buy Works Guide Card */}

                  </div>
                </div>
              </div>
            ) : activeAdminTab === 'form' ? (
              /* Two Column Layout Grid */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column: Single Compact Product Form Block (~70%) */}
                <div className={`lg:col-span-8 ${mobileTab === 'preview' ? 'hidden lg:block' : 'block'}`}>
                  <form onSubmit={handlePublish} noValidate className="b2b-card p-5 space-y-4">
                    {/* Single Form Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 id="section-basic-details" className="text-base font-bold text-[#0F2A47]">
                            {editingProductId ? 'Edit Collective Buy Product' : 'Add Collective Buy Product'}
                          </h2>
                          {editingProductId && (
                            <span className="text-[11px] font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded">
                              ID: {editingProductId}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Catalogue identity, UOM &amp; quantity limits, sourcing channels, and enquiry window.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {editingProductId && (
                          <button
                            type="button"
                            onClick={handleCancelClick}
                            className="text-xs font-semibold text-[#0E7C86] hover:underline flex items-center gap-1"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back to Products</span>
                          </button>
                        )}
                        <span className="text-[11px] font-medium text-rose-600 whitespace-nowrap">
                          * Required
                        </span>
                      </div>
                    </div>

                    {/* Validation Summary Banner when submitted with missing fields */}
                    {hasAttemptedSubmit && !isValid && (
                      <div className="bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">
                            Please complete {Object.keys(validationErrors).length} highlighted field(s) before publishing.
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Row 1: Product Name, Category, Grade */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label htmlFor="productName" className="block text-xs font-semibold text-slate-700 mb-1">
                          Product Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="productName"
                          type="text"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.productName ? 'has-error' : ''}`}
                          placeholder="e.g. Suspension PVC Resin"
                          value={formData.productName}
                          onChange={(e) => updateField('productName', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.productName)}
                        />
                        {hasAttemptedSubmit && validationErrors.productName && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.productName}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="category" className="block text-xs font-semibold text-slate-700 mb-1">
                          Category <span className="text-rose-500">*</span>
                        </label>
                        <select
                          id="category"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.category ? 'has-error' : ''}`}
                          value={formData.category}
                          onChange={(e) => updateField('category', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.category)}
                        >
                          <option value="">
                            {loadingCategories ? '-- Loading Categories... --' : '-- Select Category --'}
                          </option>
                          {formData.category && !categories.includes(formData.category) && (
                            <option value={formData.category}>{formData.category}</option>
                          )}
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {hasAttemptedSubmit && validationErrors.category && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.category}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="gradeVariant" className="block text-xs font-semibold text-slate-700 mb-1">
                          Grade / Variant <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="gradeVariant"
                          type="text"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.gradeVariant ? 'has-error' : ''}`}
                          placeholder="e.g. K-67 / Injection Grade"
                          value={formData.gradeVariant}
                          onChange={(e) => updateField('gradeVariant', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.gradeVariant)}
                        />
                        {hasAttemptedSubmit && validationErrors.gradeVariant && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.gradeVariant}</p>
                        )}
                      </div>
                    </div>

                    {/* Row 2: SKU, HSN Code, Delivery Window */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label htmlFor="sku" className="block text-xs font-semibold text-slate-700 mb-1">
                          SKU <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          id="sku"
                          type="text"
                          className="b2b-input"
                          placeholder="e.g. SYN-PVC-K67"
                          value={formData.sku}
                          onChange={(e) => updateField('sku', e.target.value)}
                        />
                      </div>

                      <div>
                        <label htmlFor="hsnCode" className="block text-xs font-semibold text-slate-700 mb-1">
                          HSN Code <span className="text-slate-400 font-normal">(GST)</span>
                        </label>
                        <input
                          id="hsnCode"
                          type="text"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.hsnCode ? 'has-error' : ''}`}
                          placeholder="e.g. 39041000"
                          value={formData.hsnCode}
                          onChange={(e) => updateField('hsnCode', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.hsnCode)}
                        />
                        {hasAttemptedSubmit && validationErrors.hsnCode && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.hsnCode}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="defaultDeliveryWindow" className="block text-xs font-semibold text-slate-700 mb-1">
                          Delivery Window <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          id="defaultDeliveryWindow"
                          type="text"
                          className="b2b-input"
                          placeholder="e.g. 7 - 10 working days"
                          value={formData.defaultDeliveryWindow}
                          onChange={(e) => updateField('defaultDeliveryWindow', e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Row 3: UOM Dropdown (from UOMTbl), Min Qty, Max Qty */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label htmlFor="uom" className="block text-xs font-semibold text-slate-700 mb-1">
                          Unit of Measure (UOM) <span className="text-rose-500">*</span>
                        </label>
                        <select
                          id="uom"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.uom ? 'has-error' : ''}`}
                          value={formData.uom}
                          onChange={(e) => updateField('uom', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.uom)}
                        >
                          <option value="">
                            {loadingUoms ? '-- Loading UOMs... --' : '-- Select Unit (UOM) --'}
                          </option>
                          {formData.uom && !uomOptions.includes(formData.uom) && (
                            <option value={formData.uom}>{formData.uom}</option>
                          )}
                          {uomOptions.map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                        {hasAttemptedSubmit && validationErrors.uom && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.uom}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="minEnquiryQuantity" className="block text-xs font-semibold text-slate-700 mb-1">
                          Min. Enquiry Qty ({formData.uom || 'Unit'}) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="minEnquiryQuantity"
                          type="number"
                          min="1"
                          step="any"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.minEnquiryQuantity ? 'has-error' : ''}`}
                          placeholder="e.g. 5"
                          value={formData.minEnquiryQuantity}
                          onChange={(e) => updateField('minEnquiryQuantity', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.minEnquiryQuantity)}
                        />
                        {hasAttemptedSubmit && validationErrors.minEnquiryQuantity && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.minEnquiryQuantity}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="maxEnquiryQuantity" className="block text-xs font-semibold text-slate-700 mb-1">
                          Max. Enquiry Qty ({formData.uom || 'Unit'}) <span className="text-slate-400 font-normal">(Cap)</span>
                        </label>
                        <input
                          id="maxEnquiryQuantity"
                          type="number"
                          min="1"
                          step="any"
                          className={`b2b-input ${hasAttemptedSubmit && validationErrors.maxEnquiryQuantity ? 'has-error' : ''}`}
                          placeholder="e.g. 100"
                          value={formData.maxEnquiryQuantity}
                          onChange={(e) => updateField('maxEnquiryQuantity', e.target.value)}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.maxEnquiryQuantity)}
                        />
                        {hasAttemptedSubmit && validationErrors.maxEnquiryQuantity && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.maxEnquiryQuantity}</p>
                        )}
                      </div>
                    </div>

                    {/* Row 4: Short Description & Compact Primary + Gallery Image Upload */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                      <div className="md:col-span-7">
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="shortDescription" className="text-xs font-semibold text-slate-700">
                            Short Description <span className="text-rose-500">*</span>
                          </label>
                          <span
                            className={`text-[11px] font-mono ${formData.shortDescription.length > 150 ? 'text-rose-600 font-bold' : 'text-slate-400'}`}
                          >
                            {formData.shortDescription.length} / 150
                          </span>
                        </div>
                        <textarea
                          id="shortDescription"
                          rows={4}
                          className={`b2b-input resize-none ${hasAttemptedSubmit && validationErrors.shortDescription ? 'has-error' : ''}`}
                          placeholder="Concise summary highlighting purity, specs, or industrial end uses..."
                          value={formData.shortDescription}
                          onChange={(e) => updateField('shortDescription', e.target.value)}
                          maxLength={160}
                          aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.shortDescription)}
                        />
                        {hasAttemptedSubmit && validationErrors.shortDescription && (
                          <p className="text-[11px] text-rose-600 mt-1">{validationErrors.shortDescription}</p>
                        )}
                      </div>

                      <div className="md:col-span-5 space-y-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Product Image <span className="text-rose-500">*</span>
                        </label>

                        {!formData.primaryImage ? (
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDraggingImage(true);
                            }}
                            onDragLeave={() => setIsDraggingImage(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setIsDraggingImage(false);
                              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                                handleImageFileSelect(e.dataTransfer.files[0]);
                              }
                            }}
                            className={`border border-dashed rounded-lg p-3 text-center transition-colors ${isDraggingImage ? 'border-[#0E7C86] bg-teal-50/50' : 'border-slate-300 bg-slate-50/60'} ${hasAttemptedSubmit && validationErrors.primaryImage ? 'border-rose-400 bg-rose-50/50' : ''}`}
                          >
                            <UploadCloud className="w-5 h-5 text-[#0E7C86] mx-auto mb-1" />
                            <p className="text-xs font-medium text-slate-700">
                              Drop photo or{' '}
                              <label className="text-[#0E7C86] underline cursor-pointer hover:text-teal-700 font-semibold">
                                browse
                                <input
                                  type="file"
                                  accept="image/png, image/jpeg, image/webp"
                                  className="hidden"
                                  onChange={(e) => handleImageFileSelect(e.target.files[0])}
                                />
                              </label>
                            </p>
                            <p className="text-[10.5px] text-slate-400 mt-0.5">JPG, PNG, WebP (Max 5MB)</p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                            <img
                              src={formData.primaryImage.url}
                              alt="Product preview"
                              className="w-12 h-12 object-cover rounded border border-slate-200 flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">{formData.primaryImage.name}</p>
                              <p className="text-[10.5px] text-slate-400">{formData.primaryImage.size}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => updateField('primaryImage', null)}
                              className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                              aria-label="Remove image"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {hasAttemptedSubmit && validationErrors.primaryImage && (
                          <p className="text-[11px] text-rose-600">{validationErrors.primaryImage}</p>
                        )}

                        {/* Compact Additional Gallery Strip */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[11px] text-slate-500 mr-1">Gallery:</span>
                          {formData.additionalImages.map((img, idx) => (
                            <div
                              key={idx}
                              className="relative group w-8 h-8 rounded border border-slate-200 overflow-hidden"
                            >
                              <img src={img.url} alt={img.name} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((prev) => ({
                                    ...prev,
                                    additionalImages: prev.additionalImages.filter((_, i) => i !== idx)
                                  }))
                                }
                                className="absolute inset-0 bg-slate-900/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                aria-label="Remove gallery image"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                          <label className="w-8 h-8 border border-dashed border-slate-300 rounded flex items-center justify-center text-slate-400 hover:text-[#0E7C86] hover:border-[#0E7C86] cursor-pointer transition-colors" title="Add gallery photo">
                            <Plus className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/png, image/jpeg, image/webp"
                              className="hidden"
                              onChange={(e) => handleAdditionalImageSelect(e.target.files[0])}
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Row 5: Sourcing Channels & Enquiry Window (Inline Divider inside Same Block) */}
                    <div className="pt-3 border-t border-slate-100 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold text-slate-700 mr-3">
                            Sourcing Channels <span className="text-rose-500">*</span>
                          </span>
                          <div className="inline-flex flex-wrap items-center gap-4 mt-1 sm:mt-0">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-800">
                              <input
                                type="checkbox"
                                checked={formData.sourcingOptions.includes('Domestic')}
                                onChange={() => toggleSourcingOption('Domestic')}
                                className="w-3.5 h-3.5 text-[#0E7C86] rounded border-slate-300 focus:ring-[#0E7C86]"
                              />
                              <span>Domestic (India)</span>
                            </label>

                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-800">
                              <input
                                type="checkbox"
                                checked={formData.sourcingOptions.includes('Import')}
                                onChange={() => toggleSourcingOption('Import')}
                                className="w-3.5 h-3.5 text-[#0E7C86] rounded border-slate-300 focus:ring-[#0E7C86]"
                              />
                              <span>Import (International)</span>
                            </label>
                          </div>
                          {hasAttemptedSubmit && validationErrors.sourcingOptions && (
                            <p className="text-[11px] text-rose-600 mt-1">{validationErrors.sourcingOptions}</p>
                          )}
                        </div>
                      </div>

                      {/* Conditional Allowed Import Origins */}
                      {formData.sourcingOptions.includes('Import') && (
                        <div className="p-2.5 bg-teal-50/40 rounded-md border border-teal-200">
                          <label className="block text-[11px] font-semibold text-[#0F2A47] mb-1.5">
                            Allowed Import Origins <span className="text-slate-400 font-normal">(Optional)</span>
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {IMPORT_COUNTRIES.map((country) => {
                              const isSelected = formData.allowedImportOrigins.includes(country);
                              return (
                                <button
                                  key={country}
                                  type="button"
                                  onClick={() => toggleImportOrigin(country)}
                                  className={`px-2 py-0.5 text-[11px] rounded-full border transition-all ${isSelected
                                    ? 'bg-[#0E7C86] text-white border-[#0E7C86]'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                                    }`}
                                >
                                  {isSelected ? '✓ ' : '+ '}
                                  {country}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Status & Enquiry Dates */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div>
                          <label htmlFor="opportunityStatus" className="block text-xs font-semibold text-slate-700 mb-1">
                            Opportunity Status <span className="text-rose-500">*</span>
                          </label>
                          <select
                            id="opportunityStatus"
                            className="b2b-input font-medium"
                            value={formData.opportunityStatus}
                            onChange={(e) => updateField('opportunityStatus', e.target.value)}
                          >
                            <option value="Upcoming">Upcoming</option>
                            <option value="Open for Enquiries">Open for Enquiries</option>
                            <option value="Closing Soon">Closing Soon</option>
                            <option value="Closed">Closed</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="enquiryOpeningDate" className="block text-xs font-semibold text-slate-700 mb-1">
                            Opening Date <span className="text-slate-400 font-normal">(Optional)</span>
                          </label>
                          <input
                            id="enquiryOpeningDate"
                            type="date"
                            className="b2b-input"
                            value={formData.enquiryOpeningDate}
                            onChange={(e) => updateField('enquiryOpeningDate', e.target.value)}
                          />
                        </div>

                        <div>
                          <label htmlFor="enquiryClosingDate" className="block text-xs font-semibold text-slate-700 mb-1">
                            Enquiry Closing Date <span className="text-rose-500">*</span>
                          </label>
                          <input
                            id="enquiryClosingDate"
                            type="date"
                            className={`b2b-input ${hasAttemptedSubmit && validationErrors.enquiryClosingDate ? 'has-error' : ''}`}
                            value={formData.enquiryClosingDate}
                            onChange={(e) => updateField('enquiryClosingDate', e.target.value)}
                            aria-invalid={Boolean(hasAttemptedSubmit && validationErrors.enquiryClosingDate)}
                          />
                          {hasAttemptedSubmit && validationErrors.enquiryClosingDate && (
                            <p className="text-[11px] text-rose-600 mt-1">{validationErrors.enquiryClosingDate}</p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Footer Actions inside Single Block */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleCancelClick}
                        className="b2b-btn-secondary w-full sm:w-auto"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Cancel</span>
                      </button>

                      <div className="flex items-center gap-2.5 w-full sm:w-auto">
                        {!editingProductId && (
                          <button
                            type="button"
                            onClick={handleSaveDraft}
                            disabled={isSubmitting}
                            className="b2b-btn-secondary flex-1 sm:flex-initial"
                          >
                            Save Draft
                          </button>
                        )}

                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="b2b-btn-primary flex-1 sm:flex-initial"
                        >
                          {isSubmitting ? (
                            <span className="inline-block animate-spin mr-1">⌛</span>
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                          <span>{editingProductId ? 'Save Changes' : 'Publish Product'}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </div>

                {/* Right Column: Sticky Live Preview Panel (~30%) */}
                <div
                  className={`lg:col-span-4 lg:b2b-sticky-preview space-y-5 ${mobileTab === 'form' ? 'hidden lg:block' : 'block'
                    }`}
                >
                  {/* Form Progress Card */}
                  <div className="b2b-card p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-[#0F2A47] uppercase tracking-wider">
                        Readiness Indicator
                      </span>
                      <span
                        className={`text-xs font-bold font-mono px-2 py-0.5 rounded ${completionPercentage === 100
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                          }`}
                      >
                        {completionPercentage}% Complete
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden mb-3">
                      <div
                        className={`h-full transition-all duration-300 ${completionPercentage === 100 ? 'bg-[#0E7C86]' : 'bg-amber-500'
                          }`}
                        style={{ width: `${completionPercentage}%` }}
                      ></div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-normal">
                      {completionPercentage === 100
                        ? '✓ All mandatory fields completed. Ready to publish to MSME buyers.'
                        : `${Object.keys(validationErrors).length} required field(s) remaining before publish can be enabled.`}
                    </p>
                  </div>

                  {/* Header label for live preview */}
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                      <Eye className="w-3.5 h-3.5 text-[#0E7C86]" />
                      <span>Public Card Live Preview</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">Updates live</span>
                  </div>

                  {/* THE LIVE PRODUCT CARD (Matching Public "Products Open for Enquiries" specification) */}
                  <div className="public-card-preview">
                    {/* Card Image Banner */}
                    <div className="relative h-44 bg-slate-100 overflow-hidden flex items-center justify-center">
                      {formData.primaryImage?.url ? (
                        <img
                          src={formData.primaryImage.url}
                          alt={formData.productName || 'Product'}
                          className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                        />
                      ) : (
                        <div className="text-center p-6 text-slate-400 flex flex-col items-center">
                          <Package className="w-10 h-10 stroke-1 text-slate-300 mb-2" />
                          <span className="text-xs font-medium">[Product Image Placeholder]</span>
                        </div>
                      )}

                      {/* Sourcing Badges */}
                      <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                        {formData.sourcingOptions.includes('Domestic') && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-white/95 text-slate-800 shadow-xs border border-slate-200">
                            Domestic
                          </span>
                        )}
                        {formData.sourcingOptions.includes('Import') && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-[#0F2A47] text-white shadow-xs">
                            Import
                          </span>
                        )}
                      </div>

                      {/* Opportunity Status Badge */}
                      <div className="absolute top-2.5 right-2.5">
                        <span
                          className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full border shadow-2xs ${getStatusBadgeClass(
                            formData.opportunityStatus
                          )}`}
                        >
                          {formData.opportunityStatus}
                        </span>
                      </div>
                    </div>

                    {/* Card Content Body */}
                    <div className="p-4 sm:p-5">
                      {/* Category Pill */}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#0E7C86] bg-teal-50 px-2 py-0.5 rounded border border-teal-100">
                        {formData.category || 'Category Placeholder'}
                      </span>

                      {/* Product Name */}
                      <h3 className="text-base font-bold text-[#0F2A47] mt-2 line-clamp-1">
                        {formData.productName || 'Product Name Placeholder'}
                      </h3>

                      {/* Grade / Variant */}
                      <p className="text-xs font-semibold text-slate-600 mb-2.5">
                        Grade: <span className="text-[#0E7C86]">{formData.gradeVariant || 'Standard Grade'}</span>
                      </p>

                      {/* Short Description */}
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed mb-4 min-h-[32px]">
                        {formData.shortDescription || 'Short description outlining technical utility and specifications...'}
                      </p>

                      {/* Sourcing Origin detail if import */}
                      {formData.sourcingOptions.includes('Import') && formData.allowedImportOrigins.length > 0 && (
                        <div className="mb-3 text-[11px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-200">
                          <span className="font-semibold text-slate-700">Origins:</span>{' '}
                          {formData.allowedImportOrigins.join(', ')}
                        </div>
                      )}

                      {/* Specification Highlights Grid */}
                      {formData.specifications.filter((s) => s.key && s.value).length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5 py-2.5 my-2 border-y border-slate-100 text-[11px]">
                          {formData.specifications
                            .filter((s) => s.key && s.value)
                            .slice(0, 4)
                            .map((spec, i) => (
                              <div key={i} className="truncate">
                                <span className="text-slate-400">{spec.key}: </span>
                                <span className="font-medium text-slate-700">{spec.value}</span>
                              </div>
                            ))}
                        </div>
                      )}

                      {/* Min Quantity & Window Grid */}
                      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 mb-4 grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[11px] text-slate-400 block font-medium">Min. Order Qty</span>
                          <span className="font-bold text-[#0F2A47] text-sm">
                            {formData.minEnquiryQuantity || '0'} {formData.uom}
                          </span>
                        </div>

                        <div>
                          <span className="text-[11px] text-slate-400 block font-medium">Round Closes</span>
                          <span className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {formData.enquiryClosingDate
                              ? new Date(formData.enquiryClosingDate).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short'
                              })
                              : 'Date TBD'}
                          </span>
                        </div>
                      </div>

                      {/* Mandatory Rule Requirement Notice */}
                      <div className="flex items-center justify-between text-[11px] text-slate-400 italic mb-4">
                        <span>Demand: live system data only</span>
                        <span className="not-italic text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded text-[10px]">
                          Verified S5M
                        </span>
                      </div>

                      {/* Public Action CTA Button Preview */}
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 rounded-lg bg-[#0E7C86] text-white font-bold text-xs uppercase tracking-wider text-center shadow-xs cursor-default flex items-center justify-center gap-1.5 opacity-90"
                      >
                        <span>Submit Enquiry</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Helper Guide Card */}
                  <div className="b2b-card p-4 text-xs text-slate-600 bg-slate-50/70 border-dashed">
                    <div className="flex items-center gap-2 font-bold text-[#0F2A47] mb-1.5">
                      <HelpCircle className="w-4 h-4 text-[#0E7C86]" />
                      <span>How Collective Buy Rounds Work</span>
                    </div>
                    <p className="leading-relaxed text-[11px] text-slate-500">
                      Once published, MSMEs aggregate their volume requirements. Synergy5M then negotiates direct ex-plant or high-seas pricing with primary manufacturers on behalf of the pool.
                    </p>
                  </div>
                </div>
              </div>
            ) : activeAdminTab === 'table' ? (
              /* Database Products Table / Cards Catalogue View */
              <div className="space-y-6">
                {/* Database Table Search & Category Filter + View Switcher Bar */}
                <div className="b2b-card p-4 sm:p-5">
                  <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                    <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={tableSearch}
                          onChange={(e) => setTableSearch(e.target.value)}
                          placeholder="Search published products by name, grade, SKU, category, or ID..."
                          className="b2b-input !pl-9 text-xs"
                        />
                        {tableSearch && (
                          <button
                            type="button"
                            onClick={() => setTableSearch('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="w-full sm:w-56">
                        <select
                          value={tableCategoryFilter}
                          onChange={(e) => setTableCategoryFilter(e.target.value)}
                          className="b2b-input text-xs"
                        >
                          <option value="All">All Categories ({dbProducts.length})</option>
                          {availableCategories.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* View Switcher: Table vs Cards */}
                    <div className="flex items-center gap-2 self-end md:self-auto">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() => setProductViewMode('table')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${productViewMode === 'table'
                            ? 'bg-white text-[#0F2A47] shadow-sm'
                            : 'text-slate-500 hover:text-slate-900'
                            }`}
                          title="Table List View"
                        >
                          <List className="w-3.5 h-3.5" />
                          <span>Table</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setProductViewMode('cards')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${productViewMode === 'cards'
                            ? 'bg-white text-[#0F2A47] shadow-sm'
                            : 'text-slate-500 hover:text-slate-900'
                            }`}
                          title="Card / Cart Grid View"
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                          <span>Cards</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchTab('form')}
                        className="b2b-btn-primary text-xs !py-1.5 !px-3 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Product</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Table Card */}
                <div className="b2b-card overflow-hidden">
                  {loadingDbProducts ? (
                    <div className="p-12 text-center text-slate-500">
                      <div className="inline-block animate-spin text-[#0E7C86] mb-3">
                        <RefreshCw className="w-8 h-8" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">Loading products...</p>
                      <p className="text-xs text-slate-400 mt-1">Please wait while we fetch the latest catalogue.</p>
                    </div>
                  ) : filteredDbProducts.length === 0 ? (
                    <div className="p-12 text-center">
                      <div className="w-14 h-14 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                        <Package className="w-7 h-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-700">No products found</h3>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                        {dbProducts.length === 0
                          ? 'No products have been added yet. Use the Add Product form to publish your first product.'
                          : 'No products match your search or filter criteria. Try clearing your search.'}
                      </p>
                      {dbProducts.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => switchTab('form')}
                          className="b2b-btn-primary text-xs !py-1.5 !px-3 mx-auto"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Go to Add Product Form</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setTableSearch('');
                            setTableCategoryFilter('All');
                          }}
                          className="b2b-btn-secondary text-xs !py-1.5 !px-3 mx-auto"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  ) : productViewMode === 'cards' ? (
                    /* Cards / Cart Grid View */
                    <div className="p-4 sm:p-5 space-y-4 bg-slate-50/50">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {filteredDbProducts.map((p) => {
                          const name = p.productMaster?.productName || p.productName || 'Unnamed Raw Material';
                          const cat = p.productMaster?.category || p.category || 'Industrial Chemicals';
                          const grade = p.productMaster?.gradeVariant || p.gradeVariant || '-';
                          const sku = p.productMaster?.sku || p.sku || '-';
                          const minQty = p.opportunity?.minEnquiryQuantity || p.minEnquiryQuantity || '1';
                          const uom = p.productMaster?.uom || p.uom || 'MT';
                          const status = p.opportunity?.status || p.opportunityStatus || p.status || 'Open for Enquiries';
                          const imgUrl = p.productMaster?.primaryImage?.url || p.primaryImage?.url || p.image;
                          const targetPrice = p.opportunity?.targetPrice || p.targetPrice;
                          const id = p.id;

                          return (
                            <div
                              key={id}
                              className="bg-white rounded-xl border border-slate-200/90 overflow-hidden flex flex-col justify-between hover:shadow-md hover:border-[#0E7C86]/30 transition-all group"
                            >
                              <div>
                                {/* Card Image & Badges */}
                                <div className="relative h-44 bg-slate-100 overflow-hidden border-b border-slate-100 flex items-center justify-center">
                                  {imgUrl ? (
                                    <img
                                      src={imgUrl}
                                      alt={name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="text-slate-300 flex flex-col items-center gap-1.5">
                                      <Package className="w-12 h-12" />
                                      <span className="text-[10px] uppercase font-mono tracking-wider">No Image</span>
                                    </div>
                                  )}
                                  <span className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded text-[10px] font-bold shadow-sm ${status === 'Open for Enquiries'
                                    ? 'bg-emerald-600 text-white'
                                    : status === 'Closing Soon'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-700 text-white'
                                    }`}>
                                    {status}
                                  </span>
                                  <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-bold bg-[#0F2A47]/85 text-white backdrop-blur-xs">
                                    {cat}
                                  </span>
                                </div>

                                {/* Card Content */}
                                <div className="p-4 space-y-2.5">
                                  <div>
                                    <h4 className="font-bold text-[#0F2A47] text-sm leading-snug line-clamp-2" title={name}>
                                      {name}
                                    </h4>
                                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {id} • SKU: {sku}</p>
                                  </div>

                                  <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                                    <div className="flex items-center justify-between text-slate-600">
                                      <span className="text-slate-400">Grade / Variant:</span>
                                      <span className="font-semibold text-slate-800 truncate max-w-[140px]">{grade}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-slate-600">
                                      <span className="text-slate-400">Min. Pool Qty:</span>
                                      <span className="font-bold text-teal-700">{minQty} {uom}</span>
                                    </div>
                                    {targetPrice && (
                                      <div className="flex items-center justify-between text-slate-600">
                                        <span className="text-slate-400">Target Price:</span>
                                        <span className="font-bold text-[#0F2A47]">₹{targetPrice}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Card Footer Actions */}
                              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedProductForDetail(p)}
                                  className="b2b-btn-primary flex-1 text-xs !py-1.5 flex items-center justify-center gap-1.5 shadow-none"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View Details</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleStartEditProduct(p)}
                                  className="px-2.5 py-1.5 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded border border-amber-200 transition-colors flex items-center gap-1 text-xs font-semibold"
                                  title="Edit Product"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => window.open(`/collective-buying-opportunities`, '_blank')}
                                  className="p-1.5 text-slate-500 hover:text-[#0E7C86] hover:bg-white rounded border border-transparent hover:border-slate-200 transition-colors"
                                  title="Open Public Showcase"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(id, name)}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                                  title="Delete Product"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="b2b-table-scroll-container overflow-x-auto overflow-y-auto max-h-[600px] b2b-custom-scrollbar">
                      <table className="db-table w-full">
                        <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
                          <tr>
                            <th>Product & Name</th>
                            <th>Category</th>
                            <th>Grade / Variant</th>
                            <th>SKU & HSN</th>
                            <th>Min. Enquiry Qty</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDbProducts.map((p) => {
                            const name = p.productMaster?.productName || p.productName || 'Unnamed Raw Material';
                            const cat = p.productMaster?.category || p.category || 'Industrial Chemicals';
                            const grade = p.productMaster?.gradeVariant || p.gradeVariant || '-';
                            const sku = p.productMaster?.sku || p.sku || '-';
                            const hsn = p.productMaster?.hsnCode || p.hsnCode || '-';
                            const minQty = p.opportunity?.minEnquiryQuantity || p.minEnquiryQuantity || '1';
                            const uom = p.productMaster?.uom || p.uom || 'MT';
                            const status = p.opportunity?.status || p.opportunityStatus || p.status || 'Open for Enquiries';
                            const imgUrl = p.productMaster?.primaryImage?.url || p.primaryImage?.url || p.image;
                            const id = p.id;

                            return (
                              <tr key={id}>
                                <td>
                                  <div className="flex items-center gap-3">
                                    {imgUrl ? (
                                      <img
                                        src={imgUrl}
                                        alt={name}
                                        className="w-10 h-10 rounded object-cover border border-slate-200 flex-shrink-0"
                                      />
                                    ) : (
                                      <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0">
                                        <Package className="w-5 h-5" />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="font-bold text-[#0F2A47] text-xs truncate max-w-[240px]" title={name}>
                                        {name}
                                      </p>
                                      <p className="text-[11px] text-slate-400 font-mono">
                                        ID: {id}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className="inline-block px-2 py-0.5 text-[11px] font-semibold bg-[#0E7C86]/10 text-[#0E7C86] rounded">
                                    {cat}
                                  </span>
                                </td>
                                <td>
                                  <span className="text-xs font-medium text-slate-700">{grade}</span>
                                </td>
                                <td>
                                  <div className="text-xs">
                                    <span className="font-mono text-slate-600 block">{sku}</span>
                                    {hsn && <span className="text-[10px] text-slate-400">HSN: {hsn}</span>}
                                  </div>
                                </td>
                                <td>
                                  <span className="text-xs font-bold text-slate-800">
                                    {minQty} {uom}
                                  </span>
                                </td>
                                <td>
                                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${status === 'Open for Enquiries'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : status === 'Closing Soon'
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : 'bg-slate-100 text-slate-600'
                                    }`}>
                                    {status}
                                  </span>
                                </td>
                                <td>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedProductForDetail(p)}
                                      className="px-2 py-1 text-[#0E7C86] bg-teal-50 hover:bg-teal-100 rounded border border-teal-200 transition-colors flex items-center gap-1 text-xs font-semibold"
                                      title="View Product Details"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditProduct(p)}
                                      className="px-2 py-1 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded border border-amber-200 transition-colors flex items-center gap-1 text-xs font-semibold"
                                      title="Edit Product"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => window.open(`/collective-buying-opportunities`, '_blank')}
                                      className="p-1.5 text-slate-500 hover:text-[#0E7C86] hover:bg-slate-100 rounded transition-colors"
                                      title="View in Public Showcase"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteProduct(id, name)}
                                      className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                                      title="Delete Product"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Table Footer */}
                  <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Showing {filteredDbProducts.length} of {dbProducts.length} published products
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              /* Inbound Collective Enquiries Table View */
              <div className="space-y-6">
                {/* Enquiries Header & Search Card */}
                <div className="b2b-card p-5">


                  {/* Enquiries Metrics Summary */}
                  {/* <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-b border-slate-100">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                      <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wider">Total Enquiries</p>
                      <p className="text-xl font-bold text-[#0F2A47] mt-1">{enquiries.length}</p>
                      <span className="text-[10px] text-teal-600 font-medium">Buyer Requirements</span>
                    </div>
                    <div className="p-3 bg-blue-50/60 rounded-lg border border-blue-100">
                      <p className="text-[11px] text-blue-700 font-medium uppercase tracking-wider">Submitted (New)</p>
                      <p className="text-xl font-bold text-blue-900 mt-1">
                        {enquiries.filter(e => (e.Status || e.status) === 'Submitted').length}
                      </p>
                      <span className="text-[10px] text-blue-600 font-medium">Awaiting Review</span>
                    </div>
                    <div className="p-3 bg-amber-50/60 rounded-lg border border-amber-100">
                      <p className="text-[11px] text-amber-700 font-medium uppercase tracking-wider">In Review</p>
                      <p className="text-xl font-bold text-amber-900 mt-1">
                        {enquiries.filter(e => (e.Status || e.status) === 'In Review').length}
                      </p>
                      <span className="text-[10px] text-amber-600 font-medium">Under Evaluation</span>
                    </div>
                    <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-100">
                      <p className="text-[11px] text-emerald-700 font-medium uppercase tracking-wider">Total Volume</p>
                      <p className="text-xl font-bold text-emerald-900 mt-1">
                        {enquiries.reduce((acc, curr) => acc + (parseFloat(curr.RequiredQuantity || curr.requiredQuantity) || 0), 0)} MT
                      </p>
                      <span className="text-[10px] text-emerald-600 font-medium">Total Quantity</span>
                    </div>
                  </div> */}

                  {/* Filters: Search + Status */}
                  <div className="pt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-8 relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={enquirySearch}
                        onChange={(e) => setEnquirySearch(e.target.value)}
                        placeholder="Search enquiries by Company, Buyer, Product, Email, Phone, Location or ID..."
                        className="b2b-input !pl-9 text-xs"
                      />
                      {enquirySearch && (
                        <button
                          type="button"
                          onClick={() => setEnquirySearch('')}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="sm:col-span-4">
                      <select
                        value={enquiryStatusFilter}
                        onChange={(e) => setEnquiryStatusFilter(e.target.value)}
                        className="b2b-input text-xs"
                      >
                        <option value="All">All Statuses ({enquiries.length})</option>
                        <option value="Submitted">Submitted</option>
                        <option value="In Review">In Review</option>
                        <option value="Allocated to Pool">Allocated to Pool</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="b2b-card overflow-hidden">
                  {loadingEnquiries ? (
                    <div className="p-12 text-center text-slate-500">
                      <div className="inline-block animate-spin text-[#0E7C86] mb-3">
                        <RefreshCw className="w-8 h-8" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">Loading enquiries...</p>
                      <p className="text-xs text-slate-400 mt-1">Please wait while we fetch buyer enquiries.</p>
                    </div>
                  ) : filteredEnquiries.length === 0 ? (
                    <div className="p-12 text-center">
                      <div className="w-14 h-14 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                        <Inbox className="w-7 h-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-700">No enquiries found</h3>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                        {enquiries.length === 0
                          ? 'No buyer enquiries received yet. Once buyers submit requirements through the public portal, they will appear here.'
                          : 'No enquiries match your search or filter criteria. Try clearing your search.'}
                      </p>
                      {enquiries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setEnquirySearch('');
                            setEnquiryStatusFilter('All');
                          }}
                          className="b2b-btn-secondary text-xs !py-1.5 !px-3 mx-auto"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="b2b-table-scroll-container overflow-x-auto overflow-y-auto max-h-[600px] b2b-custom-scrollbar">
                      <table className="db-table w-full">
                        <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
                          <tr>
                            <th>Enquiry ID & Date</th>
                            <th>Buyer Company & Contact</th>
                            <th>Product Requested</th>
                            <th>Volume & Location</th>
                            <th>Target Date</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredEnquiries.map((enq) => {
                            const id = enq.Id || enq.id;
                            const company = enq.CompanyName || enq.companyName || 'Unknown Company';
                            const person = enq.ContactPerson || enq.contactPerson || company;
                            const email = enq.Email || enq.email;
                            const phone = enq.Phone || enq.phone;
                            const product = enq.ProductName || enq.productName || 'Collective Buy Product';
                            const qty = enq.RequiredQuantity || enq.requiredQuantity || '—';
                            const uom = enq.Uom || enq.uom || 'MT';
                            const location = enq.DeliveryLocation || enq.deliveryLocation || '—';
                            const region = enq.Region || enq.region || 'Domestic';
                            const targetDate = enq.TargetDeliveryDate || enq.targetDeliveryDate;
                            const status = enq.Status || enq.status || 'Submitted';
                            const comments = enq.Comments || enq.comments;
                            const createdAt = enq.CreatedAt || enq.createdAt;

                            return (
                              <tr key={id}>
                                <td>
                                  <span className="font-mono font-bold text-xs text-[#0F2A47] block">
                                    #{id}
                                  </span>
                                  <span className="text-[11px] text-slate-400 block mt-0.5">
                                    {createdAt ? new Date(createdAt).toLocaleDateString('en-IN', {
                                      day: 'numeric',
                                      month: 'short',
                                      year: 'numeric'
                                    }) : '—'}
                                  </span>
                                </td>
                                <td>
                                  <div className="space-y-0.5">
                                    <p className="font-bold text-xs text-[#0F2A47] flex items-center gap-1.5">
                                      <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                      <span>{company}</span>
                                    </p>
                                    {person && person !== company && (
                                      <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                                        <User className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                        <span>{person}</span>
                                      </p>
                                    )}
                                    <div className="flex items-center gap-3 text-[11px] pt-1">
                                      {email && (
                                        <a
                                          href={`mailto:${email}`}
                                          className="text-[#0E7C86] hover:underline flex items-center gap-1"
                                          title={email}
                                        >
                                          <Mail className="w-3 h-3" />
                                          <span className="truncate max-w-[140px]">{email}</span>
                                        </a>
                                      )}
                                      {phone && (
                                        <a
                                          href={`tel:${phone}`}
                                          className="text-slate-600 hover:text-slate-900 flex items-center gap-1 font-mono"
                                          title={phone}
                                        >
                                          <Phone className="w-3 h-3 text-slate-400" />
                                          <span>{phone}</span>
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <p className="font-bold text-xs text-[#0F2A47]">
                                    {product}
                                  </p>
                                  {comments && (
                                    <p className="text-[11px] text-slate-500 italic mt-0.5 max-w-[200px] truncate" title={comments}>
                                      "{comments}"
                                    </p>
                                  )}
                                </td>
                                <td>
                                  <div className="text-xs">
                                    <span className="font-bold text-slate-900 block text-sm">
                                      {qty} {uom}
                                    </span>
                                    {location && location !== '—' && (
                                      <span className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                                        <MapPin className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                        <span className="truncate max-w-[150px]">{location}</span>
                                      </span>
                                    )}
                                    {region && (
                                      <span className="text-[10px] font-semibold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200 mt-1 inline-block">
                                        {region === 'International' ? '🌐 International' : '🇮🇳 Domestic'}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span className="text-xs font-medium text-slate-700 flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-slate-400" />
                                    <span>
                                      {targetDate ? new Date(targetDate).toLocaleDateString('en-IN', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric'
                                      }) : 'Immediate / Open'}
                                    </span>
                                  </span>
                                </td>
                                <td>
                                  <select
                                    value={status}
                                    onChange={(e) => handleUpdateEnquiryStatus(id, e.target.value)}
                                    className={`text-[11px] font-bold px-2 py-1 rounded border cursor-pointer focus:outline-none ${status === 'Submitted'
                                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                                      : status === 'In Review'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : status === 'Allocated to Pool'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-slate-100 text-slate-600 border-slate-200'
                                      }`}
                                  >
                                    <option value="Submitted">Submitted</option>
                                    <option value="In Review">In Review</option>
                                    <option value="Allocated to Pool">Allocated to Pool</option>
                                    <option value="Closed">Closed</option>
                                  </select>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEnquiry(id, company)}
                                    className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                                    title="Delete Enquiry"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Table Footer */}
                  <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Showing {filteredEnquiries.length} of {enquiries.length} buyer enquiries
                    </span>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* =====================================================================
          Product Detail Modal (Shows complete specifications & attributes)
          ===================================================================== */}
      {selectedProductForDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setSelectedProductForDetail(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#0E7C86]/10 flex items-center justify-center text-[#0E7C86] flex-shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#0E7C86] bg-teal-50 px-2 py-0.5 rounded border border-teal-200/50">
                      {selectedProductForDetail.productMaster?.category || selectedProductForDetail.category || 'General'}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${(selectedProductForDetail.opportunity?.status || selectedProductForDetail.status) === 'Open for Enquiries'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-700'
                      }`}>
                      {selectedProductForDetail.opportunity?.status || selectedProductForDetail.status || 'Active'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#0F2A47] mt-0.5 truncate" title={selectedProductForDetail.productMaster?.productName || selectedProductForDetail.productName}>
                    {selectedProductForDetail.productMaster?.productName || selectedProductForDetail.productName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductForDetail(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors flex-shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto b2b-custom-scrollbar space-y-5 text-xs text-slate-700">
              {/* Product Snapshot: Image + Basic Info */}
              <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
                {(selectedProductForDetail.productMaster?.primaryImage?.url || selectedProductForDetail.image) ? (
                  <img
                    src={selectedProductForDetail.productMaster?.primaryImage?.url || selectedProductForDetail.image}
                    alt={selectedProductForDetail.productMaster?.productName}
                    className="w-28 h-28 object-cover rounded-lg border border-slate-200 shadow-xs flex-shrink-0"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0">
                    <Package className="w-10 h-10" />
                  </div>
                )}

                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full">
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">Grade / Model</span>
                    <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                      {selectedProductForDetail.productMaster?.gradeVariant || selectedProductForDetail.gradeVariant || '—'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">SKU Code</span>
                    <span className="font-mono font-bold text-slate-800 text-xs mt-0.5 block truncate">
                      {selectedProductForDetail.productMaster?.sku || selectedProductForDetail.sku || '—'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">HSN Code</span>
                    <span className="font-mono font-bold text-slate-800 text-xs mt-0.5 block">
                      {selectedProductForDetail.productMaster?.hsnCode || selectedProductForDetail.hsnCode || '—'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">Min. Enquiry (MOQ)</span>
                    <span className="font-bold text-[#0E7C86] text-xs mt-0.5 block">
                      {selectedProductForDetail.opportunity?.minEnquiryQuantity || selectedProductForDetail.minEnquiryQuantity || 1} {selectedProductForDetail.productMaster?.uom || 'MT'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">Max Target Qty</span>
                    <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                      {selectedProductForDetail.opportunity?.maxEnquiryQuantity ? `${selectedProductForDetail.opportunity.maxEnquiryQuantity} MT` : 'Open Round'}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold block">Closing Date</span>
                    <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                      {selectedProductForDetail.opportunity?.enquiryClosingDate
                        ? new Date(selectedProductForDetail.opportunity.enquiryClosingDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })
                        : 'Open'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Short Description */}
              {selectedProductForDetail.productMaster?.shortDescription && (
                <div>
                  <h4 className="text-xs font-bold text-[#0F2A47] uppercase tracking-wider mb-1">Product Description</h4>
                  <p className="text-slate-600 leading-relaxed bg-slate-50/70 p-3 rounded-lg border border-slate-100">
                    {selectedProductForDetail.productMaster.shortDescription}
                  </p>
                </div>
              )}

              {/* Technical Specifications Table */}
              <div>
                <h4 className="text-xs font-bold text-[#0F2A47] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#0E7C86]" />
                  <span>Technical Compliance Specifications</span>
                </h4>
                {selectedProductForDetail.productMaster?.specifications?.length > 0 ? (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Parameter / Property</th>
                          <th className="py-2 px-3">Compliance Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedProductForDetail.productMaster.specifications.map((spec, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-semibold text-slate-700">{spec.key}</td>
                            <td className="py-2 px-3 text-slate-900">{spec.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400 italic bg-slate-50 p-3 rounded border border-slate-100 text-center">
                    No technical parameters specified for this product.
                  </p>
                )}
              </div>

              {/* Packaging & Application */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">Packaging Information</span>
                  <span className="text-slate-700 font-medium mt-1 block">
                    {selectedProductForDetail.productMaster?.packagingType || 'Standard Industrial Palletized Packaging'}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">Target Application & End-Use</span>
                  <span className="text-slate-700 font-medium mt-1 block">
                    {selectedProductForDetail.productMaster?.applicationEndUse || 'Industrial Raw Material Processing'}
                  </span>
                </div>
              </div>

              {/* Technical Data Sheet Link */}
              {selectedProductForDetail.productMaster?.tdsDocument?.url && (
                <div className="p-3 bg-teal-50/60 rounded-lg border border-teal-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0E7C86]" />
                    <span className="font-semibold text-slate-800">
                      {selectedProductForDetail.productMaster.tdsDocument.name || 'Technical Data Sheet (TDS)'}
                    </span>
                  </div>
                  <a
                    href={selectedProductForDetail.productMaster.tdsDocument.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-[#0E7C86] hover:underline flex items-center gap-1"
                  >
                    <span>Download TDS</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-mono">
                Product ID: {selectedProductForDetail.id}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedProductForDetail(null)}
                  className="b2b-btn-secondary text-xs !py-1.5 !px-3"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEditProduct(selectedProductForDetail)}
                  className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors flex items-center gap-1.5"
                  title="Edit this product"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Product</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedProductForDetail.id;
                    setSelectedProductForDetail(null);
                    navigate(pid ? `/admin/opportunity/${pid}` : '/admin/opportunity-view');
                  }}
                  className="b2b-btn-primary text-xs !py-1.5 !px-3 flex items-center gap-1.5 bg-[#0F2A47] hover:bg-[#163a61]"
                  title="Open collective-buying opportunity details"
                >
                  <FileCheck className="w-3.5 h-3.5 text-teal-300" />
                  <span>Opportunity View</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProductForDetail(null);
                    window.open('/products-open-for-enquiries', '_blank');
                  }}
                  className="b2b-btn-primary text-xs !py-1.5 !px-3 flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Public Portal</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
