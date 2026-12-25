import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import {
  Eye,
  Trash2,
  Search,
  X,
  Mail,
  Send,
  Building2,
  Globe2,
  Phone,
  ShieldCheck,
  Package,
  Download,
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { confirmDelete, showDeleteAlert } from "../utils/confirmDelete";

const STATUS_OPTIONS = [
  "All",
  "Registration Submitted",
  "Documents Under Review",
  "Company Verified",
  "Rejected",
];

const WORKFLOW_STATUSES = [
  "Registration Submitted",
  "Documents Under Review",
  "Company Verified",
  "Rejected",
];

function getStatusBadgeStyle(status) {
  switch (status) {
    case "Company Verified":
      return { bg: "#ecfdf5", color: "#065f46", border: "#a7f3d0" };
    case "Documents Under Review":
      return { bg: "#fffbeb", color: "#92400e", border: "#fde68a" };
    case "Rejected":
      return { bg: "#fef2f2", color: "#991b1b", border: "#fecaca" };
    default:
      return { bg: "#eff6ff", color: "#1e40af", border: "#bfdbfe" };
  }
}

/**
 * Admin table, search/status filter, Full Vendor Detail View,
 * Verification Status workflow, Email Reply, and Delete panel for Global Trade Connect.
 */
export default function GlobalTradeConnectPanel({ onUnauthorized, onUpdated }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusRemarks, setStatusRemarks] = useState("");
  const [notifyVendor, setNotifyVendor] = useState(true);

  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replySubject, setReplySubject] = useState("");
  const [replyMessage, setReplyMessage] = useState("");
  const [markVerifiedOnReply, setMarkVerifiedOnReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [pagination, setPagination] = useState({
    totalRecords: 0,
    totalPages: 1,
    currentPage: 1,
    limit: 10,
  });

  const getAuthHeaders = () => {
    const token = localStorage.getItem("admin_token");
    return {
      Authorization: token ? `Bearer ${token}` : "",
    };
  };

  const fetchRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page,
        limit: pageSize,
        search: searchTerm,
        status: statusFilter,
      });
      const res = await fetch(
        `/api/admin/global-trade-registrations?${params.toString()}`,
        {
          credentials: "include",
          headers: getAuthHeaders(),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (json.success) {
        setRows(json.data || []);
        setTableMissing(Boolean(json.tableMissing));
        if (json.pagination) setPagination(json.pagination);
      }
    } catch (err) {
      console.error("Failed to fetch Global Trade Connect registrations:", err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, searchTerm, statusFilter, onUnauthorized]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRegistrations();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchRegistrations]);

  const openDetailModal = async (row) => {
    setDetailLoading(true);
    setDetail({ registration: row, products: [], countryPreferences: [] });
    setShowReplyBox(false);
    setStatusRemarks("");
    setNotifyVendor(true);
    setMarkVerifiedOnReply(false);
    setReplySubject(
      `Global Trade Connect – ${row.CompanyLegalName || "Vendor Verification"} [${row.ReferenceId || `#${row.RegistrationId}`
      }]`
    );
    setReplyMessage(
      `Thank you for registering ${row.CompanyLegalName || "your company"} on Synergy5M Global Trade Connect (${row.ReferenceId || ""
      }).\n\nOur international trade desk has reviewed your product portfolio and target FTA markets. Please find our update below.`
    );

    try {
      const res = await fetch(
        `/api/admin/global-trade-registrations/${row.RegistrationId}`,
        {
          credentials: "include",
          headers: getAuthHeaders(),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setDetail(json.data);
      }
    } catch (err) {
      console.error("Failed to load Global Trade registration details:", err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusUpdate = async (nextStatus) => {
    if (!detail?.registration) return;
    const regId = detail.registration.RegistrationId;
    setUpdatingStatus(true);
    try {
      const res = await fetch(
        `/api/admin/global-trade-registrations/${regId}/status`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            status: nextStatus,
            remarks: statusRemarks.trim(),
            notifyVendor,
          }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setDetail((prev) =>
          prev
            ? {
              ...prev,
              registration: {
                ...prev.registration,
                VerificationStatus: nextStatus,
              },
            }
            : null
        );
        setRows((prev) =>
          prev.map((r) =>
            r.RegistrationId === regId
              ? { ...r, VerificationStatus: nextStatus }
              : r
          )
        );
        if (onUpdated) onUpdated();
        await Swal.fire({
          icon: "success",
          title: "Verification Status Updated",
          text: json.message || `Updated status to "${nextStatus}".`,
          confirmButtonColor: "#0e7c86",
        });
      } else {
        await Swal.fire({
          icon: "error",
          title: "Status Update Failed",
          text: json.message || "Could not update verification status.",
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Network Error",
        text: "Failed to communicate with backend server.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!detail?.registration) return;
    if (!replySubject.trim() || !replyMessage.trim()) {
      await Swal.fire({
        icon: "warning",
        title: "Missing Fields",
        text: "Please enter both an email subject and message.",
        confirmButtonColor: "#0e7c86",
      });
      return;
    }

    const reg = detail.registration;
    setSendingReply(true);
    try {
      const res = await fetch(
        `/api/admin/global-trade-registrations/${reg.RegistrationId}/reply`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            subject: replySubject.trim(),
            message: replyMessage.trim(),
            markVerified: markVerifiedOnReply,
          }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        setShowReplyBox(false);
        if (markVerifiedOnReply) {
          setDetail((prev) =>
            prev
              ? {
                ...prev,
                registration: {
                  ...prev.registration,
                  VerificationStatus: "Company Verified",
                },
              }
              : null
          );
          setRows((prev) =>
            prev.map((r) =>
              r.RegistrationId === reg.RegistrationId
                ? { ...r, VerificationStatus: "Company Verified" }
                : r
            )
          );
          if (onUpdated) onUpdated();
        }
        await Swal.fire({
          icon: "success",
          title: "Email Sent",
          text: json.message || `Email sent to ${reg.CompanyEmail}.`,
          confirmButtonColor: "#0e7c86",
        });
      } else {
        await Swal.fire({
          icon: "error",
          title: "Failed to Send Email",
          text: json.message || "Could not dispatch email.",
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Network Error",
        text: "Could not reach backend to send email.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDelete = async (row) => {
    const confirmed = await confirmDelete({
      title: "Delete Global Trade Registration?",
      text: `This will permanently remove ${row.CompanyLegalName} (${row.ReferenceId || `#${row.RegistrationId}`
        }) along with its registered products and target market preferences.`,
      confirmButtonText: "Yes, Delete",
    });
    if (!confirmed) return;

    setDeletingId(row.RegistrationId);
    try {
      const res = await fetch(
        `/api/admin/global-trade-registrations/${row.RegistrationId}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: getAuthHeaders(),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        if (detail?.registration?.RegistrationId === row.RegistrationId) {
          setDetail(null);
        }
        await showDeleteAlert({
          success: true,
          text: json.message || "Registration deleted successfully.",
        });
        fetchRegistrations();
        if (onUpdated) onUpdated();
      } else {
        await showDeleteAlert({
          success: false,
          text: json.message || "Could not delete registration.",
        });
      }
    } catch (err) {
      await showDeleteAlert({
        success: false,
        text: err.message || "Error deleting registration.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadAttachment = async (fileMeta) => {
    if (!fileMeta?.filename) return;
    try {
      const res = await fetch(
        `/uploads/${encodeURIComponent(fileMeta.filename)}`,
        {
          credentials: "include",
          headers: getAuthHeaders(),
        }
      );
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      if (!res.ok) {
        await Swal.fire({
          icon: "error",
          title: "File Unavailable",
          text: "Could not download the requested attachment.",
          confirmButtonColor: "#0e7c86",
        });
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileMeta.originalName || fileMeta.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Download Failed",
        text: "Failed to download attachment from server.",
        confirmButtonColor: "#0e7c86",
      });
    }
  };

  const reg = detail?.registration;
  const regProducts = detail?.products || [];
  const regPrefs = detail?.countryPreferences || [];

  const indianCompliance = reg?.indianCompliance || {};
  const intlCompliance = reg?.intlCompliance || {};
  const commercialTerms = reg?.commercialTerms || {};
  const businessDirections = Array.isArray(reg?.businessDirections)
    ? reg.businessDirections
    : [];
  const preferredCountries = Array.isArray(reg?.preferredCountries)
    ? reg.preferredCountries
    : [];
  const certifications = Array.isArray(reg?.certifications?.selected)
    ? reg.certifications.selected
    : [];
  const verificationDocs = reg?.verificationDocs || {};
  const docEntries = Object.entries(verificationDocs).flatMap(([docKey, files]) =>
    (Array.isArray(files) ? files : [files]).filter(Boolean).map((f) => ({
      docKey,
      ...f,
    }))
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {tableMissing && (
        <div
          style={{
            background: "#fff7ed",
            border: "1px solid #fed7aa",
            color: "#9a3412",
            borderRadius: "10px",
            padding: "12px 16px",
            fontSize: "13px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>
            Database tables for Global Trade Connect are not created yet. Run{" "}
            <code>sql/global_trade_connect.sql</code> in SSMS or Azure Data
            Studio to display stored vendor registrations here.
          </span>
        </div>
      )}

      {/* Search & Verification Status Filters */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          padding: "16px 18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ position: "relative", flex: "1 1 260px", maxWidth: "400px" }}>
          <Search
            size={15}
            style={{
              position: "absolute",
              left: "12px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "#64748b",
            }}
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Ref ID, company, country, email, mobile..."
            aria-label="Search Global Trade Connect registrations"
            style={{
              width: "100%",
              padding: "9px 12px 9px 36px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13.5px",
              outline: "none",
            }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by verification status"
            style={{
              padding: "9px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13.5px",
              background: "#ffffff",
              color: "#0f172a",
              cursor: "pointer",
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "All" ? "Status: All" : opt}
              </option>
            ))}
          </select>

          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label="Rows per page"
            style={{
              padding: "9px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13.5px",
              background: "#ffffff",
              color: "#0f172a",
              cursor: "pointer",
            }}
          >
            <option value={10}>10 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>

          <button
            type="button"
            onClick={fetchRegistrations}
            title="Refresh registrations"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "9px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#0f2a47",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Registrations Table */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          overflow: "hidden",
          boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
        }}
      >
        {loading ? (
          <div style={{ padding: "48px 20px", textAlign: "center", color: "#64748b", fontSize: "13.5px" }}>
            Loading Global Trade Connect registrations...
          </div>
        ) : (
          <div style={{ maxHeight: "540px", overflow: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                textAlign: "left",
                fontSize: "13.5px",
                minWidth: "920px",
              }}
            >
              <thead
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  background: "#f8fafc",
                  borderBottom: "1px solid #e2e8f0",
                }}
              >
                <tr>
                  <th style={thStyle}>Actions</th>
                  <th style={thStyle}>Ref ID</th>
                  <th style={thStyle}>Company &amp; Country</th>
                  <th style={thStyle}>Email / Mobile</th>
                  <th style={thStyle}>Business Roles</th>
                  <th style={thStyle}>Scope</th>
                  <th style={thStyle}>Verification Status</th>
                  <th style={thStyle}>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ padding: "48px 20px", textAlign: "center", color: "#64748b" }}>
                      No Global Trade Connect registrations found.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const badge = getStatusBadgeStyle(row.VerificationStatus);
                    return (
                      <tr key={row.RegistrationId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={tdStyle}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            {/* <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/admin/global-trade-connect/${row.RegistrationId}/send-product-details`
                                )
                              }
                              title={`Send Enquiry / Product Details for ${row.ReferenceId || row.CompanyLegalName}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "6px 10px",
                                borderRadius: "6px",
                                border: "none",
                                background: "#f45b18",
                                color: "#ffffff",
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              <Send size={13} /> Send Enquiry
                            </button> */}
                            <button
                              type="button"
                              onClick={() => openDetailModal(row)}
                              title={`View ${row.ReferenceId || row.CompanyLegalName}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "6px 10px",
                                borderRadius: "6px",
                                border: "1px solid #cbd5e1",
                                background: "#f8fafc",
                                color: "#0f2a47",
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              <Eye size={13} /> View
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === row.RegistrationId}
                              onClick={() => handleDelete(row)}
                              title={`Delete ${row.ReferenceId || row.CompanyLegalName}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "6px 10px",
                                borderRadius: "6px",
                                border: "1px solid #fecaca",
                                background: "#fef2f2",
                                color: "#b91c1c",
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: deletingId === row.RegistrationId ? "wait" : "pointer",
                              }}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#0e7c86" }}>
                            {row.ReferenceId || `#${row.RegistrationId}`}
                          </span>
                        </td>
                        <td style={tdStyle}>
                          <strong style={{ color: "#0f172a" }}>{row.CompanyLegalName}</strong>
                          <div style={{ fontSize: "12px", color: "#64748b" }}>
                            {row.CountryOfRegistration || "-"}
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <div style={{ color: "#0e7c86" }}>{row.CompanyEmail}</div>
                          <div style={{ fontSize: "12px", color: "#64748b" }}>
                            {row.ContactNumber}
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <span style={{ fontSize: "12.5px", color: "#334155" }}>
                            {row.BusinessCategories || "-"}
                          </span>
                        </td>
                        <td style={tdStyle}>
                          <div style={{ fontSize: "12px", fontWeight: 600, color: "#062f63" }}>
                            {Number(row.ProductCount) || 0} Product(s)
                          </div>
                          <div style={{ fontSize: "12px", color: "#64748b" }}>
                            {Number(row.CountryCount) || 0} Market(s)
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "4px 10px",
                              borderRadius: "999px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {row.VerificationStatus || "Registration Submitted"}
                          </span>
                        </td>
                        <td style={tdStyle}>
                          {row.CreatedAt
                            ? new Date(row.CreatedAt).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                            : "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 18px",
            background: "#f8fafc",
            borderTop: "1px solid #e2e8f0",
            flexWrap: "wrap",
            gap: "10px",
            fontSize: "12.5px",
            color: "#475569",
          }}
        >
          <span>
            Showing <strong>{rows.length}</strong> of{" "}
            <strong>{pagination.totalRecords}</strong> registration(s) &bull; Page{" "}
            <strong>{page}</strong> of <strong>{pagination.totalPages}</strong>
          </span>
          <div style={{ display: "inline-flex", gap: "8px" }}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={pagerBtnStyle(page <= 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              style={pagerBtnStyle(page >= pagination.totalPages)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Full Registration Detail Modal */}
      {reg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Global Trade Registration ${reg.ReferenceId || reg.RegistrationId}`}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.58)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1050,
          }}
          onClick={() => setDetail(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "900px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 24px 60px rgba(15, 23, 42, 0.3)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                background: "linear-gradient(135deg, #062f63 0%, #0e7c86 100%)",
                color: "#ffffff",
                padding: "18px 22px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                flexShrink: 0,
              }}
            >
              <div>
                <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#99f6e4" }}>
                  Global Trade Connect &bull; {reg.ReferenceId || `#${reg.RegistrationId}`}
                </div>
                <h3 style={{ margin: "4px 0 0", fontSize: "18px", fontWeight: 700 }}>
                  {reg.CompanyLegalName}
                </h3>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: "999px",
                    fontSize: "12px",
                    fontWeight: 700,
                    background: "rgba(255,255,255,0.18)",
                    color: "#ffffff",
                  }}
                >
                  {reg.VerificationStatus || "Registration Submitted"}
                </span>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Close registration details"
                  style={{
                    background: "rgba(255,255,255,0.16)",
                    border: "none",
                    color: "#fff",
                    width: "32px",
                    height: "32px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Scrollable Detail Content */}
            <div style={{ padding: "20px 22px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px", fontSize: "13.5px" }}>
              {detailLoading && (
                <div style={{ padding: "8px 12px", background: "#f0fdfa", color: "#0f766e", borderRadius: "8px", fontSize: "12.5px", fontWeight: 600 }}>
                  Loading products, target markets &amp; uploaded documents...
                </div>
              )}

              {/* Verification Status Workflow */}
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: "10px",
                  padding: "14px 16px",
                }}
              >
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#062f63", textTransform: "uppercase", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <ShieldCheck size={15} color="#0e7c86" /> Verification Workflow &amp; Status Update
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                  {WORKFLOW_STATUSES.map((statusOption) => {
                    const isCurrent =
                      (reg.VerificationStatus || "Registration Submitted") === statusOption;
                    return (
                      <button
                        key={statusOption}
                        type="button"
                        disabled={updatingStatus || isCurrent}
                        onClick={() => handleStatusUpdate(statusOption)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "7px 12px",
                          borderRadius: "8px",
                          border: isCurrent
                            ? "1.5px solid #062f63"
                            : "1px solid #cbd5e1",
                          background: isCurrent ? "#062f63" : "#ffffff",
                          color: isCurrent ? "#ffffff" : "#1e293b",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          cursor: updatingStatus || isCurrent ? "default" : "pointer",
                          opacity: updatingStatus ? 0.6 : 1,
                        }}
                      >
                        {statusOption === "Company Verified" ? (
                          <CheckCircle2 size={13} />
                        ) : (
                          <Clock size={13} />
                        )}
                        {statusOption}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    value={statusRemarks}
                    onChange={(e) => setStatusRemarks(e.target.value)}
                    placeholder="Optional verification notes for email notification..."
                    aria-label="Verification status remarks"
                    style={{
                      flex: "1 1 240px",
                      padding: "7px 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "12.5px",
                      background: "#ffffff",
                    }}
                  />
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "#334155", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={notifyVendor}
                      onChange={(e) => setNotifyVendor(e.target.checked)}
                    />
                    <span>Notify vendor via email on status change</span>
                  </label>
                </div>
              </div>

              {/* Company Profile */}
              <div>
                <h4 style={sectionHeadingStyle}>Company Profile &amp; Statutory Credentials</h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px" }}>
                  <DetailBox icon={Building2} label="Company Legal Name" value={reg.CompanyLegalName} />
                  <DetailBox icon={Globe2} label="Country" value={reg.CountryOfRegistration} />
                  <DetailBox icon={Mail} label="Official Email" value={reg.CompanyEmail} />
                  <DetailBox icon={Phone} label="Contact Number" value={reg.ContactNumber} />
                  <DetailBox icon={Building2} label="Key Contact" value={reg.KeyManagementContact || "-"} />
                  <DetailBox icon={Globe2} label="Website" value={reg.Website || "-"} />
                  <DetailBox icon={Building2} label="Nature of Business" value={reg.BusinessCategories} />
                  <DetailBox
                    icon={ShieldCheck}
                    label={reg.CountryOfRegistration === "India" ? "GSTIN / IEC" : "Tax / VAT / Reg No."}
                    value={
                      reg.CountryOfRegistration === "India"
                        ? [
                          indianCompliance.gstin ? `GSTIN: ${indianCompliance.gstin}` : null,
                          indianCompliance.iec ? `IEC: ${indianCompliance.iec}` : null,
                        ]
                          .filter(Boolean)
                          .join(" | ") || "-"
                        : intlCompliance.taxId || "-"
                    }
                  />
                </div>
                {reg.RegisteredAddress && (
                  <div style={{ marginTop: "8px", padding: "9px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", fontSize: "12.5px", color: "#334155" }}>
                    <strong>Registered Address:</strong> {reg.RegisteredAddress}
                  </div>
                )}
              </div>

              {/* Registered Products */}
              <div>
                <h4 style={sectionHeadingStyle}>
                  <Package size={14} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
                  Registered Products ({regProducts.length})
                </h4>
                {regProducts.length === 0 ? (
                  <div style={emptyBoxStyle}>No product records found for this registration.</div>
                ) : (
                  <div style={{ border: "1px solid #e2e8f0", borderRadius: "9px", overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                      <thead style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                        <tr>
                          <th style={subThStyle}>Product Name</th>
                          <th style={subThStyle}>Category</th>
                          <th style={subThStyle}>HS Code</th>
                          <th style={subThStyle}>Grade / Specs</th>
                          <th style={subThStyle}>Capacity / MOQ (UOM)</th>
                          <th style={subThStyle}>Files</th>
                        </tr>
                      </thead>
                      <tbody>
                        {regProducts.map((p) => {
                          const uom = p.volumeFrequency?.uom || "";
                          const cap = p.capacity?.monthlyCapacity;
                          const moq = p.capacity?.moq;
                          const files = Array.isArray(p.attachments) ? p.attachments : [];
                          return (
                            <tr key={p.ProductId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={subTdStyle}>
                                <strong>{p.ProductName}</strong>
                              </td>
                              <td style={subTdStyle}>{p.ProductCategory || "-"}</td>
                              <td style={subTdStyle}>
                                <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#062f63" }}>
                                  {p.HsCode || "-"}
                                </span>
                              </td>
                              <td style={subTdStyle}>{p.ModelGrade || p.ProductDescription || "-"}</td>
                              <td style={subTdStyle}>
                                {cap ? `Cap: ${cap} ${uom}` : "-"}
                                {moq ? ` | MOQ: ${moq} ${uom}` : ""}
                              </td>
                              <td style={subTdStyle}>
                                {files.length === 0 ? (
                                  "-"
                                ) : (
                                  files.map((att, fIdx) => (
                                    <button
                                      key={att.filename || fIdx}
                                      type="button"
                                      onClick={() => handleDownloadAttachment(att)}
                                      style={fileBtnStyle}
                                    >
                                      <Download size={12} /> {att.originalName || "Datasheet"}
                                    </button>
                                  ))
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* FTA Target Countries & Commercial Terms */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
                <div style={cardBoxStyle}>
                  <h4 style={{ ...sectionHeadingStyle, marginBottom: "8px" }}>
                    Target FTA Markets ({regPrefs.length || preferredCountries.length})
                  </h4>
                  {businessDirections.length > 0 && (
                    <div style={{ marginBottom: "8px", fontSize: "12px", color: "#475569" }}>
                      <strong>Directions:</strong> {businessDirections.join(", ")}
                    </div>
                  )}
                  {regPrefs.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {regPrefs.map((pref) => (
                        <span key={pref.PreferenceId} style={marketPillStyle}>
                          <strong>{pref.PreferredCountry}</strong>
                          {pref.TradeAgreementGroup ? ` · ${pref.TradeAgreementGroup}` : ""}
                        </span>
                      ))}
                    </div>
                  ) : preferredCountries.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {preferredCountries.map((countryName) => (
                        <span key={countryName} style={marketPillStyle}>
                          {countryName}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span style={{ color: "#64748b", fontSize: "12.5px" }}>None specified</span>
                  )}
                </div>

                <div style={cardBoxStyle}>
                  <h4 style={{ ...sectionHeadingStyle, marginBottom: "8px" }}>
                    Commercial Terms &amp; Certifications
                  </h4>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12.5px", color: "#334155" }}>
                    <div>
                      <strong>Preferred Currency:</strong>{" "}
                      {commercialTerms.currency || "-"}
                    </div>
                    <div>
                      <strong>Payment Terms:</strong>{" "}
                      {Array.isArray(commercialTerms.paymentTerms) && commercialTerms.paymentTerms.length > 0
                        ? commercialTerms.paymentTerms.join(", ")
                        : "-"}
                    </div>
                    <div>
                      <strong>Incoterms:</strong>{" "}
                      {Array.isArray(commercialTerms.incoterms) && commercialTerms.incoterms.length > 0
                        ? commercialTerms.incoterms.join(", ")
                        : "-"}
                    </div>
                    <div>
                      <strong>Certifications:</strong>{" "}
                      {certifications.length > 0 ? certifications.join(", ") : "-"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Uploaded Company Verification Documents */}
              <div style={cardBoxStyle}>
                <h4 style={{ ...sectionHeadingStyle, marginBottom: "8px" }}>
                  <FileText size={14} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
                  Uploaded Verification Documents ({docEntries.length})
                </h4>
                {docEntries.length === 0 ? (
                  <span style={{ color: "#64748b", fontSize: "12.5px" }}>
                    No company verification documents uploaded.
                  </span>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {docEntries.map((doc, dIdx) => (
                      <button
                        key={doc.filename || dIdx}
                        type="button"
                        onClick={() => handleDownloadAttachment(doc)}
                        style={fileBtnStyle}
                      >
                        <Download size={12} />{" "}
                        {doc.originalName || doc.filename || doc.docKey}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Reply / Approval Email Composer */}
              {showReplyBox && (
                <form
                  onSubmit={handleSendReply}
                  style={{
                    background: "#f0fdfa",
                    border: "1px solid #99f6e4",
                    borderRadius: "10px",
                    padding: "14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f766e" }}>
                    Send Email to {reg.CompanyEmail}
                  </div>
                  <input
                    type="text"
                    required
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                    placeholder="Email Subject"
                    aria-label="Global Trade email subject"
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                      background: "#ffffff",
                    }}
                  />
                  <textarea
                    required
                    rows={4}
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    placeholder="Write verification / onboarding response..."
                    aria-label="Global Trade email message"
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                      background: "#ffffff",
                      resize: "vertical",
                    }}
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "#0f2a47", fontWeight: 600, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={markVerifiedOnReply}
                        onChange={(e) => setMarkVerifiedOnReply(e.target.checked)}
                      />
                      <span>Also mark company as Company Verified</span>
                    </label>

                    <div style={{ display: "inline-flex", gap: "8px" }}>
                      <button
                        type="button"
                        onClick={() => setShowReplyBox(false)}
                        style={{
                          padding: "7px 12px",
                          borderRadius: "7px",
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                          color: "#334155",
                          fontWeight: 600,
                          fontSize: "12.5px",
                          cursor: "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={sendingReply}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "7px 14px",
                          borderRadius: "7px",
                          border: "none",
                          background: "#0e7c86",
                          color: "#ffffff",
                          fontWeight: 600,
                          fontSize: "12.5px",
                          cursor: sendingReply ? "wait" : "pointer",
                        }}
                      >
                        <Send size={13} /> {sendingReply ? "Sending..." : "Send Email"}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Footer Actions */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  paddingTop: "8px",
                  borderTop: "1px solid #e2e8f0",
                }}
              >
                <button
                  type="button"
                  onClick={() => handleDelete(reg)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "9px 14px",
                    borderRadius: "8px",
                    border: "1px solid #fecaca",
                    background: "#fef2f2",
                    color: "#b91c1c",
                    fontWeight: 600,
                    fontSize: "13px",
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={14} /> Delete Registration
                </button>

                <div style={{ display: "inline-flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => {
                      const regId = reg.RegistrationId;
                      setDetail(null);
                      setShowReplyBox(false);
                      navigate(`/admin/global-trade-connect/${regId}/send-product-details`);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "9px 15px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#f45b18",
                      color: "#ffffff",
                      fontWeight: 600,
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    <Send size={14} /> Send Product Details
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowReplyBox((prev) => !prev);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "9px 15px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#0e7c86",
                      color: "#ffffff",
                      fontWeight: 600,
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    <Mail size={14} /> {showReplyBox ? "Hide Reply" : "Reply / Approve via Email"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetail(null);
                      setShowReplyBox(false);
                    }}
                    style={{
                      padding: "9px 15px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                      color: "#334155",
                      fontWeight: 600,
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailBox({ icon: Icon, label, value }) {
  return (
    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "9px", padding: "10px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#64748b" }}>
        <Icon size={12} /> {label}
      </div>
      <div style={{ marginTop: "3px", fontWeight: 600, color: "#0f172a", wordBreak: "break-word" }}>
        {value || "-"}
      </div>
    </div>
  );
}

const thStyle = {
  padding: "12px 14px",
  fontSize: "12px",
  fontWeight: 700,
  color: "#475569",
  whiteSpace: "nowrap",
};

const tdStyle = {
  padding: "12px 14px",
  verticalAlign: "middle",
  color: "#334155",
};

const subThStyle = {
  padding: "9px 12px",
  fontSize: "11.5px",
  fontWeight: 700,
  color: "#475569",
};

const subTdStyle = {
  padding: "9px 12px",
  color: "#1e293b",
  verticalAlign: "top",
};

const sectionHeadingStyle = {
  margin: "0 0 10px",
  fontSize: "12.5px",
  fontWeight: 700,
  color: "#062f63",
  textTransform: "uppercase",
  letterSpacing: "0.03em",
};

const cardBoxStyle = {
  background: "#f8fafc",
  border: "1px solid #e2e8f0",
  borderRadius: "10px",
  padding: "12px 14px",
};

const emptyBoxStyle = {
  padding: "14px",
  background: "#f8fafc",
  border: "1px solid #e2e8f0",
  borderRadius: "8px",
  color: "#64748b",
  fontSize: "12.5px",
};

const marketPillStyle = {
  display: "inline-flex",
  alignItems: "center",
  padding: "4px 9px",
  borderRadius: "999px",
  background: "#ffffff",
  border: "1px solid #cbd5e1",
  color: "#0f2a47",
  fontSize: "11.5px",
};

const fileBtnStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  padding: "5px 10px",
  borderRadius: "6px",
  border: "1px solid #bae6fd",
  background: "#f0f9ff",
  color: "#0369a1",
  fontSize: "12px",
  fontWeight: 600,
  cursor: "pointer",
};

const pagerBtnStyle = (disabled) => ({
  padding: "6px 12px",
  borderRadius: "6px",
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  color: "#334155",
  fontWeight: 600,
  fontSize: "12.5px",
  cursor: disabled ? "not-allowed" : "pointer",
  opacity: disabled ? 0.5 : 1,
});
