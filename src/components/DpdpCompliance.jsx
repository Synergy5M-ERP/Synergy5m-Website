import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, FileText, UserCheck, X, ArrowLeft, Send } from 'lucide-react';
import './DpdpCompliance.css';

const DPDP_REQUEST_TYPES = [
  'Access My Data',
  'Correct / Update Data',
  'Erase / Delete Data',
  'Withdraw Consent',
  'Grievance Redressal',
  'Nominate Representative'
];

/**
 * Reusable itemized DPDP Act 2023 notice and affirmative consent checkbox for public forms.
 */
export function DpdpConsentField({
  purpose = 'processing your enquiry and contacting you regarding Synergy5M services',
  checked,
  onChange,
  onOpenLegal,
  compact = false,
  inputName = 'dpdpConsent'
}) {
  const handleOpen = (tab) => {
    if (typeof onOpenLegal === 'function') {
      onOpenLegal(tab);
    } else if (typeof window !== 'undefined') {
      const pathMap = {
        privacy: '/privacy-policy',
        terms: '/terms-of-use',
        rights: '/dpdp-rights'
      };
      window.open(pathMap[tab] || '/privacy-policy', '_blank', 'noopener,noreferrer');
    }
  };

  const controlledProps =
    typeof checked === 'boolean'
      ? { checked, onChange }
      : {};

  return (
    <div className={`dpdp-consent-box ${compact ? 'is-compact' : ''}`}>
      <label className="dpdp-consent-label">
        <input
          type="checkbox"
          name={inputName}
          className="dpdp-consent-checkbox"
          required
          {...controlledProps}
        />
        <span>
          I consent to Synergy5M LLP collecting and processing the details submitted in this form for{' '}
          <strong>{purpose}</strong>, as described in the{' '}
          <button type="button" className="dpdp-inline-link" onClick={() => handleOpen('privacy')}>
            Privacy Policy (DPDP Notice)
          </button>{' '}
          and{' '}
          <button type="button" className="dpdp-inline-link" onClick={() => handleOpen('terms')}>
            Terms of Use
          </button>
          . <span style={{ color: '#e11d48' }}>*</span>
        </span>
      </label>
      <div className="dpdp-consent-meta">
        Zero first-party tracking cookies are used. You can access, correct, erase, or withdraw consent anytime via our{' '}
        <button type="button" className="dpdp-inline-link" onClick={() => handleOpen('rights')}>
          DPDP Data Rights Portal
        </button>{' '}
        or <a href="mailto:info@synergy5m.com" className="dpdp-inline-link">info@synergy5m.com</a>.
      </div>
    </div>
  );
}

/**
 * Inner tabbed content shared by both the modal dialog and standalone legal routes.
 */
export function DpdpLegalContent({ activeTab, onTabChange }) {
  const [reqForm, setReqForm] = useState({
    fullName: '',
    email: '',
    companyName: '',
    phone: '',
    requestType: 'Access My Data',
    details: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/privacy-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqForm)
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({
          type: 'success',
          text: json.message || `Request logged (Ref: ${json.referenceId}).`
        });
        setReqForm({
          fullName: '',
          email: '',
          companyName: '',
          phone: '',
          requestType: 'Access My Data',
          details: ''
        });
      } else {
        setFeedback({
          type: 'error',
          text: json.message || 'Unable to submit request. Please check your details.'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: 'Network error submitting your DPDP request. You can also email info@synergy5m.com.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="dpdp-tabs-bar" role="tablist" aria-label="DPDP Legal & Data Rights">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'privacy'}
          className={`dpdp-tab-btn ${activeTab === 'privacy' ? 'active' : ''}`}
          onClick={() => onTabChange('privacy')}
        >
          <ShieldCheck size={15} /> Privacy Policy (DPDP Notice)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'terms'}
          className={`dpdp-tab-btn ${activeTab === 'terms' ? 'active' : ''}`}
          onClick={() => onTabChange('terms')}
        >
          <FileText size={15} /> Terms of Use
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rights'}
          className={`dpdp-tab-btn ${activeTab === 'rights' ? 'active' : ''}`}
          onClick={() => onTabChange('rights')}
        >
          <UserCheck size={15} /> Data Rights & Grievance
        </button>
      </div>

      <div className="dpdp-modal-body">
        {activeTab === 'privacy' && (
          <div>
            <div className="dpdp-highlight-card">
              <strong>DPDP Act, 2023 Itemized Notice — Data Fiduciary:</strong> Synergy5M LLP, 501 Fortuna Business Center,
              Opp. McDonald&apos;s, Pimple Saudagar, Pune - 411027, Maharashtra, India • Grievance / Privacy Contact:{' '}
              <a href="mailto:info@synergy5m.com" className="dpdp-inline-link">info@synergy5m.com</a> • +91 20 48646699.
            </div>

            <div className="dpdp-section">
              <h3>1. Personal Data Collected & Specified Purposes</h3>
              <p>We collect only the personal data voluntarily submitted by you for explicit business purposes:</p>
              <ul>
                <li>
                  <strong>Enquiries, Demos &amp; Trial Requests:</strong> Name, business email, mobile number, company name,
                  and requirement notes — used strictly to schedule demos, provision ERP trials, and respond to your enquiry.
                </li>
                <li>
                  <strong>Buyer / Seller Registrations &amp; Collective Buying:</strong> Authorized representative contact
                  details, GSTIN, product requirements, and supporting attachments — used to verify businesses, aggregate
                  industrial demand, and facilitate commercial quotations.
                </li>
                <li>
                  <strong>Vendor Quotations &amp; Buyer Allocations:</strong> Authorized contact details and pricing proposals
                  — processed confidentially under Synergy5M intermediary confidentiality rules (seller/buyer identities are
                  not exposed directly to one another without platform coordination).
                </li>
              </ul>
            </div>

            <div className="dpdp-section">
              <h3>2. Cookies &amp; Browser Storage Disclosure</h3>
              <ul>
                <li>
                  <strong>Zero First-Party Cookies:</strong> Synergy5M does not drop first-party advertising, analytics, or
                  behavioral tracking cookies.
                </li>
                <li>
                  <strong>Essential Local Storage (`localStorage`):</strong> Used only to preserve unsubmitted quotation/product
                  drafts, custom packaging type choices, and authenticated admin JWT sessions.
                </li>
                <li>
                  <strong>Third-Party AI Chat Widget:</strong> Pages loading the embedded Jotform AI chat assistant may create
                  third-party session state managed by Jotform when interacting with support chat.
                </li>
              </ul>
            </div>

            <div className="dpdp-section">
              <h3>3. Your Rights Under the DPDP Act, 2023</h3>
              <p>As a Data Principal, you have the right to:</p>
              <ul>
                <li>Request summary confirmation and access to personal data processed by us.</li>
                <li>Request correction, completion, or updating of inaccurate personal data.</li>
                <li>Request erasure of personal data no longer necessary for the stated business or legal purpose.</li>
                <li>Withdraw consent previously given for form communications or enquiries.</li>
                <li>Submit grievances or nominate another individual to exercise your rights.</li>
              </ul>
              <p>
                Exercise any right directly in our{' '}
                <button type="button" className="dpdp-inline-link" onClick={() => onTabChange('rights')}>
                  Data Rights &amp; Grievance Form
                </button>
                .
              </p>
            </div>

            <div className="dpdp-section">
              <h3>4. Retention &amp; Security Safeguards</h3>
              <p>
                Personal data is protected using encrypted transport, parameterized database access, role-restricted admin
                authentication, and anti-disintermediation controls. We never sell personal data to third-party data brokers.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'terms' && (
          <div>
            <div className="dpdp-section">
              <h3>1. Acceptance &amp; Platform Scope</h3>
              <p>
                By accessing Synergy5M websites, SYN ERP 10 demonstrations/trials, Business Connect, or the Collective Buying
                platform operated by <strong>Synergy5M LLP</strong>, you agree to these Terms of Use and our DPDP Privacy Notice.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>2. Accuracy of Submitted Information</h3>
              <p>
                Buyers, vendors, and prospective clients must provide accurate business, contact, GST, and quotation details
                when submitting enquiries or commercial supply offers.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>3. Commercial Intermediary &amp; Confidentiality Terms</h3>
              <p>
                For aggregated procurement and Collective Buying RFQs, Synergy5M LLP acts as the commercial facilitator.
                Counterparty identities, direct contacts, and proprietary pricing quotes shared during evaluation or negotiation
                remain confidential and may not be bypassed without Synergy5M authorization.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>4. Intellectual Property &amp; Acceptable Use</h3>
              <p>
                All Synergy5M software, UI designs, trademarks, and content remain the property of Synergy5M LLP. Users may
                not automate scraping, probe security controls, or upload malicious files.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>5. Governing Law &amp; Jurisdiction</h3>
              <p>
                These Terms are governed by the laws of India, subject to the exclusive jurisdiction of courts in Pune,
                Maharashtra.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'rights' && (
          <div>
            <div className="dpdp-highlight-card">
              Submit a request under the <strong>Digital Personal Data Protection Act, 2023</strong> to access, update, erase
              your stored records, withdraw consent, or contact our Grievance Officer (<code>info@synergy5m.com</code>).
            </div>

            {feedback && (
              <div className={`dpdp-alert ${feedback.type}`} role="status">
                {feedback.text}
              </div>
            )}

            <form className="dpdp-request-form" onSubmit={handleSubmitRequest}>
              <div className="dpdp-request-field">
                <label htmlFor="dpdp-req-name">Full Name *</label>
                <input
                  id="dpdp-req-name"
                  type="text"
                  required
                  placeholder="Your full name"
                  value={reqForm.fullName}
                  onChange={(e) => setReqForm({ ...reqForm, fullName: e.target.value })}
                />
              </div>

              <div className="dpdp-request-field">
                <label htmlFor="dpdp-req-email">Registered / Business Email *</label>
                <input
                  id="dpdp-req-email"
                  type="email"
                  required
                  placeholder="you@company.com"
                  value={reqForm.email}
                  onChange={(e) => setReqForm({ ...reqForm, email: e.target.value })}
                />
              </div>

              <div className="dpdp-request-field">
                <label htmlFor="dpdp-req-company">Company Name</label>
                <input
                  id="dpdp-req-company"
                  type="text"
                  placeholder="Optional company name"
                  value={reqForm.companyName}
                  onChange={(e) => setReqForm({ ...reqForm, companyName: e.target.value })}
                />
              </div>

              <div className="dpdp-request-field">
                <label htmlFor="dpdp-req-phone">Mobile / Phone</label>
                <input
                  id="dpdp-req-phone"
                  type="tel"
                  placeholder="Optional contact number"
                  value={reqForm.phone}
                  onChange={(e) => setReqForm({ ...reqForm, phone: e.target.value })}
                />
              </div>

              <div className="dpdp-request-field full">
                <label htmlFor="dpdp-req-type">Request / Grievance Type *</label>
                <select
                  id="dpdp-req-type"
                  value={reqForm.requestType}
                  onChange={(e) => setReqForm({ ...reqForm, requestType: e.target.value })}
                >
                  {DPDP_REQUEST_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="dpdp-request-field full">
                <label htmlFor="dpdp-req-details">Details of Request *</label>
                <textarea
                  id="dpdp-req-details"
                  rows={3}
                  required
                  placeholder="Mention the form/enquiry reference or details you want accessed, corrected, erased, or addressed..."
                  value={reqForm.details}
                  onChange={(e) => setReqForm({ ...reqForm, details: e.target.value })}
                />
              </div>

              <div className="dpdp-request-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                <button type="submit" className="dpdp-submit-btn" disabled={submitting}>
                  <Send size={15} />
                  <span>{submitting ? 'Submitting...' : 'Submit DPDP Request'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * Reusable modal wrapper for Privacy Policy, Terms of Use, and DPDP Rights form.
 */
export function DpdpLegalModal({ initialTab = 'privacy', isOpen, onClose }) {
  const [activeTab, setActiveTab] = useState(initialTab || 'privacy');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="dpdp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dpdp-modal-title"
      onClick={onClose}
    >
      <div className="dpdp-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dpdp-modal-header">
          <div className="dpdp-modal-title-wrap">
            <ShieldCheck size={22} />
            <div>
              <h2 id="dpdp-modal-title" className="dpdp-modal-title">
                Synergy5M Privacy &amp; DPDP Act Compliance
              </h2>
              <p className="dpdp-modal-subtitle">
                Digital Personal Data Protection Act, 2023 Notice, Terms &amp; Data Principal Portal
              </p>
            </div>
          </div>
          <button
            type="button"
            className="dpdp-modal-close"
            onClick={onClose}
            aria-label="Close privacy dialog"
          >
            <X size={18} />
          </button>
        </div>

        <DpdpLegalContent activeTab={activeTab} onTabChange={setActiveTab} />
      </div>
    </div>
  );
}

/**
 * Standalone route component for /privacy-policy, /terms-of-use, and /dpdp-rights.
 */
export function DpdpStandalonePage({ initialTab = 'privacy' }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="dpdp-standalone-page">
      <div className="dpdp-standalone-shell">
        <div className="dpdp-standalone-topbar">
          <button type="button" className="dpdp-back-btn" onClick={() => navigate('/')}>
            <ArrowLeft size={15} /> Back to Home
          </button>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
            Synergy5M LLP • DPDP Act, 2023
          </span>
        </div>

        <div className="dpdp-modal-dialog" style={{ maxHeight: 'none' }}>
          <div className="dpdp-modal-header">
            <div className="dpdp-modal-title-wrap">
              <ShieldCheck size={22} />
              <div>
                <h1 className="dpdp-modal-title">Synergy5M Privacy, Terms &amp; DPDP Portal</h1>
                <p className="dpdp-modal-subtitle">
                  Transparency notice &amp; Data Principal rights under India&apos;s DPDP Act, 2023
                </p>
              </div>
            </div>
          </div>

          <DpdpLegalContent activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
      </div>
    </div>
  );
}
