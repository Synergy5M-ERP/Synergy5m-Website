import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import "./AdminLogin2FA.css";

const OTP_LENGTH = 6;

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

async function readJsonSafe(res) {
  if (typeof res.text === "function") {
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (typeof res.json === "function") {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return null;
}

export default function AdminLogin2FA({ onAuthenticated }) {
  const [step, setStep] = useState("credentials"); // "credentials" | "otp" | "forgot-request" | "forgot-reset"
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [resetIdentifier, setResetIdentifier] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [challengeToken, setChallengeToken] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otpDigits, setOtpDigits] = useState(Array(OTP_LENGTH).fill(""));
  const [expiresIn, setExpiresIn] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const otpInputRefs = useRef([]);
  const isOtpStep = step === "otp" || step === "forgot-reset";

  useEffect(() => {
    if (!isOtpStep || expiresIn <= 0) return undefined;
    const timer = setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOtpStep, expiresIn]);

  useEffect(() => {
    if (!isOtpStep || resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOtpStep, resendCooldown]);

  useEffect(() => {
    if (isOtpStep) {
      const firstCell = otpInputRefs.current[0];
      if (firstCell && typeof firstCell.focus === "function") {
        firstCell.focus();
      }
    }
  }, [isOtpStep]);

  const handleCredentialsSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });
      const data = await readJsonSafe(res);
      if (!data) {
        setErrorMsg(
          `Backend server did not return a valid JSON response (HTTP ${res.status}). Ensure the Node server on port 8080 is running.`
        );
        return;
      }

      if (res.ok && data.success && data.requiresOtp && data.challengeToken) {
        setChallengeToken(data.challengeToken);
        setMaskedEmail(data.maskedEmail || "your registered admin email");
        setExpiresIn(Number(data.expiresInSeconds) || 300);
        setResendCooldown(Number(data.resendCooldownSeconds) || 30);
        setOtpDigits(Array(OTP_LENGTH).fill(""));
        setStatusMsg(data.message || "Verification code sent to your registered admin email.");
        setStep("otp");
      } else if (res.ok && data.success && data.token) {
        if (data.adminRole && String(data.adminRole).trim().toLowerCase() !== "admin") {
          setErrorMsg("Access denied. Only admin role accounts can open the admin panel.");
          return;
        }
        onAuthenticated(data.token);
      } else {
        setErrorMsg(data.message || "Invalid credentials");
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpChange = (index, rawValue) => {
    setErrorMsg("");
    const cleaned = String(rawValue || "").replace(/\D/g, "");

    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const next = [...otpDigits];
      const chars = cleaned.slice(0, OTP_LENGTH - index).split("");
      chars.forEach((ch, offset) => {
        next[index + offset] = ch;
      });
      setOtpDigits(next);
      const targetIndex = Math.min(OTP_LENGTH - 1, index + chars.length);
      otpInputRefs.current[targetIndex]?.focus();
      return;
    }

    const digit = cleaned.slice(-1);
    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digit;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace") {
      if (!otpDigits[index] && index > 0) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const digits = pasted.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!digits) return;
    e.preventDefault();
    setErrorMsg("");
    const next = Array(OTP_LENGTH).fill("");
    digits.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setOtpDigits(next);
    const focusIdx = Math.min(OTP_LENGTH - 1, digits.length - 1);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const otpValue = otpDigits.join("");
  const isOtpComplete = otpValue.length === OTP_LENGTH;

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!isOtpComplete) {
      setErrorMsg("Enter all 6 digits of your verification code.");
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ challengeToken, otp: otpValue }),
      });
      const data = await readJsonSafe(res);
      if (!data) {
        setErrorMsg(
          `Backend server did not return a valid JSON response (HTTP ${res.status}). Ensure the Node server on port 8080 is running.`
        );
        return;
      }

      if (res.ok && data.success && data.token) {
        if (data.adminRole && String(data.adminRole).trim().toLowerCase() !== "admin") {
          setErrorMsg("Access denied. Only admin role accounts can open the admin panel.");
          return;
        }
        onAuthenticated(data.token);
        return;
      }

      setErrorMsg(data.message || "Invalid verification code");
      if (data.locked) {
        setStep("credentials");
        setChallengeToken("");
        setOtpDigits(Array(OTP_LENGTH).fill(""));
        setPassword("");
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async (endpoint) => {
    if (!challengeToken || resendCooldown > 0 || resending) return;
    setErrorMsg("");
    setStatusMsg("");
    setResending(true);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ challengeToken }),
      });
      const data = await readJsonSafe(res);
      if (!data) {
        setErrorMsg(
          `Backend server did not return a valid JSON response (HTTP ${res.status}). Ensure the Node server on port 8080 is running.`
        );
        return;
      }

      if (res.ok && data.success && data.challengeToken) {
        setChallengeToken(data.challengeToken);
        setMaskedEmail(data.maskedEmail || maskedEmail);
        setExpiresIn(Number(data.expiresInSeconds) || 300);
        setResendCooldown(Number(data.resendCooldownSeconds) || 30);
        setOtpDigits(Array(OTP_LENGTH).fill(""));
        setStatusMsg(data.message || "A new verification code has been sent.");
        otpInputRefs.current[0]?.focus();
      } else {
        if (typeof data.retryAfterSeconds === "number") {
          setResendCooldown(data.retryAfterSeconds);
        }
        setErrorMsg(data.message || "Unable to resend verification code");
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setResending(false);
    }
  };

  const handleOpenForgotPassword = () => {
    setResetIdentifier(username);
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setChallengeToken("");
    setOtpDigits(Array(OTP_LENGTH).fill(""));
    setErrorMsg("");
    setStatusMsg("");
    setStep("forgot-request");
  };

  const handleForgotRequestSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ identifier: resetIdentifier }),
      });
      const data = await readJsonSafe(res);
      if (!data) {
        setErrorMsg(
          `Backend server did not return a valid JSON response (HTTP ${res.status}). Ensure the Node server on port 8080 is running.`
        );
        return;
      }

      if (res.ok && data.success && data.challengeToken) {
        setChallengeToken(data.challengeToken);
        setMaskedEmail(data.maskedEmail || "your registered admin email");
        setExpiresIn(Number(data.expiresInSeconds) || 300);
        setResendCooldown(Number(data.resendCooldownSeconds) || 30);
        setOtpDigits(Array(OTP_LENGTH).fill(""));
        setStatusMsg(data.message || "Password reset verification code sent.");
        setStep("forgot-reset");
      } else {
        setErrorMsg(data.message || "Unable to initiate password reset");
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotResetSubmit = async (e) => {
    e.preventDefault();
    if (!isOtpComplete) {
      setErrorMsg("Enter all 6 digits of your verification code.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirm password do not match.");
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          challengeToken,
          otp: otpValue,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await readJsonSafe(res);
      if (!data) {
        setErrorMsg(
          `Backend server did not return a valid JSON response (HTTP ${res.status}). Ensure the Node server on port 8080 is running.`
        );
        return;
      }

      if (res.ok && data.success) {
        setStep("credentials");
        setUsername(data.username || resetIdentifier);
        setPassword("");
        setChallengeToken("");
        setOtpDigits(Array(OTP_LENGTH).fill(""));
        setNewPassword("");
        setConfirmPassword("");
        setStatusMsg(data.message || "Password updated. Sign in with your new password.");
      } else {
        setErrorMsg(data.message || "Unable to reset password");
        if (data.locked) {
          setStep("forgot-request");
          setChallengeToken("");
          setOtpDigits(Array(OTP_LENGTH).fill(""));
        }
      }
    } catch {
      setErrorMsg("Failed to communicate with backend server");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToCredentials = () => {
    setStep("credentials");
    setChallengeToken("");
    setOtpDigits(Array(OTP_LENGTH).fill(""));
    setNewPassword("");
    setConfirmPassword("");
    setErrorMsg("");
    setStatusMsg("");
  };

  const renderOtpBoxes = () => (
    <div className="adm2fa-field">
      <div className="adm2fa-otp-meta">
        <label className="adm2fa-label" htmlFor="otp-digit-0">
          6-digit code
        </label>
        <span className={`adm2fa-timer ${expiresIn <= 0 ? "is-expired" : ""}`}>
          {expiresIn > 0 ? `Expires in ${formatClock(expiresIn)}` : "Code expired"}
        </span>
      </div>

      <div
        className="adm2fa-otp-grid"
        role="group"
        aria-label="6-digit verification code"
        onPaste={handleOtpPaste}
      >
        {otpDigits.map((digit, idx) => (
          <input
            key={idx}
            id={`otp-digit-${idx}`}
            ref={(el) => {
              otpInputRefs.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={idx === 0 ? OTP_LENGTH : 1}
            autoComplete={idx === 0 ? "one-time-code" : "off"}
            aria-label={`Verification digit ${idx + 1} of ${OTP_LENGTH}`}
            className={`adm2fa-otp-cell ${digit ? "is-filled" : ""}`}
            value={digit}
            onChange={(e) => handleOtpChange(idx, e.target.value)}
            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="adm2fa-shell">
      <div className="adm2fa-frame">
        <aside className="adm2fa-aside" aria-label="Synergy5M Admin Information">
          <div className="adm2fa-brand-row">
            <div className="adm2fa-logo-box" aria-hidden="true">S5</div>
            <div>
              <div className="adm2fa-brand-name">Synergy5M</div>
              <div className="adm2fa-brand-sub">Admin Console</div>
            </div>
          </div>

          <div className="adm2fa-aside-copy">
            <h1 className="adm2fa-aside-title">Administrator access</h1>
            <p className="adm2fa-aside-desc">
              Review ERP trials, collective buying demand, subscription requests, and vendor communications from one protected workspace.
            </p>
          </div>

          <div className="adm2fa-aside-meta">
            <div className="adm2fa-meta-item">
              <ShieldCheck size={16} strokeWidth={1.5} className="adm2fa-meta-icon" aria-hidden="true" />
              <span>Two-factor verification required on every sign-in</span>
            </div>
            <div className="adm2fa-meta-item">
              <Mail size={16} strokeWidth={1.5} className="adm2fa-meta-icon" aria-hidden="true" />
              <span>Single-use 6-digit codes expire automatically after 5 minutes</span>
            </div>
          </div>
        </aside>

        <main className="adm2fa-main">
          <div className="adm2fa-stepper" aria-label="Authentication steps">
            <div
              className={`adm2fa-step-pill ${
                step === "credentials" || step === "forgot-request" ? "is-active" : "is-done"
              }`}
            >
              {isOtpStep ? (
                <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <span className="adm2fa-step-num">01</span>
              )}
              <span>{step.startsWith("forgot") ? "Account" : "Credentials"}</span>
            </div>
            <span className="adm2fa-step-divider" aria-hidden="true" />
            <div className={`adm2fa-step-pill ${isOtpStep ? "is-active" : ""}`}>
              <span className="adm2fa-step-num">02</span>
              <span>{step.startsWith("forgot") ? "Reset password" : "Verification"}</span>
            </div>
          </div>

          {step === "credentials" ? (
            <div className="adm2fa-panel-body" key="credentials-step">
              <div className="adm2fa-header">
                <h2 className="adm2fa-heading">Sign in to the admin panel</h2>
                <p className="adm2fa-subheading">
                  Enter your administrator username or email and password to receive a verification code.
                </p>
              </div>

              {errorMsg ? (
                <div className="adm2fa-alert is-error" role="alert">
                  <AlertCircle size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              ) : statusMsg ? (
                <div className="adm2fa-alert is-info" role="status">
                  <CheckCircle2 size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </div>
              ) : null}

              <form className="adm2fa-form" onSubmit={handleCredentialsSubmit}>
                <div className="adm2fa-field">
                  <label className="adm2fa-label" htmlFor="admin-username">
                    Username or email
                  </label>
                  <div className="adm2fa-input-wrap">
                    <input
                      id="admin-username"
                      type="text"
                      className="adm2fa-input"
                      placeholder="admin@synergy5m.com"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>

                <div className="adm2fa-field">
                  <div className="adm2fa-label-row">
                    <label className="adm2fa-label" htmlFor="admin-password">
                      Password
                    </label>
                    <button
                      type="button"
                      className="adm2fa-link-inline"
                      onClick={handleOpenForgotPassword}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="adm2fa-input-wrap">
                    <input
                      id="admin-password"
                      type={showPassword ? "text" : "password"}
                      className="adm2fa-input has-trailing"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      className="adm2fa-eye-btn"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Eye size={16} strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="adm2fa-submit-btn"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.5} className="adm2fa-spin" aria-hidden="true" />
                      <span>Sending verification code</span>
                    </>
                  ) : (
                    <>
                      <Lock size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>Continue</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : step === "otp" ? (
            <div className="adm2fa-panel-body" key="otp-step">
              <div className="adm2fa-header">
                <h2 className="adm2fa-heading">Enter verification code</h2>
                <p className="adm2fa-subheading">
                  We sent a 6-digit code to <strong>{maskedEmail}</strong>.
                </p>
              </div>

              {errorMsg ? (
                <div className="adm2fa-alert is-error" role="alert">
                  <AlertCircle size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              ) : statusMsg ? (
                <div className="adm2fa-alert is-info" role="status">
                  <Mail size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </div>
              ) : null}

              <form className="adm2fa-form" onSubmit={handleVerifyOtp}>
                {renderOtpBoxes()}

                <button
                  type="submit"
                  className="adm2fa-submit-btn"
                  disabled={submitting || !isOtpComplete || expiresIn <= 0}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.5} className="adm2fa-spin" aria-hidden="true" />
                      <span>Verifying code</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>Verify and sign in</span>
                    </>
                  )}
                </button>

                <div className="adm2fa-otp-actions">
                  <button
                    type="button"
                    className="adm2fa-text-btn"
                    onClick={handleBackToCredentials}
                    disabled={submitting}
                  >
                    <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" />
                    <span>Back to credentials</span>
                  </button>

                  <button
                    type="button"
                    className="adm2fa-text-btn"
                    onClick={() => handleResendCode("/api/admin/resend-otp")}
                    disabled={resendCooldown > 0 || resending || submitting}
                  >
                    <RefreshCw
                      size={14}
                      strokeWidth={1.5}
                      className={resending ? "adm2fa-spin" : ""}
                      aria-hidden="true"
                    />
                    <span>
                      {resending
                        ? "Sending..."
                        : resendCooldown > 0
                        ? `Resend code in ${resendCooldown}s`
                        : "Resend code"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          ) : step === "forgot-request" ? (
            <div className="adm2fa-panel-body" key="forgot-request-step">
              <div className="adm2fa-header">
                <h2 className="adm2fa-heading">Reset your password</h2>
                <p className="adm2fa-subheading">
                  Enter your administrator username or email to receive a 6-digit password reset code.
                </p>
              </div>

              {errorMsg && (
                <div className="adm2fa-alert is-error" role="alert">
                  <AlertCircle size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form className="adm2fa-form" onSubmit={handleForgotRequestSubmit}>
                <div className="adm2fa-field">
                  <label className="adm2fa-label" htmlFor="reset-identifier">
                    Username or email
                  </label>
                  <div className="adm2fa-input-wrap">
                    <input
                      id="reset-identifier"
                      type="text"
                      className="adm2fa-input"
                      placeholder="admin@synergy5m.com"
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="adm2fa-submit-btn"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.5} className="adm2fa-spin" aria-hidden="true" />
                      <span>Sending reset code</span>
                    </>
                  ) : (
                    <>
                      <Mail size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>Send reset code</span>
                    </>
                  )}
                </button>

                <div className="adm2fa-otp-actions">
                  <button
                    type="button"
                    className="adm2fa-text-btn"
                    onClick={handleBackToCredentials}
                    disabled={submitting}
                  >
                    <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" />
                    <span>Back to sign in</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="adm2fa-panel-body" key="forgot-reset-step">
              <div className="adm2fa-header">
                <h2 className="adm2fa-heading">Create a new password</h2>
                <p className="adm2fa-subheading">
                  Enter the 6-digit code sent to <strong>{maskedEmail}</strong> and choose a new password.
                </p>
              </div>

              {errorMsg ? (
                <div className="adm2fa-alert is-error" role="alert">
                  <AlertCircle size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              ) : statusMsg ? (
                <div className="adm2fa-alert is-info" role="status">
                  <Mail size={16} strokeWidth={1.5} className="adm2fa-alert-icon" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </div>
              ) : null}

              <form className="adm2fa-form" onSubmit={handleForgotResetSubmit}>
                {renderOtpBoxes()}

                <div className="adm2fa-field">
                  <label className="adm2fa-label" htmlFor="reset-new-password">
                    New password
                  </label>
                  <div className="adm2fa-input-wrap">
                    <input
                      id="reset-new-password"
                      type={showNewPassword ? "text" : "password"}
                      className="adm2fa-input has-trailing"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="adm2fa-eye-btn"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    >
                      {showNewPassword ? (
                        <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Eye size={16} strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <span className="adm2fa-field-hint">Use at least 8 characters.</span>
                </div>

                <div className="adm2fa-field">
                  <label className="adm2fa-label" htmlFor="reset-confirm-password">
                    Confirm new password
                  </label>
                  <div className="adm2fa-input-wrap">
                    <input
                      id="reset-confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      className="adm2fa-input has-trailing"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="adm2fa-eye-btn"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Eye size={16} strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="adm2fa-submit-btn"
                  disabled={submitting || !isOtpComplete || expiresIn <= 0}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.5} className="adm2fa-spin" aria-hidden="true" />
                      <span>Updating password</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>Reset password</span>
                    </>
                  )}
                </button>

                <div className="adm2fa-otp-actions">
                  <button
                    type="button"
                    className="adm2fa-text-btn"
                    onClick={handleBackToCredentials}
                    disabled={submitting}
                  >
                    <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" />
                    <span>Back to sign in</span>
                  </button>

                  <button
                    type="button"
                    className="adm2fa-text-btn"
                    onClick={() => handleResendCode("/api/admin/forgot-password/resend")}
                    disabled={resendCooldown > 0 || resending || submitting}
                  >
                    <RefreshCw
                      size={14}
                      strokeWidth={1.5}
                      className={resending ? "adm2fa-spin" : ""}
                      aria-hidden="true"
                    />
                    <span>
                      {resending
                        ? "Sending..."
                        : resendCooldown > 0
                        ? `Resend code in ${resendCooldown}s`
                        : "Resend code"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
