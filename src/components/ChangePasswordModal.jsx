import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  X,
} from "lucide-react";
import { clearAdminSession, getAuthHeaders } from "../AdminAuthGuard";
import "./ChangePasswordModal.css";

function PasswordInputField({ id, label, value, onChange, autoComplete, hint }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="adm-cp-field">
      <label className="adm-cp-label" htmlFor={id}>
        {label}
      </label>
      <div className="adm-cp-input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className="adm-cp-input"
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          className="adm-cp-eye"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {visible ? (
            <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Eye size={16} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
      </div>
      {hint && <span className="adm-cp-hint">{hint}</span>}
    </div>
  );
}

export default function ChangePasswordModal({ isOpen, onClose }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (!isOpen) return undefined;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setErrorMsg("");
    setSuccessMsg("");

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (newPassword.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirm password do not match.");
      return;
    }
    if (currentPassword === newPassword) {
      setErrorMsg("New password must be different from your current password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const text = typeof res.text === "function" ? await res.text() : "";
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      } else if (typeof res.json === "function") {
        data = await res.json();
      }

      if (res.ok && data?.success) {
        setSuccessMsg(data.message || "Password changed successfully.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setErrorMsg(data?.message || `Failed to update password (HTTP ${res.status}).`);
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="adm-cp-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="adm-cp-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="adm-cp-title"
      >
        <div className="adm-cp-head">
          <div className="adm-cp-title-wrap">
            <div className="adm-cp-icon-well" aria-hidden="true">
              <KeyRound size={16} strokeWidth={1.5} />
            </div>
            <div>
              <h2 className="adm-cp-title" id="adm-cp-title">
                Change password
              </h2>
              <p className="adm-cp-sub">
                Update your administrator account password.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="adm-cp-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close change password dialog"
          >
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <form className="adm-cp-body" onSubmit={handleSubmit}>
          {errorMsg && (
            <div className="adm-cp-alert is-error" role="alert">
              <AlertCircle size={16} strokeWidth={1.5} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="adm-cp-alert is-success" role="status">
              <CheckCircle2 size={16} strokeWidth={1.5} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <PasswordInputField
            id="adm-current-password"
            label="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
          />

          <PasswordInputField
            id="adm-new-password"
            label="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            hint="Use at least 8 characters."
          />

          <PasswordInputField
            id="adm-confirm-password"
            label="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />

          <div className="adm-cp-actions">
            <button
              type="button"
              className="adm-cp-btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              {successMsg ? "Close" : "Cancel"}
            </button>
            <button
              type="submit"
              className="adm-cp-btn-primary"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 size={15} strokeWidth={1.5} className="adm-cp-spin" aria-hidden="true" />
                  <span>Updating...</span>
                </>
              ) : (
                <span>Update password</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SidebarAccountFooter({ sidebarCollapsed, onCloseMobile }) {
  const navigate = useNavigate();
  const [changePwdOpen, setChangePwdOpen] = useState(false);

  return (
    <>
      <div className="p-2 border-t border-slate-700/60 bg-[#0A1E33] space-y-1">
        <div className="relative group">
          <button
            type="button"
            onClick={() => {
              if (onCloseMobile) onCloseMobile();
              setChangePwdOpen(true);
            }}
            className={`w-full flex items-center rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all text-sm font-medium ${
              sidebarCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5"
            }`}
            title="Change Password"
            aria-label="Change Password"
          >
            <KeyRound className="w-4 h-4 flex-shrink-0" />
            {!sidebarCollapsed && <span>Change Password</span>}
          </button>
          {sidebarCollapsed && (
            <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 hidden lg:flex items-center z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              <div className="bg-[#0A1E33] text-white text-xs font-semibold px-2.5 py-1.5 rounded shadow-lg border border-slate-700 whitespace-nowrap">
                Change Password
              </div>
            </div>
          )}
        </div>

        <div className="relative group">
          <button
            type="button"
            onClick={() => {
              if (onCloseMobile) onCloseMobile();
              clearAdminSession(navigate);
            }}
            className={`w-full flex items-center rounded-md text-red-300 hover:bg-red-500/20 hover:text-white transition-all text-sm font-medium ${
              sidebarCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5"
            }`}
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

      <ChangePasswordModal
        isOpen={changePwdOpen}
        onClose={() => setChangePwdOpen(false)}
      />
    </>
  );
}
