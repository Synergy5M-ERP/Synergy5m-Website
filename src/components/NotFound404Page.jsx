import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Home, RefreshCw, ShieldCheck } from 'lucide-react';
import './NotFound404Page.css';

/**
 * Shared animated 404 "Nothing to Show" page for missing, unauthorized, or tampered links.
 */
export default function NotFound404Page({
  badgeText = '404 • Nothing to Show',
  title = 'We Have Nothing to Show Here',
  description = 'This link may have expired, been modified, or does not have permission to view this resource.',
  refChip = '',
  onRetry = null
}) {
  const navigate = useNavigate();

  return (
    <div className="s5m-404-screen">
      <div className="s5m-404-backdrop" aria-hidden="true">
        <div className="s5m-404-grid"></div>
        <div className="s5m-404-orb s5m-404-orb-teal"></div>
        <div className="s5m-404-orb s5m-404-orb-amber"></div>
      </div>

      <main className="s5m-404-card" role="main" aria-labelledby="s5m-404-title">
        <div className="s5m-404-visual" aria-hidden="true">
          <span className="s5m-404-code">404</span>
          <div className="s5m-404-orbit"></div>
          <div className="s5m-404-halo"></div>
          <div className="s5m-404-doc-badge">
            <ShieldAlert size={36} strokeWidth={1.8} />
            <span className="s5m-404-badge-dot">!</span>
          </div>
        </div>

        <div className="s5m-404-eyebrow-row">
          <span className="s5m-404-eyebrow">{badgeText}</span>
          {refChip ? <span className="s5m-404-ref-chip">{refChip}</span> : null}
        </div>

        <h1 id="s5m-404-title" className="s5m-404-title">
          {title}
        </h1>

        <p className="s5m-404-desc">{description}</p>

        <div className="s5m-404-actions">
          {typeof onRetry === 'function' && (
            <button type="button" className="s5m-404-btn s5m-404-btn-primary" onClick={onRetry}>
              <RefreshCw size={15} />
              <span>Retry Lookup</span>
            </button>
          )}
          <button type="button" className="s5m-404-btn s5m-404-btn-ghost" onClick={() => navigate('/')}>
            <Home size={15} />
            <span>Return Home</span>
          </button>
        </div>

        <div className="s5m-404-footer">
          <ShieldCheck size={14} />
          <span>Synergy5M Collective Procurement Portal</span>
        </div>
      </main>
    </div>
  );
}
