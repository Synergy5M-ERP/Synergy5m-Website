import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  Printer,
  XCircle,
  Building,
  Calendar,
  Layers,
  Info,
  MessageSquare,
  ExternalLink
} from 'lucide-react';
import './BuyerOfferViewPage.css';
import NotFound404Page from './components/NotFound404Page';
import { getAuthHeaders } from './AdminAuthGuard';

export default function BuyerOfferViewPage() {
  const { allocationId } = useParams();
  const [searchParams] = useSearchParams();

  const refParam = allocationId || searchParams.get('id') || searchParams.get('ref');
  const sigParam = searchParams.get('sig') || '';

  const [allocation, setAllocation] = useState(null);
  const [linkedOffers, setLinkedOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Acceptance / Negotiation / Decline Modal ({ type: 'accept' | 'negotiate' | 'decline', offer: object })
  const [responseModal, setResponseModal] = useState(null);
  const [buyerRemarks, setBuyerRemarks] = useState('');
  const [negotiatedPrice, setNegotiatedPrice] = useState('');
  const [approvedQuantityInput, setApprovedQuantityInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  // 48-Hour Countdown Timer state
  const [timeLeft, setTimeLeft] = useState({ hours: 0, minutes: 0, seconds: 0, isExpired: false });

  // Fetch allocation details
  const fetchAllocation = useCallback(async () => {
    if (!refParam) {
      setError('No allocation reference provided in URL.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const sigQuery = sigParam ? `?sig=${encodeURIComponent(sigParam)}` : '';
      const res = await fetch(`/api/buyer-allocations/view/${encodeURIComponent(refParam)}${sigQuery}`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to load allocation offer.');
      }
      setAllocation(data.data);
      setLinkedOffers(Array.isArray(data.linkedOffers) ? data.linkedOffers : []);
    } catch (err) {
      console.error('Error fetching buyer offer:', err);
      setError(err.message || 'Error loading offer details.');
    } finally {
      setLoading(false);
    }
  }, [refParam, sigParam]);

  useEffect(() => {
    fetchAllocation();
  }, [fetchAllocation]);

  // Live Countdown Timer
  useEffect(() => {
    if (!allocation || !allocation.OfferValidUntil) return;

    const targetTime = new Date(allocation.OfferValidUntil).getTime();

    const updateCountdown = () => {
      const now = new Date().getTime();
      const difference = targetTime - now;

      if (difference <= 0) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, isExpired: true });
      } else {
        const hours = Math.floor(difference / (1000 * 60 * 60));
        const minutes = Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((difference % (1000 * 60)) / 1000);
        setTimeLeft({ hours, minutes, seconds, isExpired: false });
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [allocation]);

  // Helper to open Accept / Negotiate / Decline modal for any offer (supports approving 1+ quotes)
  const openOfferActionModal = (type, targetOffer) => {
    const target = targetOffer || allocation;
    if (!target) return;
    setActionError('');
    setNegotiatedPrice(
      target.BuyerNegotiatedPrice
        ? String(target.BuyerNegotiatedPrice)
        : String(target.OfferedUnitPrice || '')
    );
    setApprovedQuantityInput(String(target.AllocatedQuantity || allocation?.AllocatedQuantity || ''));
    setBuyerRemarks(type === 'negotiate' ? (target.BuyerNegotiatedTerms || '') : '');
    setResponseModal({ type, offer: target });
  };

  // Handle Response (Accept / Negotiate / Decline)
  const handleRespond = async () => {
    if (!responseModal?.offer && !allocation) return;
    const responseType = responseModal.type;
    const targetOffer = responseModal.offer || allocation;

    if (responseType === 'negotiate' && (!negotiatedPrice || Number(negotiatedPrice) <= 0) && !buyerRemarks.trim()) {
      setActionError('Please enter a target unit price or negotiation terms before submitting.');
      return;
    }
    setActionLoading(true);
    setActionError('');
    try {
      const res = await fetch('/api/buyer-allocations/respond', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          allocationRef: targetOffer.AllocationRef,
          sig: targetOffer.sig || sigParam || undefined,
          response: responseType,
          remarks: buyerRemarks,
          negotiatedPrice: responseType === 'negotiate' ? negotiatedPrice : undefined,
          negotiatedTerms: responseType === 'negotiate' ? buyerRemarks : undefined,
          approvedQuantity: responseType === 'accept' ? approvedQuantityInput : undefined
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to submit response.');
      }

      setActionSuccess(data.message);
      setResponseModal(null);
      await fetchAllocation();
    } catch (err) {
      console.error('Response error:', err);
      setActionError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Calculations
  const calculatedLandedUnitRate = useMemo(() => {
    if (!allocation) return 0;
    const base = Number(allocation.OfferedUnitPrice || 0);
    const freightExtra = !allocation.FreightIncluded ? Number(allocation.FreightCharges || 0) : 0;
    return base + freightExtra;
  }, [allocation]);

  const poolSharePercent = useMemo(() => {
    if (!allocation || !allocation.TotalPoolDemand) return 100;
    const share = (Number(allocation.AllocatedQuantity || 0) / Number(allocation.TotalPoolDemand)) * 100;
    return Math.min(100, Math.round(share));
  }, [allocation]);

  if (loading) {
    return (
      <div className="bov-loading-wrapper">
        <div className="bov-spinner" />
        <p>Loading your allocated consortium offer...</p>
      </div>
    );
  }

  if (error || !allocation) {
    return (
      <NotFound404Page
        badgeText="404 • Offer Unavailable"
        title="We Have Nothing to Show Here"
        description={error || 'The requested buyer allocation offer could not be found, has expired, or is restricted.'}
        refChip={refParam ? `Ref: ${refParam}` : ''}
      />
    );
  }

  const isAccepted = allocation.Status === 'Accepted';
  const isDeclined = allocation.Status === 'Declined';
  const isNegRequested = allocation.Status === 'Negotiation Requested';
  const isNegAccepted = allocation.Status === 'Negotiation Accepted';
  const isRevisedOffer = allocation.NegotiationStatus === 'Revised Offer Ready';
  const currentOfferSeq = allocation.OfferSequence || 1;
  const firstOffer = linkedOffers.find((o) => (o.OfferSequence || 1) === 1 && o.AllocationRef !== allocation.AllocationRef)
    || linkedOffers.find((o) => o.AllocationRef === allocation.PreviousAllocationRef);
  const statusDisplayLabel = isNegAccepted
    ? 'Accepted for Negotiation'
    : isRevisedOffer
      ? 'Revised Quotation Ready'
      : allocation.Status;

  return (
    <div className="bov-page-container">
      {/* Top Banner Navigation (Hidden in Print) */}
      <header className="bov-top-bar no-print">
        <div className="bov-top-inner">
          <div className="bov-brand">
            <div className="bov-logo-icon">S5</div>
            <div>
              <span className="bov-brand-title">Synergy5M Consortium</span>
              <span className="bov-brand-sub">Demand Pooling & Facilitated Procurement</span>
            </div>
          </div>

          <div className="bov-top-actions">
            <button type="button" className="bov-btn-print" onClick={() => window.print()}>
              <Printer size={14} />
              <span>Print / Save PDF</span>
            </button>
            <a href="https://synergy5m.com/" className="bov-btn-home">
              Marketplace
            </a>
          </div>
        </div>
      </header>

      {/* Main Document Content */}
      <main className="bov-content-wrapper">
        {/* Success Alert Banner */}
        {actionSuccess && (
          <div className="bov-alert-success no-print">
            <CheckCircle2 size={18} />
            <span>{actionSuccess}</span>
          </div>
        )}

        <div className="bov-doc-card">
          {/* Document Header */}
          <div className="bov-doc-header">
            <div className="bov-doc-brand">
              <div className="bov-doc-logo">S5</div>
              <div>
                <h1 className="bov-company-name">Synergy5M LLP</h1>
                <p className="bov-consortium-tag">Collective Procurement Consortium • Facilitated Trade</p>
                <p className="bov-contact-line">Pune, Maharashtra, India • sales@synergy5m.com • https://synergy5m.com/</p>
              </div>
            </div>

            <div className="bov-doc-badge-group">
              <span className="bov-badge-title">
                OFFICIAL ALLOCATION OFFER {linkedOffers.length > 1 ? `· OFFER #${currentOfferSeq} OF ${linkedOffers.length}` : ''}
              </span>
              <div className="bov-alloc-ref">{allocation.AllocationRef}</div>
              <div className={`bov-status-tag ${allocation.Status.toLowerCase().replace(/\s+/g, '-')}`}>
                {isAccepted || isNegAccepted ? <CheckCircle2 size={12} /> : isNegRequested ? <MessageSquare size={12} /> : <ShieldCheck size={12} />}
                <span>Status: {statusDisplayLabel}</span>
              </div>
            </div>
          </div>

          {/* Cross-Linked Multiple Offers Banner (Visible on Screen & in PDF) */}
          {linkedOffers.length > 1 && (
            <div className="bov-linked-offers-box">
              <div className="bov-linked-offers-header">
                <div>
                  <span className="bov-linked-pill">
                    {currentOfferSeq > 1 ? `Offer #${currentOfferSeq} · Additional Supply Option` : `${linkedOffers.length} Offers Available`}
                  </span>
                  <h4 className="bov-linked-title">
                    {firstOffer
                      ? `Linked to Your 1st Offer (#${firstOffer.AllocationRef})`
                      : 'Consortium Offers for This Requirement'}
                  </h4>
                </div>
                {firstOffer && (
                  <Link
                    to={`/buyer/offer/${encodeURIComponent(firstOffer.AllocationRef)}${firstOffer.sig ? `?sig=${encodeURIComponent(firstOffer.sig)}` : ''}`}
                    className="bov-linked-first-btn no-print"
                  >
                    <ExternalLink size={12} />
                    <span>View 1st Offer (#{firstOffer.AllocationRef})</span>
                  </Link>
                )}
              </div>

              <p className="bov-linked-desc">
                {firstOffer
                  ? `You already received Offer #1 (${firstOffer.AllocationRef} at ${firstOffer.Currency === 'USD' ? '$' : '₹'}${Number(firstOffer.OfferedUnitPrice).toLocaleString('en-IN')}/${firstOffer.Uom || allocation.Uom}). We also sourced this alternate supply option (Offer #${currentOfferSeq}) for your comparison. You may approve one or more good-fit supplier options, negotiate, or decline independently (all seller identities remain strictly confidential with Synergy5M).`
                  : `Multiple verified anonymous supplier quotations have been received for ${allocation.ProductName}. You may approve one or more good-fit options, request negotiation, or decline:`}
              </p>

              <div className="bov-linked-grid">
                {linkedOffers.map((item) => {
                  const isCurrent = item.AllocationRef === allocation.AllocationRef;
                  const itemSeq = item.OfferSequence || 1;
                  const itemPrice = `${item.Currency === 'USD' ? '$' : '₹'}${Number(item.OfferedUnitPrice).toLocaleString('en-IN')}/${item.Uom || allocation.Uom}`;
                  const itemAccepted = item.Status === 'Accepted';
                  const itemDeclined = item.Status === 'Declined';
                  return (
                    <div
                      key={item.AllocationRef}
                      className={`bov-linked-item ${isCurrent ? 'current' : ''}`}
                    >
                      <div className="bov-linked-item-top">
                        <strong>Supplier Option #{itemSeq} · {item.AllocationRef}</strong>
                        <span className={`bov-linked-item-status ${(item.Status || '').toLowerCase().replace(/\s+/g, '-')}`}>
                          {item.Status === 'Negotiation Accepted' ? 'Accepted for Negotiation' : itemAccepted ? 'Approved' : item.Status}
                        </span>
                      </div>
                      <div className="bov-linked-item-meta">
                        Rate: <b>{itemPrice}</b> · Total: <b>{item.Currency === 'USD' ? '$' : '₹'}{Number(item.TotalEstimatedValue).toLocaleString('en-IN')}</b> · Lead Time: {item.DeliveryLeadTimeDays ? `${item.DeliveryLeadTimeDays} Days` : 'Standard'}
                      </div>
                      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                        {!itemAccepted && !itemDeclined && (
                          <>
                            <button
                              type="button"
                              onClick={() => openOfferActionModal('accept', item)}
                              style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                            >
                              Approve Option #{itemSeq}
                            </button>
                            <button
                              type="button"
                              onClick={() => openOfferActionModal('negotiate', item)}
                              style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fdba74', borderRadius: '5px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                            >
                              Negotiate
                            </button>
                            <button
                              type="button"
                              onClick={() => openOfferActionModal('decline', item)}
                              style={{ background: '#fff', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '5px', padding: '4px 8px', fontSize: '11px', fontWeight: '600', cursor: 'pointer' }}
                            >
                              Decline
                            </button>
                          </>
                        )}
                        {!isCurrent ? (
                          <Link
                            to={`/buyer/offer/${encodeURIComponent(item.AllocationRef)}${item.sig ? `?sig=${encodeURIComponent(item.sig)}` : ''}`}
                            className="bov-linked-switch-link"
                            style={{ marginTop: 0, marginLeft: 'auto' }}
                          >
                            View Details →
                          </Link>
                        ) : (
                          <span className="bov-linked-current-tag" style={{ marginTop: 0, marginLeft: 'auto' }}>Viewing Details</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 48-Hour Live Countdown Banner */}
          {!isAccepted && !isDeclined && (
            <div className={`bov-countdown-banner ${timeLeft.isExpired ? 'expired' : ''}`}>
              <div className="bov-countdown-left">
                <Clock size={18} />
                <div>
                  <strong>{timeLeft.isExpired ? 'Offer Validity Expired' : 'Consortium Reservation Countdown:'}</strong>
                  <span> This factory bulk rate is reserved for your account for 48 hours.</span>
                </div>
              </div>

              {!timeLeft.isExpired && (
                <div className="bov-countdown-digits">
                  <div className="bov-time-unit">
                    <span className="bov-time-val">{String(timeLeft.hours).padStart(2, '0')}</span>
                    <span className="bov-time-label">HRS</span>
                  </div>
                  <span className="bov-time-colon">:</span>
                  <div className="bov-time-unit">
                    <span className="bov-time-val">{String(timeLeft.minutes).padStart(2, '0')}</span>
                    <span className="bov-time-label">MIN</span>
                  </div>
                  <span className="bov-time-colon">:</span>
                  <div className="bov-time-unit">
                    <span className="bov-time-val">{String(timeLeft.seconds).padStart(2, '0')}</span>
                    <span className="bov-time-label">SEC</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sourcing Partner & Buyer Anonymity Notice */}
          <div className="bov-confidential-banner">
            <ShieldCheck size={16} />
            <span>
              <strong>Confidential Facilitated Consortium Model:</strong> Sourcing is fulfilled by a <strong>{allocation.SourcingPartner || 'Verified Synergy5M Consortium Partner'}</strong>. Seller identities and contacts remain strictly confidential; all negotiations, approvals, and fulfillment are coordinated solely through Synergy5M LLP.
            </span>
          </div>

          {/* Summary Metric Highlights */}
          <div className="bov-metric-grid">
            <div className="bov-metric-card">
              <span className="bov-m-label">Your Allocated Volume</span>
              <div className="bov-m-val highlight">
                {allocation.AllocatedQuantity} {allocation.Uom}
              </div>
              <span className="bov-m-sub">
                Requested: {allocation.RequestedQuantity} {allocation.Uom}
              </span>
            </div>

            <div className="bov-metric-card">
              <span className="bov-m-label">Total Consortium Pool</span>
              <div className="bov-m-val">
                {allocation.TotalPoolDemand} {allocation.Uom}
              </div>
              <span className="bov-m-sub">
                Your Share: {poolSharePercent}% of Pool
              </span>
            </div>

            <div className="bov-metric-card">
              <span className="bov-m-label">Delivered Unit Rate</span>
              <div className="bov-m-val price">
                {allocation.Currency === 'USD' ? '$' : '₹'}{Number(calculatedLandedUnitRate).toLocaleString('en-IN')}/{allocation.Uom}
              </div>
              <span className="bov-m-sub">
                All-Inclusive Consortium Rate
              </span>
            </div>

            <div className="bov-metric-card">
              <span className="bov-m-label">Total Landed Value</span>
              <div className="bov-m-val total">
                {allocation.Currency === 'USD' ? '$' : '₹'}{Number(allocation.TotalEstimatedValue).toLocaleString('en-IN')}
              </div>
              <span className="bov-m-sub">
                Includes Taxes & Transport
              </span>
            </div>
          </div>

          {/* Two-Column Specification & Party Section */}
          <div className="bov-grid-2">
            {/* Buyer Account Details */}
            <div className="bov-card-section">
              <h3 className="bov-section-heading">
                <Building size={15} />
                <span>Consortium Participant Details</span>
              </h3>
              <table className="bov-spec-table">
                <tbody>
                  <tr>
                    <td className="bov-lbl">Purchasing Company:</td>
                    <td className="bov-val font-bold">{allocation.BuyerCompanyName}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Contact Representative:</td>
                    <td className="bov-val">{allocation.BuyerContactPerson || 'Authorized Procurement'}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Delivery Plant Destination:</td>
                    <td className="bov-val font-bold">📍 {allocation.DeliveryLocation}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Sourcing Channel:</td>
                    <td className="bov-val">{allocation.Region || 'Domestic Direct'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Sourcing Specification */}
            <div className="bov-card-section">
              <h3 className="bov-section-heading">
                <Layers size={15} />
                <span>Material & Supply Scope</span>
              </h3>
              <table className="bov-spec-table">
                <tbody>
                  <tr>
                    <td className="bov-lbl">Product Name:</td>
                    <td className="bov-val font-bold">{allocation.ProductName}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Grade / Specification:</td>
                    <td className="bov-val">{allocation.Grade || 'Standard Technical Grade'}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Category:</td>
                    <td className="bov-val">{allocation.Category || 'Industrial'}</td>
                  </tr>
                  <tr>
                    <td className="bov-lbl">Sourcing Partner:</td>
                    <td className="bov-val" style={{ color: '#0e7c86', fontWeight: '700' }}>
                      {allocation.SourcingPartner || 'Verified Synergy5M Consortium Partner'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Itemized Commercial Pricing Breakdown */}
          <div className="bov-table-section">
            <h3 className="bov-section-heading">
              <span>Itemized Commercial Pricing Breakdown</span>
            </h3>
            <div className="bov-table-responsive">
              <table className="bov-price-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th style={{ textAlign: 'right' }}>Quantity</th>
                    <th style={{ textAlign: 'right' }}>Unit Rate</th>
                    <th style={{ textAlign: 'right' }}>Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>{allocation.ProductName}</strong>
                      <div className="bov-dim-text">Grade: {allocation.Grade || 'Standard'} • Price Basis: {allocation.PriceBasis || 'FOR Destination'}</div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '700' }}>
                      {allocation.AllocatedQuantity} {allocation.Uom}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      ₹{Number(allocation.OfferedUnitPrice).toLocaleString('en-IN')}/{allocation.Uom}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '700' }}>
                      ₹{Number(allocation.TotalBasicAmount).toLocaleString('en-IN')}
                    </td>
                  </tr>

                  {/* Freight row if applicable */}
                  <tr>
                    <td>
                      <strong>Freight / Transportation</strong>
                      <div className="bov-dim-text">
                        Scope: {allocation.TransportationResponsibility || 'Supplier Scope'} • {allocation.FreightIncluded ? 'Included in Base Price' : 'Extra Freight Applicable'}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>{allocation.AllocatedQuantity} {allocation.Uom}</td>
                    <td style={{ textAlign: 'right' }}>
                      {allocation.FreightIncluded ? '₹0' : `₹${allocation.FreightCharges}/${allocation.Uom}`}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {allocation.FreightIncluded ? 'Included' : `₹${(Number(allocation.FreightCharges || 0) * Number(allocation.AllocatedQuantity)).toLocaleString('en-IN')}`}
                    </td>
                  </tr>

                  {/* Taxes row */}
                  <tr>
                    <td>
                      <strong>Applicable GST ({allocation.GstRate || '18%'})</strong>
                      <div className="bov-dim-text">Direct tax invoice from supplier</div>
                    </td>
                    <td style={{ textAlign: 'right' }}>-</td>
                    <td style={{ textAlign: 'right' }}>{allocation.GstRate || '18%'}</td>
                    <td style={{ textAlign: 'right' }}>
                      ₹{Number(allocation.GstAmount).toLocaleString('en-IN')}
                    </td>
                  </tr>

                  {/* Landed Grand Total */}
                  <tr className="bov-total-row">
                    <td colSpan={3}>
                      <span className="bov-grand-title">Total Landed Commercial Value (Synergy5M Facilitated Offer):</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <span className="bov-grand-price">
                        {allocation.Currency === 'USD' ? '$' : '₹'}{Number(allocation.TotalEstimatedValue).toLocaleString('en-IN')}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Logistics & Payment Terms */}
          <div className="bov-grid-2">
            <div className="bov-card-section">
              <h3 className="bov-section-heading">
                <Calendar size={15} />
                <span>Logistics & Delivery Schedule</span>
              </h3>
              <ul className="bov-terms-list">
                <li>
                  <strong>Turnaround / Lead Time:</strong> {allocation.DeliveryLeadTimeDays ? `${allocation.DeliveryLeadTimeDays} Days` : '7-14 Days'} from PO issuance.
                </li>
                {allocation.ExpectedDispatchDate && (
                  <li>
                    <strong>Expected Dispatch Window:</strong> {new Date(allocation.ExpectedDispatchDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </li>
                )}
                {allocation.ExpectedDeliveryDate && (
                  <li>
                    <strong>Expected Delivery Arrival:</strong> {new Date(allocation.ExpectedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </li>
                )}
                <li>
                  <strong>Consignment Logistics:</strong> Dispatched directly to buyer's destination plant: <b>{allocation.DeliveryLocation}</b>.
                </li>
              </ul>
            </div>

            <div className="bov-card-section">
              <h3 className="bov-section-heading">
                <Info size={15} />
                <span>Commercial Settlement Terms</span>
              </h3>
              <ul className="bov-terms-list">
                <li>
                  <strong>Payment Structure:</strong> {allocation.SupplierPaymentTerms || 'Standard Commercial Terms'}.
                </li>
                <li>
                  <strong>Advance Deposit:</strong> {allocation.AdvancePaymentPercentage || 0}% payable upon PO confirmation via Synergy5M settlement instructions.
                </li>
                <li>
                  <strong>Credit Period:</strong> {allocation.CreditPeriodDays ? `${allocation.CreditPeriodDays} Days` : 'Against Delivery / BL'}.
                </li>
                <li>
                  <strong>GST Tax Invoicing:</strong> Compliant GST tax invoice issued to {allocation.BuyerCompanyName} under Synergy5M facilitated trade terms.
                </li>
              </ul>
            </div>
          </div>

          {/* Print-Visible Decision, Negotiation & Sign-Off Record (Included in PDF) */}
          <div className="bov-pdf-decision-box">
            <div className="bov-pdf-decision-header">
              <h3 className="bov-section-heading" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
                <MessageSquare size={15} />
                <span>Buyer Response, Negotiation &amp; Decision Summary</span>
              </h3>
              <span className={`bov-status-tag ${allocation.Status.toLowerCase().replace(/\s+/g, '-')}`}>
                {statusDisplayLabel}
              </span>
            </div>

            <div className="bov-pdf-decision-grid">
              {/* 1. Accept Option */}
              <div className={`bov-pdf-track ${isAccepted ? 'active-accept' : ''}`}>
                <div className="bov-pdf-track-title">
                  {isAccepted ? '☑' : '☐'} 1. Accept Allocation Offer
                </div>
                <div className="bov-pdf-track-body">
                  {isAccepted ? (
                    <>
                      <strong>Confirmed by Buyer</strong> ({allocation.BuyerAcceptedAt ? new Date(allocation.BuyerAcceptedAt).toLocaleDateString('en-IN') : 'Recorded'}).
                      {allocation.BuyerRemarks && <div className="bov-pdf-note">Notes: {allocation.BuyerRemarks}</div>}
                    </>
                  ) : (
                    <span>Confirm allocated quantity ({allocation.AllocatedQuantity} {allocation.Uom}) at ₹{Number(calculatedLandedUnitRate).toLocaleString('en-IN')}/{allocation.Uom} and proceed to issue PO.</span>
                  )}
                </div>
              </div>

              {/* 2. Negotiate / Accept for Negotiation */}
              <div className={`bov-pdf-track ${isNegRequested || isNegAccepted ? 'active-negotiate' : ''}`}>
                <div className="bov-pdf-track-title">
                  {isNegRequested || isNegAccepted ? '☑' : '☐'} 2. Negotiation / Accept for Negotiation
                </div>
                <div className="bov-pdf-track-body">
                  {isNegRequested || isNegAccepted || allocation.BuyerNegotiatedPrice || allocation.BuyerNegotiatedTerms ? (
                    <>
                      <div>
                        <strong>Negotiation Status:</strong> {isNegAccepted ? 'Accepted for Negotiation' : allocation.NegotiationStatus || 'Negotiation Requested'}
                      </div>
                      {allocation.BuyerNegotiatedPrice && (
                        <div>
                          <strong>Buyer Target Rate:</strong> {allocation.Currency === 'USD' ? '$' : '₹'}{Number(allocation.BuyerNegotiatedPrice).toLocaleString('en-IN')}/{allocation.Uom}
                        </div>
                      )}
                      {(allocation.BuyerNegotiatedTerms || allocation.BuyerRemarks) && (
                        <div className="bov-pdf-note">
                          <strong>Buyer Proposal:</strong> {allocation.BuyerNegotiatedTerms || allocation.BuyerRemarks}
                        </div>
                      )}
                      {allocation.AdminNegotiationResponse && (
                        <div className="bov-pdf-note approved">
                          <strong>Consortium Decision:</strong> {allocation.AdminNegotiationResponse}
                        </div>
                      )}
                    </>
                  ) : (
                    <span>Buyer may submit a counter-rate or credit/delivery negotiation request. Once approved by sourcing desk, status updates to <b>Accepted for Negotiation</b>.</span>
                  )}
                </div>
              </div>

              {/* 3. Decline Option */}
              <div className={`bov-pdf-track ${isDeclined ? 'active-decline' : ''}`}>
                <div className="bov-pdf-track-title">
                  {isDeclined ? '☑' : '☐'} 3. Decline Offer
                </div>
                <div className="bov-pdf-track-body">
                  {isDeclined ? (
                    <>
                      <strong>Offer Declined by Buyer.</strong>
                      {allocation.BuyerRemarks && <div className="bov-pdf-note">Reason: {allocation.BuyerRemarks}</div>}
                    </>
                  ) : (
                    <span>Opt out of this supply option and release reserved volume back to the consortium pool.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="bov-pdf-portal-ref">
              Digital Action Link (Accept / Negotiate / Decline):{' '}
              <span>{`https://synergy5m.com/buyer/offer/${allocation.AllocationRef}`}</span>
              {firstOffer && (
                <>
                  {' '}• Linked 1st Offer Ref: <span>{firstOffer.AllocationRef}</span>
                </>
              )}
            </div>
          </div>

          {/* Action Bar (Hidden in Print) */}
          <div className="bov-action-bar no-print">
            {isAccepted ? (
              <div className="bov-status-confirmed-box">
                <CheckCircle2 size={22} className="text-emerald-600" />
                <div>
                  <h4>Offer Accepted by Buyer</h4>
                  <p>
                    Thank you! Your allocation acceptance was recorded on {allocation.BuyerAcceptedAt ? new Date(allocation.BuyerAcceptedAt).toLocaleDateString('en-IN') : 'recently'}. Please proceed to issue your company Purchase Order (PO).
                  </p>
                </div>
              </div>
            ) : isDeclined ? (
              <div className="bov-status-declined-box">
                <XCircle size={22} className="text-rose-600" />
                <div>
                  <h4>Offer Declined</h4>
                  <p>You have opted out of this consortium allocation round.{firstOffer ? ` You can still review Offer #1 (${firstOffer.AllocationRef}) above.` : ''}</p>
                </div>
              </div>
            ) : (
              <div>
                {isNegRequested && (
                  <div className="bov-status-negotiation-box" style={{ marginBottom: '14px' }}>
                    <MessageSquare size={20} />
                    <div>
                      <h4>Negotiation Request Submitted (Pending Review)</h4>
                      <p>
                        Your proposal{allocation.BuyerNegotiatedPrice ? ` (Target Rate: ₹${Number(allocation.BuyerNegotiatedPrice).toLocaleString('en-IN')}/${allocation.Uom})` : ''} has been sent to Synergy5M Sourcing Desk. You may still accept the current offer or update your negotiation below.
                      </p>
                    </div>
                  </div>
                )}

                {isNegAccepted && (
                  <div className="bov-status-confirmed-box" style={{ marginBottom: '14px' }}>
                    <CheckCircle2 size={20} className="text-emerald-600" />
                    <div>
                      <h4>Accepted for Negotiation — Updated Commercials Ready</h4>
                      <p>
                        {allocation.AdminNegotiationResponse || 'Your negotiation request has been accepted! Please review the updated pricing above and confirm acceptance to lock in your allocation.'}
                      </p>
                    </div>
                  </div>
                )}

                {isRevisedOffer && !isNegAccepted && (
                  <div className="bov-status-confirmed-box" style={{ marginBottom: '14px', background: '#f0fdfa', borderColor: '#99f6e4' }}>
                    <CheckCircle2 size={20} style={{ color: '#0e7c86' }} />
                    <div>
                      <h4 style={{ color: '#0f766e' }}>Revised Quotation Received — Please Verify &amp; Confirm</h4>
                      <p style={{ color: '#115e59' }}>
                        {allocation.AdminNegotiationResponse || 'The supplier has submitted a revised quotation in response to your negotiation. Please verify the updated pricing above and Approve, Negotiate further, or Decline.'}
                      </p>
                    </div>
                  </div>
                )}

                <div className="bov-cta-group">
                  <button
                    type="button"
                    className="bov-btn-decline"
                    onClick={() => openOfferActionModal('decline', allocation)}
                  >
                    <XCircle size={15} />
                    <span>Decline Offer</span>
                  </button>

                  <button
                    type="button"
                    className="bov-btn-negotiate"
                    onClick={() => openOfferActionModal('negotiate', allocation)}
                  >
                    <MessageSquare size={15} />
                    <span>{isNegRequested ? 'Update Negotiation' : 'Request Negotiation'}</span>
                  </button>

                  <button
                    type="button"
                    className="bov-btn-accept"
                    onClick={() => openOfferActionModal('accept', allocation)}
                  >
                    <CheckCircle2 size={16} />
                    <span>Accept Allocation &amp; Confirm Order</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer Note */}
          <div className="bov-doc-footer">
            <p>
              Synergy5M LLP acts as the exclusive procurement &amp; demand aggregation facilitator. Seller identities remain confidential and all negotiations, approvals, and coordination occur solely through Synergy5M LLP.
            </p>
            <p className="bov-footer-url">https://synergy5m.com/</p>
          </div>
        </div>
      </main>

      {/* Confirmation Modal */}
      {responseModal && (() => {
        const modalType = responseModal.type;
        const modalOffer = responseModal.offer || allocation;
        const modalUom = modalOffer.Uom || allocation.Uom;
        const modalUnitRate = modalOffer.AllocationRef === allocation.AllocationRef
          ? calculatedLandedUnitRate
          : Number(modalOffer.OfferedUnitPrice || 0) + (!modalOffer.FreightIncluded ? Number(modalOffer.FreightCharges || 0) : 0);

        return (
          <div className="bov-modal-backdrop" onClick={() => !actionLoading && setResponseModal(null)}>
            <div className="bov-modal-card" onClick={e => e.stopPropagation()}>
              <div className={`bov-modal-header ${modalType}`}>
                <h3>
                  {modalType === 'accept'
                    ? `Approve Supplier Option #${modalOffer.OfferSequence || 1}`
                    : modalType === 'negotiate'
                      ? `Request Negotiation · Option #${modalOffer.OfferSequence || 1}`
                      : `Decline Supplier Option #${modalOffer.OfferSequence || 1}`}
                </h3>
              </div>

              <div className="bov-modal-body">
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', borderRadius: '8px', padding: '10px 12px', fontSize: '12.5px', fontWeight: '600', marginBottom: '12px' }}>
                    {actionError}
                  </div>
                )}
                {modalType === 'accept' ? (
                  <>
                    <p>
                      You are approving <strong>Supplier Option #{modalOffer.OfferSequence || 1}</strong> ({modalOffer.AllocationRef}) for <strong>{allocation.ProductName}</strong> at <strong>₹{Number(modalUnitRate).toLocaleString('en-IN')}/{modalUom}</strong>.
                    </p>
                    <div style={{ marginTop: '10px' }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                        Order Quantity to Approve ({modalUom}):
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={approvedQuantityInput}
                        onChange={e => setApprovedQuantityInput(e.target.value)}
                        className="bov-input"
                      />
                    </div>
                    <p style={{ fontSize: '12px', color: '#0f766e', marginTop: '6px' }}>
                      Note: You can approve one or more good-fit supplier options. All coordination is mediated confidentially through Synergy5M LLP.
                    </p>
                  </>
                ) : modalType === 'negotiate' ? (
                  <>
                    <p>
                      Propose a target unit rate or commercial terms adjustment for <strong>Supplier Option #{modalOffer.OfferSequence || 1}</strong> of <strong>{allocation.ProductName}</strong> (Current Rate: <strong>₹{Number(modalOffer.OfferedUnitPrice).toLocaleString('en-IN')}/{modalUom}</strong>).
                    </p>
                    <div style={{ marginTop: '12px' }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                        Proposed Target Unit Rate ({modalOffer.Currency === 'USD' ? '$' : '₹'} / {modalUom}):
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={negotiatedPrice}
                        onChange={e => setNegotiatedPrice(e.target.value)}
                        placeholder={`e.g. ${Math.round(Number(modalOffer.OfferedUnitPrice || 0) * 0.95)}`}
                        className="bov-input"
                      />
                    </div>
                  </>
                ) : (
                  <p>
                    Are you sure you want to decline <strong>Supplier Option #{modalOffer.OfferSequence || 1}</strong>? Other supplier options remain open for your review.
                  </p>
                )}

                <div style={{ marginTop: '14px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                    {modalType === 'accept'
                      ? 'Delivery Notes / Plant Instructions (Optional):'
                      : modalType === 'negotiate'
                        ? 'Negotiation Terms / Remarks (Price, Credit Period, or Delivery Schedule):'
                        : 'Reason for Declining (Optional):'}
                  </label>
                  <textarea
                    rows={3}
                    value={buyerRemarks}
                    onChange={e => setBuyerRemarks(e.target.value)}
                    placeholder={
                      modalType === 'accept'
                        ? 'e.g. Please arrange delivery between 9 AM and 5 PM at Gate No. 2.'
                        : modalType === 'negotiate'
                          ? 'e.g. Ready to issue immediate PO if rate is matched or 45-day credit terms can be extended.'
                          : 'e.g. Requirement delayed or sourced via another option.'
                    }
                    className="bov-textarea"
                  />
                </div>
              </div>

              <div className="bov-modal-footer">
                <button
                  type="button"
                  className="bov-btn-modal-cancel"
                  disabled={actionLoading}
                  onClick={() => setResponseModal(null)}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className={
                    modalType === 'accept'
                      ? 'bov-btn-modal-confirm'
                      : modalType === 'negotiate'
                        ? 'bov-btn-modal-negotiate'
                        : 'bov-btn-modal-decline'
                  }
                  disabled={actionLoading}
                  onClick={handleRespond}
                >
                  {actionLoading
                    ? 'Submitting...'
                    : modalType === 'accept'
                      ? 'Confirm & Approve Option'
                      : modalType === 'negotiate'
                        ? 'Send Negotiation Request'
                        : 'Confirm Decline'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
