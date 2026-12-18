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
          By submitting this form, I provide my free, specific, informed, and unambiguous consent to{' '}
          <strong>Synergy5M LLP</strong> collecting and processing my personal data for{' '}
          <strong>{purpose}</strong> in accordance with the{' '}
          <button type="button" className="dpdp-inline-link" onClick={() => handleOpen('privacy')}>
            Privacy Policy (DPDP Notice)
          </button>{' '}
          &amp; Personal Data Consent Declaration (DPDP Act, 2023 &amp; DPDP Rules, 2025) and{' '}
          <button type="button" className="dpdp-inline-link" onClick={() => handleOpen('terms')}>
            Terms of Use
          </button>
          . <span style={{ color: '#e11d48' }}>*</span>
        </span>
      </label>
      <div className="dpdp-consent-meta">
        Zero first-party tracking cookies are used. You can access, correct, erase, nominate, or withdraw consent anytime via our{' '}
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
              <div>
                <strong>Privacy Notice &amp; Personal Data Consent Declaration</strong> —{' '}
                <em>DPDP Act, 2023 Itemized Notice (in accordance with the Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025)</em>
              </div>
              <div style={{ marginTop: '6px' }}>
                <strong>Data Fiduciary:</strong> Synergy5M LLP, 501 Fortuna Business Center, Opp. McDonald&apos;s, Pimple Saudagar, Pune – 411027, Maharashtra, India.
              </div>
              <div>
                <strong>Privacy &amp; Grievance Contact:</strong> Email:{' '}
                <a href="mailto:info@synergy5m.com" className="dpdp-inline-link">info@synergy5m.com</a> • Telephone:{' '}
                <a href="tel:+912048646699" className="dpdp-inline-link">+91 20 48646699</a> • Website:{' '}
                <a href="https://synergy5m.com" target="_blank" rel="noopener noreferrer" className="dpdp-inline-link">https://synergy5m.com</a>
              </div>
            </div>

            <div className="dpdp-section">
              <h3>1. Personal Data Collected</h3>
              <p>
                Synergy5M LLP collects personal data voluntarily provided by individuals through its website, registration forms, business enquiries, quotations, and commercial interactions. Depending on the nature of the interaction, the information may include:
              </p>
              <ul>
                <li>
                  <strong>Identity &amp; Contact Information:</strong> Name, designation, business email address, mobile number, and business contact details.
                </li>
                <li>
                  <strong>Business Information:</strong> Company name, business address, GSTIN, business registration details, and authorised representative information.
                </li>
                <li>
                  <strong>Commercial Information:</strong> Product specifications, purchase requirements, sales enquiries, quotations, pricing proposals, and transaction-related correspondence.
                </li>
                <li>
                  <strong>Supporting Information:</strong> Documents and attachments voluntarily submitted in connection with vendor registration, buyer registration, business verification, or commercial transactions.
                </li>
                <li>
                  <strong>Technical Information:</strong> Authentication information, session data, and necessary browser storage information associated with the use of our digital platform.
                </li>
              </ul>
              <p>We endeavour to collect only information reasonably necessary for the stated purposes.</p>
            </div>

            <div className="dpdp-section">
              <h3>2. Specified Purposes of Data Processing</h3>
              <p>Personal data may be processed for the following specific purposes:</p>
              <div className="dpdp-purpose-grid">
                <div className="dpdp-purpose-card">
                  <h4>A. Business Enquiries, Demonstrations &amp; ERP Trials</h4>
                  <ul>
                    <li>Responding to enquiries and requests for information.</li>
                    <li>Scheduling product demonstrations and ERP trials.</li>
                    <li>Providing requested business and technical assistance.</li>
                    <li>Communicating regarding the requested products and services.</li>
                  </ul>
                </div>

                <div className="dpdp-purpose-card">
                  <h4>B. Buyer &amp; Seller Registration</h4>
                  <ul>
                    <li>Verifying business credentials and authorised representatives.</li>
                    <li>Managing buyer and seller registrations.</li>
                    <li>Facilitating commercial enquiries and business communications.</li>
                    <li>Maintaining business relationship and registration records.</li>
                  </ul>
                </div>

                <div className="dpdp-purpose-card">
                  <h4>C. Collective Buying &amp; Buyer-Seller Facilitation</h4>
                  <ul>
                    <li>Aggregating purchase requirements from registered buyers.</li>
                    <li>Sharing relevant product specifications and aggregated demand with potential suppliers.</li>
                    <li>Obtaining and communicating commercial quotations.</li>
                    <li>Facilitating buyer-seller coordination, commercial negotiations, and order allocation.</li>
                  </ul>
                </div>

                <div className="dpdp-purpose-card">
                  <h4>D. Vendor Quotations &amp; Commercial Transactions</h4>
                  <ul>
                    <li>Receiving and processing vendor quotations.</li>
                    <li>Evaluating commercial offers.</li>
                    <li>Facilitating buyer-seller communication and transaction coordination.</li>
                    <li>Maintaining relevant quotation and transaction records.</li>
                  </ul>
                </div>
              </div>

              <div className="dpdp-purpose-card" style={{ marginTop: '10px' }}>
                <h4>E. Platform Administration &amp; Security</h4>
                <ul>
                  <li>User authentication and access management, preventing unauthorised access and misuse.</li>
                  <li>Maintaining system integrity, operational security, and compliance with applicable legal and regulatory requirements.</li>
                </ul>
              </div>
            </div>

            <div className="dpdp-section">
              <h3>3. Disclosure &amp; Sharing of Personal Data</h3>
              <p>
                Synergy5M LLP does not sell personal data to third-party data brokers. Personal data may be shared with relevant parties only where reasonably necessary for the specified purposes, including:
              </p>
              <ul>
                <li>Authorised buyers, sellers, and commercial participants involved in a requested business transaction.</li>
                <li>Technology, cloud hosting, communication, and IT service providers processing information on our behalf.</li>
                <li>Professional advisers and government or regulatory authorities where legally required.</li>
              </ul>
              <p>
                Commercial information and business identities are handled in accordance with our intermediary confidentiality practices. Buyer and seller identities are not disclosed directly to one another except where authorised, necessary for the requested transaction, or otherwise legally required.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>4. Cookies, Browser Storage &amp; Third-Party Services</h3>
              <ul>
                <li>
                  <strong>Zero First-Party Cookies:</strong> Our digital platform uses essential browser storage and session-management technologies for operational purposes. We do not intentionally use first-party advertising or behavioural tracking cookies.
                </li>
                <li>
                  <strong>Essential Local Storage (`localStorage`):</strong> Local browser storage may be used for temporary quotation/product drafts, user preferences, and authentication/session management.
                </li>
                <li>
                  <strong>Embedded Third-Party Services:</strong> Embedded third-party services, including Jotform AI Chat, and third-party hosting/technology providers may process technical or session information necessary to operate and secure the platform in accordance with their respective privacy policies.
                </li>
              </ul>
            </div>

            <div className="dpdp-section">
              <h3>5. Data Retention</h3>
              <p>
                Personal data will be retained only for the period necessary to fulfil the specified purposes, maintain legitimate business records, and meet applicable statutory, contractual, and regulatory obligations. When personal data is no longer required and no legal retention obligation applies, it will be securely erased or anonymised in accordance with our retention and deletion procedures.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>6. Data Security</h3>
              <p>Synergy5M LLP implements reasonable technical and organisational safeguards to protect personal data against unauthorised access, disclosure, alteration, loss, or misuse, including as applicable:</p>
              <ul>
                <li>Encrypted data transmission and controlled database access.</li>
                <li>Role-based access restrictions, secure authentication, and session management.</li>
                <li>Monitoring, security controls, and appropriate confidentiality and data protection obligations for service providers.</li>
              </ul>
            </div>

            <div className="dpdp-section">
              <h3>7. Rights of Data Principals</h3>
              <p>Subject to applicable law, individuals whose personal data is processed by Synergy5M LLP may exercise the following rights:</p>
              <ul>
                <li>Obtain information about their personal data and its processing.</li>
                <li>Request correction, completion, or updating of inaccurate or incomplete information.</li>
                <li>Request erasure of personal data, subject to applicable legal and statutory retention requirements.</li>
                <li>Withdraw previously granted consent and seek grievance redressal from Synergy5M LLP.</li>
                <li>Nominate another individual to exercise their rights in accordance with applicable law.</li>
                <li>Make a complaint to the <strong>Data Protection Board of India</strong> in accordance with the applicable procedure.</li>
              </ul>
            </div>

            <div className="dpdp-section">
              <h3>8. Consent Withdrawal &amp; Grievance Redressal</h3>
              <p>
                Individuals may withdraw their consent or exercise their applicable rights through our designated{' '}
                <button type="button" className="dpdp-inline-link" onClick={() => onTabChange('rights')}>
                  Data Rights &amp; Grievance Form
                </button>{' '}
                (<a href="/dpdp-rights" className="dpdp-inline-link">https://synergy5m.com/dpdp-rights</a>), or contact us at{' '}
                <a href="mailto:info@synergy5m.com" className="dpdp-inline-link">info@synergy5m.com</a> /{' '}
                <a href="tel:+912048646699" className="dpdp-inline-link">+91 20 48646699</a>.
              </p>
              <p>
                Withdrawal of consent will not affect the lawfulness of processing undertaken before such withdrawal. It may, however, affect our ability to continue providing services dependent on the withdrawn consent.
              </p>
            </div>

            <div className="dpdp-section">
              <h3>9. Privacy Notice Updates</h3>
              <p>
                Synergy5M LLP may periodically update this Privacy Notice to reflect changes in applicable laws, business processes, technology, or data protection practices. The latest version is published on our website.
              </p>
            </div>

            <div className="dpdp-declaration-card">
              <h3>Personal Data Consent Declaration</h3>
              <p style={{ margin: '0 0 6px', fontSize: '13px', color: '#475569' }}>
                When submitting any Synergy5M LLP form, the Data Principal / Authorised Representative affirms:
              </p>
              <ul style={{ margin: '0 0 0 18px', padding: 0, fontSize: '13px', color: '#1e293b' }}>
                <li>I have read and understood the Synergy5M LLP Privacy Notice.</li>
                <li>I understand the categories of personal data collected and the specific purposes for which my personal data may be processed.</li>
                <li>I understand that relevant information may be shared with authorised business participants and service providers as explained in the Privacy Notice.</li>
                <li>I understand my rights, including my right to withdraw consent and seek grievance redressal.</li>
                <li>
                  I hereby provide my free, specific, informed, and unambiguous consent, through affirmative checkbox action, to Synergy5M LLP for processing my personal data for the purposes described in this Privacy Notice.
                </li>
              </ul>
              <div className="dpdp-decl-fields">
                <div className="dpdp-decl-field">
                  <strong>Name of Authorised Representative</strong>
                  Recorded per digital form submission
                </div>
                <div className="dpdp-decl-field">
                  <strong>Company Name &amp; Designation</strong>
                  Verified from submitted business profile
                </div>
                <div className="dpdp-decl-field">
                  <strong>Consent Status</strong>
                  Explicit Opt-In Checkbox Required
                </div>
                <div className="dpdp-decl-field">
                  <strong>Date &amp; Audit Timestamp</strong>
                  UTC Timestamp Logged on Submission
                </div>
              </div>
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
                Digital Personal Data Protection Act, 2023 &amp; DPDP Rules, 2025 Notice, Consent Declaration &amp; Data Principal Portal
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
                  Transparency notice, Consent Declaration &amp; Data Principal rights under the DPDP Act, 2023 and DPDP Rules, 2025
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
