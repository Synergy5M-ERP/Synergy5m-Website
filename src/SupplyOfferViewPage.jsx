import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useParams, useNavigate } from 'react-router-dom';
import {
  Printer,
  ArrowLeft,
  CheckCircle2,
  Building,
  Mail,
  Phone,
  Package,
  MapPin,
  ShieldCheck,
  FileSearch,
  RefreshCw,
  Home,
  RotateCcw,
  Info,
  FileText,
  ExternalLink
} from 'lucide-react';
import './SupplyOfferViewPage.css';
import { computeOfferValuationBreakdown } from './utils/offerValuation';

export default function SupplyOfferViewPage() {
  const [searchParams] = useSearchParams();
  const params = useParams();
  const navigate = useNavigate();

  const offerRef = searchParams.get('offerRef') || params.offerRef || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [quote, setQuote] = useState(null);

  const fetchQuote = useCallback(async () => {
    if (!offerRef) {
      setError('No Offer Reference was provided in this link. Please verify the quotation URL.');
      setQuote(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/supply-offer/view/${encodeURIComponent(offerRef)}`);
      const json = await res.json();
      if (json.success && json.data) {
        setQuote(json.data);
      } else {
        setQuote(null);
        setError(json.message || 'Quotation record could not be found for this reference.');
      }
    } catch (err) {
      setQuote(null);
      setError('Network error while retrieving quotation details. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [offerRef]);

  useEffect(() => {
    fetchQuote();
  }, [fetchQuote]);



  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="sov-loading-container">
        <div className="sov-spinner"></div>
        <h2>Loading Official Quotation Document...</h2>
        <p>Retrieving verified supply offer details for reference: {offerRef}</p>
      </div>
    );
  }

  if (error || !quote) {
    return (
      <div className="sov-nf-screen">
        {/* Ambient animated background layers */}
        <div className="sov-nf-backdrop" aria-hidden="true">
          <div className="sov-nf-grid"></div>
          <div className="sov-nf-orb sov-nf-orb-teal"></div>
          <div className="sov-nf-orb sov-nf-orb-amber"></div>
        </div>

        <main className="sov-nf-card" role="main" aria-labelledby="sov-nf-title">
          {/* Animated visual emblem */}
          <div className="sov-nf-visual" aria-hidden="true">
            <span className="sov-nf-code">404</span>
            <div className="sov-nf-orbit"></div>
            <div className="sov-nf-halo"></div>
            <div className="sov-nf-doc-badge">
              <FileSearch size={36} strokeWidth={1.8} />
              <span className="sov-nf-badge-dot">!</span>
            </div>
          </div>

          <div className="sov-nf-eyebrow-row">
            <span className="sov-nf-eyebrow">Quotation Not Found</span>
            {offerRef && <span className="sov-nf-ref-chip">Ref: {offerRef}</span>}
          </div>

          <h1 id="sov-nf-title" className="sov-nf-title">
            Unable to Locate This Quotation
          </h1>

          <p className="sov-nf-desc">
            {error || 'This quotation may have expired, been removed, or the link may contain an incorrect Offer Reference.'}
          </p>

          <div className="sov-nf-actions">
            {offerRef && (
              <button
                type="button"
                className="sov-nf-btn sov-nf-btn-primary"
                onClick={fetchQuote}
              >
                <RefreshCw size={15} />
                <span>Retry Lookup</span>
              </button>
            )}
            {/* <button
              type="button"
              className="sov-nf-btn sov-nf-btn-secondary"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={15} />
              <span>Go Back</span>
            </button> */}
            <button
              type="button"
              className="sov-nf-btn sov-nf-btn-ghost"
              onClick={() => navigate('/')}
            >
              <Home size={15} />
              <span>Return Home</span>
            </button>
          </div>

          <div className="sov-nf-footer">
            <ShieldCheck size={14} />
            <span>Synergy5M Collective Procurement Portal</span>
          </div>
        </main>
      </div>
    );
  }

  // Parse allocations JSON if available
  let allocations = [];
  try {
    if (quote.EnquiryAllocationsJson) {
      allocations = typeof quote.EnquiryAllocationsJson === 'string'
        ? JSON.parse(quote.EnquiryAllocationsJson)
        : quote.EnquiryAllocationsJson;
    }
  } catch (e) {
    allocations = [];
  }

  // Parse attachments JSON if available
  let attachments = [];
  try {
    if (quote.AttachmentsJson) {
      attachments = typeof quote.AttachmentsJson === 'string'
        ? JSON.parse(quote.AttachmentsJson)
        : quote.AttachmentsJson;
      if (!Array.isArray(attachments)) attachments = [];
    }
  } catch (e) {
    attachments = [];
  }

  const currencySymbol = quote.Currency === 'USD' ? '$' : (quote.Currency === 'EUR' ? '€' : (quote.Currency === 'AED' ? 'AED ' : '₹'));
  const valuation = computeOfferValuationBreakdown(quote);
  const fmtMoney = (val) => `${currencySymbol}${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleReviseOffer = () => {
    if (!quote) return;
    const demandVal = quote.TotalRequiredDemand || quote.OfferedQuantity || 0;
    let counterRate = '';
    if (quote.CommercialRemarks && quote.CommercialRemarks.includes('Proposed Rate:')) {
      const match = quote.CommercialRemarks.match(/Proposed Rate:\s*₹?([0-9.]+)/i);
      if (match) counterRate = match[1];
    }
    const params = new URLSearchParams();
    params.set('mode', 'revise');
    if (quote.RfqReference) params.set('rfq', quote.RfqReference);
    if (quote.OfferReference) params.set('offerRef', quote.OfferReference);
    if (quote.OpportunityId) params.set('prodId', quote.OpportunityId);
    if (quote.VendorName) params.set('vendor', quote.VendorName);
    if (quote.VendorEmail) params.set('email', quote.VendorEmail);
    if (quote.ProductName) params.set('product', quote.ProductName);
    if (quote.Category) params.set('category', quote.Category);
    if (quote.Grade) params.set('grade', quote.Grade);
    params.set('demand', demandVal);
    params.set('uom', quote.Uom || 'MT');
    if (quote.Destination) params.set('dest', quote.Destination);
    if (quote.OfferedUnitPrice) params.set('prevRate', quote.OfferedUnitPrice);
    if (counterRate) params.set('counterRate', counterRate);

    // Navigate directly to the vendor supply offer form for revision
    navigate(`/vendor/supply-offer?${params.toString()}`);
  };

  return (
    <div className="sov-page">
      {/* Non-Printable Top Action Toolbar */}
      <header className="sov-action-bar no-print">
        <div className="sov-action-bar-inner">
          <div className="sov-action-left">
            <button
              type="button"
              className="sov-btn sov-btn-ghost"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={16} /> Back
            </button>
            <div className="sov-doc-title">
              <span>Official Quotation Document</span>
              <strong className="sov-ref-badge">{quote.OfferReference}</strong>
            </div>
          </div>

          <div className="sov-action-right">
            {attachments.length > 0 && (
              <button
                type="button"
                className="sov-btn sov-btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  const el = document.getElementById('quotation-annexure-sheet');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                title="Jump down to view attached documents on Page 2"
              >
                <FileText size={15} />
                <span>View Attached Files ({attachments.length})</span>
              </button>
            )}



            <button
              type="button"
              className="sov-btn sov-btn-primary"
              onClick={handlePrint}
              title="Print or Save as PDF"
            >
              <Printer size={16} />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Quotation Document Sheet (A4 Styled Format) */}
      <main className="sov-doc-wrapper">
        {quote.EvaluationStatus === 'Counter-Offer Requested' && (
          <div className="sov-counter-banner no-print" style={{
            background: '#fff7ed',
            border: '1px solid #fed7aa',
            borderRadius: '8px',
            padding: '12px 18px',
            marginBottom: '16px',
            width: '100%',
            maxWidth: '210mm',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            boxSizing: 'border-box'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Info size={20} color="#ea580c" style={{ flexShrink: 0 }} />
              <div>
                <strong style={{ color: '#9a3412', fontSize: '13.5px', display: 'block' }}>
                  Price Revision Requested by Consortium
                </strong>
                <span style={{ color: '#c2410c', fontSize: '12.5px' }}>
                  A price revision / counter-offer has been requested for this quotation. You can submit your revised quote directly.
                </span>
              </div>
            </div>
            <button
              type="button"
              className="sov-btn"
              style={{
                background: '#ea580c',
                color: '#ffffff',
                border: 'none',
                padding: '8px 16px',
                fontWeight: '600',
                fontSize: '12.5px',
                borderRadius: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
              onClick={handleReviseOffer}
            >
              <RotateCcw size={14} /> Send Revised Quotation
            </button>
          </div>
        )}
        <article className="sov-sheet" id="quotation-print-sheet">

          {/* Header & Brand Letterhead */}
          <div className="sov-sheet-header">
            <div className="sov-brand-row">
              <div className="sov-brand-info">
                <div className="sov-brand-logo-badge">S5</div>
                <div>
                  <h1 className="sov-company-name">Synergy5M LLP</h1>
                  <p className="sov-company-sub">
                    CollectiveBuy Consortium • Verified Industrial Sourcing & Demand Aggregation
                  </p>
                  <p className="sov-company-contact">
                    Pune, Maharashtra, India • sales@synergy5m.com • https://synergy5m.com/
                  </p>
                </div>
              </div>

              <div className="sov-doc-stamp-box">
                <div className="sov-stamp-title">OFFICIAL SUPPLY OFFER</div>
                <div className="sov-stamp-ref">{quote.OfferReference}</div>
                <div className="sov-verified-badge">
                  <CheckCircle2 size={12} /> VERIFIED QUOTATION
                </div>
              </div>
            </div>
          </div>

          {/* Reference & Metadata Strip */}
          <div className="sov-meta-strip">
            <div className="sov-meta-col">
              <span className="sov-meta-label">Vendor Quotation No</span>
              <strong className="sov-meta-val mono">{quote.VendorQuotationNo || 'N/A'}</strong>
            </div>
            <div className="sov-meta-col">
              <span className="sov-meta-label">RFQ Reference</span>
              <strong className="sov-meta-val mono orange">{quote.RfqReference || 'N/A'}</strong>
            </div>
            <div className="sov-meta-col">
              <span className="sov-meta-label">Quotation Date</span>
              <strong className="sov-meta-val">
                {quote.QuotationDate ? new Date(quote.QuotationDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'N/A'}
              </strong>
            </div>
            <div className="sov-meta-col">
              <span className="sov-meta-label">Offer Validity</span>
              <strong className="sov-meta-val">
                {quote.QuotationValidUntil ? new Date(quote.QuotationValidUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '15 Days'}
              </strong>
            </div>
          </div>

          {/* 2-Column Parties Block */}
          <div className="sov-parties-grid">
            {/* Supplier / Seller */}
            <div className="sov-party-card">
              <div className="sov-party-kicker seller">
                <Building size={13} /> ISSUED BY (SUPPLIER / SELLER)
              </div>
              <h3 className="sov-party-name">{quote.VendorName}</h3>
              <div className="sov-party-field">
                <span className="sov-p-lbl">Contact Person:</span>
                <span className="sov-p-val">{quote.ContactPerson || 'N/A'}</span>
              </div>
              <div className="sov-party-field">
                <span className="sov-p-lbl">Email Address:</span>
                <span className="sov-p-val highlight">
                  <Mail size={12} className="inline-icon" /> {quote.VendorEmail}
                </span>
              </div>
              {quote.MobileNumber && (
                <div className="sov-party-field">
                  <span className="sov-p-lbl">Contact Mobile:</span>
                  <span className="sov-p-val">
                    <Phone size={12} className="inline-icon" /> {quote.MobileNumber}
                  </span>
                </div>
              )}
            </div>

            {/* Buyer Consortium / Destination */}
            <div className="sov-party-card">
              <div className="sov-party-kicker buyer">
                <Package size={13} /> ISSUED TO (BUYER CONSORTIUM)
              </div>
              <h3 className="sov-party-name">Synergy5M CollectiveBuy Consortium</h3>
              <div className="sov-party-field">
                <span className="sov-p-lbl">Product Sourcing:</span>
                <span className="sov-p-val">{quote.ProductName}</span>
              </div>
              <div className="sov-party-field">
                <span className="sov-p-lbl">Consortium RFQ:</span>
                <span className="sov-p-val mono">{quote.RfqReference}</span>
              </div>
              <div className="sov-party-field">
                <span className="sov-p-lbl">Delivery Destination:</span>
                <span className="sov-p-val">
                  <MapPin size={12} className="inline-icon" /> {quote.Destination || 'As specified in RFQ'}
                </span>
              </div>
            </div>
          </div>

          {/* Product Specifications & Supply Scope */}
          <div className="sov-section">
            <h4 className="sov-section-title">1. Product Specifications & Supply Capacity</h4>
            <table className="sov-data-table">
              <thead>
                <tr>
                  <th>Product Name</th>
                  <th>Category / Industry</th>
                  <th>Grade / Specification</th>
                  <th>Total Required Demand</th>
                  <th>Offered Supply Qty</th>
                  <th>Supply Mode</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>{quote.ProductName}</strong></td>
                  <td>{quote.Category || 'Industrial'}</td>
                  <td>{quote.Grade || 'Standard Grade'}</td>
                  <td>{quote.TotalRequiredDemand} {quote.Uom || 'MT'}</td>
                  <td className="highlight-qty">
                    <strong>{quote.OfferedQuantity} {quote.Uom || 'MT'}</strong>
                  </td>
                  <td>
                    {quote.CanSupplyFull ? (
                      <span className="sov-tag-full">Full Aggregated Demand</span>
                    ) : (
                      <span className="sov-tag-partial">Partial Allocation</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="sov-sub-meta-grid">
              <div>
                <span className="sov-sm-lbl">MOQ:</span>
                <strong>{quote.Moq || '1'} {quote.Uom || 'MT'}</strong>
              </div>
              <div>
                <span className="sov-sm-lbl">Max Supply Capacity:</span>
                <strong>{quote.MaxSupplyCapacity ? `${quote.MaxSupplyCapacity} ${quote.Uom || 'MT'}` : 'As Offered'}</strong>
              </div>
              <div>
                <span className="sov-sm-lbl">Product Availability:</span>
                <strong>{quote.ProductAvailability || 'Ready Stock'}</strong>
              </div>
              <div>
                <span className="sov-sm-lbl">Packaging Type:</span>
                <strong>{quote.PackagingType || 'Standard Packaging'}</strong>
              </div>
            </div>
          </div>

          {/* Commercial Pricing Breakdown Table */}
          <div className="sov-section">
            <h4 className="sov-section-title">2. Commercial Valuation Breakdown</h4>
            <table className="sov-pricing-table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th style={{ textAlign: 'center' }}>Rate / Parameter</th>
                  <th style={{ textAlign: 'right' }}>Unit Rate ({quote.Uom || 'MT'})</th>
                  <th style={{ textAlign: 'right' }}>Total Value ({currencySymbol})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>Offered Unit Price ({quote.PriceBasis || 'FOR Destination'})</strong>
                    <div className="sov-td-desc">
                      Base material supply rate × {valuation.offeredQty} {quote.Uom || 'MT'}
                    </div>
                  </td>
                  <td style={{ textAlign: 'center' }}>{quote.PriceBasis || 'FOR Destination'}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                    {fmtMoney(valuation.baseUnitPrice)}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>
                    {fmtMoney(valuation.basicAmountTotal)}
                  </td>
                </tr>

                {valuation.platformFeeTotal > 0 && (
                  <tr>
                    <td>
                      <strong>Platform Fee</strong>
                      <div className="sov-td-desc">
                        Synergy5M procurement facilitation charge ({fmtMoney(valuation.platformFeePerUnit)}/{quote.Uom || 'MT'} × {valuation.offeredQty} {quote.Uom || 'MT'})
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {fmtMoney(valuation.platformFeePerUnit)} / {quote.Uom || 'MT'}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                      {fmtMoney(valuation.platformFeePerUnit)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>
                      {fmtMoney(valuation.platformFeeTotal)}
                    </td>
                  </tr>
                )}

                <tr>
                  <td>
                    <strong>Freight / Transportation</strong>
                    <div className="sov-td-desc">
                      {valuation.freightIncluded
                        ? 'Included in Unit Price (No extra freight charged)'
                        : (valuation.freightExtraTotal > 0 ? 'Separate freight charge added to subtotal' : 'To be billed extra at actuals')}
                    </div>
                  </td>
                  <td style={{ textAlign: 'center' }}>{valuation.freightIncluded ? 'Included' : 'Extra'}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#64748b' }}>
                    {valuation.freightIncluded ? 'Included' : fmtMoney(valuation.freightExtraPerUnit)}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                    {valuation.freightIncluded ? `${currencySymbol}0.00 (Included)` : fmtMoney(valuation.freightExtraTotal)}
                  </td>
                </tr>

                <tr style={{ backgroundColor: '#f8fafc' }}>
                  <td>
                    <strong>Subtotal (Taxable Value — Excl. GST)</strong>
                    <div className="sov-td-desc">Base Material + Platform Fee + Freight before GST</div>
                  </td>
                  <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px', color: '#0f2a47', fontWeight: '600' }}>
                    Effective: {fmtMoney(valuation.effectiveUnitRate)}/{quote.Uom || 'MT'}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: '600' }}>
                    {fmtMoney(valuation.effectiveUnitRate)}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>
                    {fmtMoney(valuation.taxableSubtotal)}
                  </td>
                </tr>

                <tr>
                  <td>
                    <strong>GST / Taxes ({quote.GstRate || '18%'})</strong>
                    <div className="sov-td-desc">Applied on Taxable Subtotal ({fmtMoney(valuation.taxableSubtotal)})</div>
                  </td>
                  <td style={{ textAlign: 'center' }}>{quote.GstRate || '18%'}</td>
                  <td style={{ textAlign: 'right', color: '#64748b' }}>-</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                    {fmtMoney(valuation.gstAmountTotal)}
                  </td>
                </tr>

                {/* Grand Total Row */}
                <tr className="sov-grand-total-row">
                  <td colSpan="2">
                    <span className="sov-gt-label">Grand Estimated Valuation</span>
                    <div className="sov-gt-sub">
                      Effective Ex-GST: {fmtMoney(valuation.effectiveUnitRate)}/{quote.Uom || 'MT'} • All-Incl.: {fmtMoney(valuation.allInUnitRate)}/{quote.Uom || 'MT'}
                    </div>
                  </td>
                  <td colSpan="2" style={{ textAlign: 'right' }}>
                    <div className="sov-gt-amount">
                      {fmtMoney(valuation.grandTotalValue)}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Buyer Allocations Breakdown (If partial allocation) */}
          {allocations.length > 0 && (
            <div className="sov-section">
              <h4 className="sov-section-title">3. Buyer Enquiries Allocation Breakdown</h4>
              <table className="sov-data-table">
                <thead>
                  <tr>
                    <th>Buyer Enq Ref</th>
                    <th>Buyer Name / Destination</th>
                    <th>Required Qty</th>
                    <th>Allocated Supply Qty</th>
                    <th>Scheduled Delivery</th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((alloc, idx) => (
                    <tr key={idx}>
                      <td className="mono">{alloc.enquiryRef || `ENQ-${idx + 1}`}</td>
                      <td>{'Verified  Buyer From '} ({alloc.destination || 'Standard Dock'})</td>
                      <td>{alloc.requiredQty} {quote.Uom || 'MT'}</td>
                      <td className="highlight-qty"><strong>{alloc.allocatedQty} {quote.Uom || 'MT'}</strong></td>
                      <td>{alloc.targetDeliveryDate || 'As per schedule'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Logistics & Commercial Execution Terms */}
          <div className="sov-section">
            <h4 className="sov-section-title">4. Logistics & Commercial Terms of Supply</h4>
            <div className="sov-terms-grid">
              <div className="sov-term-item">
                <span className="sov-t-lbl">Delivery Lead Time:</span>
                <span className="sov-t-val">{quote.DeliveryLeadTimeDays || '7-14'} Days from PO Confirmation</span>
              </div>
              <div className="sov-term-item">
                <span className="sov-t-lbl">Expected Dispatch Date:</span>
                <span className="sov-t-val">
                  {quote.ExpectedDispatchDate ? new Date(quote.ExpectedDispatchDate).toLocaleDateString('en-IN') : 'As mutually scheduled'}
                </span>
              </div>
              <div className="sov-term-item">
                <span className="sov-t-lbl">Expected Delivery Date:</span>
                <span className="sov-t-val">
                  {quote.ExpectedDeliveryDate ? new Date(quote.ExpectedDeliveryDate).toLocaleDateString('en-IN') : 'As mutually scheduled'}
                </span>
              </div>
              <div className="sov-term-item">
                <span className="sov-t-lbl">Delivery Schedule:</span>
                <span className="sov-t-val">{quote.DeliverySchedule || 'Single'} Consignment</span>
              </div>
              <div className="sov-term-item">
                <span className="sov-t-lbl">Transportation Scope:</span>
                <span className="sov-t-val">{quote.TransportationResponsibility || 'Supplier Scope'}</span>
              </div>
              <div className="sov-term-item">
                <span className="sov-t-lbl">Payment Terms:</span>
                <span className="sov-t-val">{quote.PaymentTerms || '30 Days Net from Delivery'}</span>
              </div>
              {Number(quote.AdvancePaymentPercentage) > 0 && (
                <div className="sov-term-item">
                  <span className="sov-t-lbl">Advance Payment Required:</span>
                  <span className="sov-t-val">{quote.AdvancePaymentPercentage}% Advance</span>
                </div>
              )}
              {Number(quote.CreditPeriodDays) > 0 && (
                <div className="sov-term-item">
                  <span className="sov-t-lbl">Credit Period:</span>
                  <span className="sov-t-val">{quote.CreditPeriodDays} Days Credit</span>
                </div>
              )}
            </div>

            {quote.CommercialRemarks && (
              <div className="sov-remarks-box">
                <span className="sov-rem-title">Supplier Remarks & Notes:</span>
                <p className="sov-rem-text">"{quote.CommercialRemarks}"</p>
              </div>
            )}
          </div>

          {/* Platform Legal Disclaimer & Non-Liability Clause */}
          <div className="sov-disclaimer-box">
            <div className="sov-disclaimer-header">
              <ShieldCheck size={18} />
              <span>SYNERGY 5M PLATFORM LEGAL DECLARATION & NON-LIABILITY TERMS</span>
            </div>
            <p className="sov-disclaimer-body">
              Synergy5M operates strictly and exclusively as a B2B demand aggregation, volume pooling, and technology facilitation platform.
              Synergy5M is not a contracting buyer, seller, reseller, consignee, or financial guarantor of this transaction.
              Synergy5M shall not be responsible or liable under any circumstances for any direct, indirect, special, punitive, or consequential
              financial losses, lost profits, delayed payments, commercial disputes, default of contract, product defect, or transportation failures.
              The definitive sale contract, purchase order, tax invoicing, warranties, and financial settlements are concluded solely and directly
              between the verified buyer(s) and the registered supplier.
            </p>
            <div className="sov-disclaimer-ack">
              <CheckCircle2 size={14} />
              <span>Supplier Declaration Confirmed & Digitally Acknowledged upon submission on {new Date(quote.CreatedAt).toLocaleDateString('en-IN')}.</span>
            </div>
          </div>

          {/* Official Signature & Digital Registry Footer */}
          <div className="sov-sheet-footer">
            <div className="sov-audit-stamp">
              <div className="sov-stamp-badge">
                <CheckCircle2 size={16} /> DIGITALLY REGISTERED & VERIFIED
              </div>
              <div className="sov-audit-text">
                Recorded in Synergy5M Consortium Registry • Reference: {quote.OfferReference}
              </div>
            </div>

            <div className="sov-sign-block">
              <div className="sov-sign-line"></div>
              <div className="sov-sign-name">{quote.ContactPerson || quote.VendorName}</div>
              <div className="sov-sign-role">Authorized Supplier Signatory</div>
              <div className="sov-sign-comp">{quote.VendorName}</div>
            </div>
          </div>

        </article>

        {/* Page 2 (Annexure): Vendor Uploaded Documents & Attachments */}
        {attachments.length > 0 && (
          <article className="sov-sheet sov-sheet-page2" id="quotation-annexure-sheet" style={{ marginTop: '24px', pageBreakBefore: 'always', breakBefore: 'page' }}>
            {/* Header & Brand Letterhead */}
            <div className="sov-sheet-header">
              <div className="sov-brand-row">
                <div className="sov-brand-info">
                  <div className="sov-brand-logo-badge">S5</div>
                  <div>
                    <h1 className="sov-company-name">Synergy5M LLP</h1>
                    <p className="sov-company-sub">
                      CollectiveBuy Consortium • Official Quotation Annexure
                    </p>
                    <p className="sov-company-contact">
                      Pune, Maharashtra, India • sales@synergy5m.com • https://synergy5m.com/
                    </p>
                  </div>
                </div>

                <div className="sov-doc-stamp-box">
                  <div className="sov-stamp-title">ANNEXURE A</div>
                  <div className="sov-stamp-ref">{quote.OfferReference}</div>
                  <div className="sov-verified-badge">
                    <CheckCircle2 size={12} /> ATTACHED DOCUMENTS
                  </div>
                </div>
              </div>
            </div>

            {/* Document Header Note */}
            <div style={{ padding: '14px 0 10px 0', borderBottom: '1px solid #e2e8f0', marginBottom: '18px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a', margin: '0 0 4px 0' }}>
                Supplier Commercial Quotation & Specification Attachments
              </h2>
              <p style={{ fontSize: '12px', color: '#64748b', margin: 0 }}>
                The following formal documents were submitted by <strong>{quote.VendorName}</strong> for quotation <strong>#{quote.VendorQuotationNo || quote.OfferReference}</strong> ({quote.ProductName}).
              </p>
            </div>

            {/* Attached Files List & Embedded Preview */}
            {attachments.map((att, idx) => (
              <div key={idx} style={{ marginBottom: '22px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '6px', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                      <FileText size={18} />
                    </div>
                    <div>
                      <strong style={{ fontSize: '13.5px', color: '#0f172a', display: 'block' }}>
                        {att.category || 'Vendor Quotation Document'} #{idx + 1}
                      </strong>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        {att.name} • {att.size || 'Verified document'}
                      </span>
                    </div>
                  </div>
                  {att.data && (
                    <a
                      href={att.data}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={att.name}
                      className="sov-btn sov-btn-secondary no-print"
                      style={{ fontSize: '12px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}
                    >
                      <ExternalLink size={13} /> Open / Download
                    </a>
                  )}
                </div>

                {/* Embedded PDF / Image / Document View */}
                {att.data ? (
                  <div style={{ marginTop: '14px' }}>
                    {att.type?.includes('pdf') || att.name?.toLowerCase().endsWith('.pdf') ? (
                      <iframe
                        src={att.data}
                        title={att.name}
                        width="100%"
                        height="750px"
                        style={{ border: '1px solid #cbd5e1', borderRadius: '6px', background: '#f8fafc' }}
                      />
                    ) : att.type?.includes('image') || /\.(jpg|jpeg|png|webp)$/i.test(att.name) ? (
                      <img
                        src={att.data}
                        alt={att.name}
                        style={{ maxWidth: '100%', maxHeight: '750px', objectFit: 'contain', borderRadius: '6px', display: 'block', margin: '0 auto' }}
                      />
                    ) : (
                      <div style={{ padding: '16px', textAlign: 'center', background: '#f8fafc', borderRadius: '6px' }}>
                        <p style={{ margin: '0 0 10px', fontSize: '13px', color: '#475569' }}>
                          Document attached: <b>{att.name}</b>
                        </p>
                        <a href={att.data} download={att.name} className="sov-btn sov-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}>
                          <FileText size={14} /> Download Document
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ marginTop: '10px', padding: '10px 12px', background: '#f8fafc', borderRadius: '6px', fontSize: '12px', color: '#64748b' }}>
                    Verified document metadata on official record. Reference: <b>{quote.OfferReference}</b>.
                  </div>
                )}
              </div>
            ))}
          </article>
        )}
      </main>
    </div>
  );
}

