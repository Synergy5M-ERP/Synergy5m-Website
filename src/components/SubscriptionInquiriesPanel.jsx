import React, { useState, useEffect, useCallback } from "react";
import Swal from "sweetalert2";
import { Eye, Trash2, Search, X, Mail, Send, Building2, User, Phone, Users } from "lucide-react";
import { confirmDelete, showDeleteAlert } from "../utils/confirmDelete";

const PLAN_OPTIONS = [
  "All",
  "One-Time Development & Ownership",
  "Partial Investment + AMC",
  "User-Based Monthly Subscription",
];

/**
 * Admin table, search/plan filter, View Details modal, and SweetAlert2 Delete panel for dbo.SubscriptionInquiries.
 */
export default function SubscriptionInquiriesPanel({ onUnauthorized, onDeleted }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [viewItem, setViewItem] = useState(null);
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replySubject, setReplySubject] = useState("");
  const [replyMessage, setReplyMessage] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchTerm, setSearchTerm] = useState("");
  const [planFilter, setPlanFilter] = useState("All");
  const [pagination, setPagination] = useState({
    totalRecords: 0,
    totalPages: 1,
    currentPage: 1,
    limit: 10,
  });

  const fetchInquiries = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page,
        limit: pageSize,
        search: searchTerm,
        plan: planFilter,
      });
      const token = localStorage.getItem("admin_token");
      const res = await fetch(`/api/admin/subscription-inquiries?${params.toString()}`, {
        credentials: "include",
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
      });
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (json.success) {
        setRows(json.data || []);
        if (json.pagination) setPagination(json.pagination);
      }
    } catch (err) {
      console.error("Failed to fetch subscription inquiries:", err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, searchTerm, planFilter, onUnauthorized]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, planFilter, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchInquiries();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchInquiries]);

  const openViewModal = (row) => {
    setViewItem(row);
    setShowReplyBox(false);
    setReplySubject(`SYN ERP 10 Proposal – ${row.SelectedPlan || "Plan"} [${row.ReferenceId || `#${row.Id}`}]`);
    setReplyMessage(
      `Thank you for inquiring about ${row.SelectedPlan || "SYN ERP 10"} (${row.UserCount || "your team"}).\n\nPlease find our follow-up response below and let us know a convenient time for a commercial & technical walkthrough.`
    );
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!viewItem) return;
    if (!replySubject.trim() || !replyMessage.trim()) {
      await Swal.fire({
        icon: "warning",
        title: "Missing Fields",
        text: "Please enter both an email subject and reply message.",
        confirmButtonColor: "#0e7c86",
      });
      return;
    }

    setSendingReply(true);
    try {
      const token = localStorage.getItem("admin_token");
      const res = await fetch(`/api/admin/subscription-inquiries/${viewItem.Id}/reply`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
        },
        body: JSON.stringify({
          subject: replySubject.trim(),
          message: replyMessage.trim(),
          toEmail: viewItem.BusinessEmail,
          fullName: viewItem.FullName,
          companyName: viewItem.CompanyName,
          selectedPlan: viewItem.SelectedPlan,
          referenceId: viewItem.ReferenceId,
        }),
      });

      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }

      const json = await res.json();
      if (res.ok && json.success) {
        setShowReplyBox(false);
        await Swal.fire({
          icon: "success",
          title: "Email Sent",
          text: json.message || `Reply sent to ${viewItem.BusinessEmail}.`,
          confirmButtonColor: "#0e7c86",
        });
      } else {
        await Swal.fire({
          icon: "error",
          title: "Failed to Send Email",
          text: json.message || "Could not dispatch reply email.",
          confirmButtonColor: "#0e7c86",
        });
      }
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Network Error",
        text: "Could not reach backend to send reply email.",
        confirmButtonColor: "#0e7c86",
      });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDelete = async (row) => {
    const confirmed = await confirmDelete({
      title: "Delete Subscription Inquiry?",
      text: `Remove inquiry ${row.ReferenceId || `#${row.Id}`} from ${row.CompanyName || "this company"}? This cannot be undone.`,
      confirmButtonText: "Yes, delete inquiry",
    });
    if (!confirmed) return;

    setDeletingId(row.Id);
    try {
      const token = localStorage.getItem("admin_token");
      const res = await fetch(`/api/admin/subscription-inquiries/${row.Id}`, {
        method: "DELETE",
        credentials: "include",
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
      });
      if (res.status === 401 || res.status === 403) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const json = await res.json();
      if (res.ok && json.success) {
        if (viewItem && viewItem.Id === row.Id) setViewItem(null);
        await showDeleteAlert({
          success: true,
          title: "Inquiry Deleted",
          text: json.message || "Subscription inquiry removed.",
        });
        await fetchInquiries();
        if (onDeleted) onDeleted();
      } else {
        await showDeleteAlert({
          success: false,
          text: json.message || "Could not delete inquiry.",
        });
      }
    } catch (err) {
      await showDeleteAlert({
        success: false,
        text: "Server error deleting subscription inquiry.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const startRec = pagination.totalRecords === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRec = Math.min(page * pageSize, pagination.totalRecords);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Filter & Search Toolbar */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          padding: "14px 18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px", fontSize: "13px", color: "#475569", flexWrap: "wrap" }}>
          <span>
            Showing <strong>{startRec}</strong> - <strong>{endRec}</strong> of{" "}
            <strong>{pagination.totalRecords}</strong> inquiries
          </span>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px" }}>
            Rows:
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#fff" }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", flex: "1 1 320px", justifyContent: "flex-end" }}>
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: "320px" }}>
            <Search size={15} color="#64748b" style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)" }} />
            <input
              type="text"
              placeholder="Search ref, company, name, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 30px 8px 34px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "#64748b",
                  padding: "2px",
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            aria-label="Filter by selected plan"
            style={{
              padding: "8px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
              background: "#fff",
              minWidth: "180px",
            }}
          >
            {PLAN_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "All" ? "All Subscription Plans" : opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Responsive Table Card */}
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
            Loading subscription inquiries...
          </div>
        ) : (
          <div style={{ maxHeight: "520px", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px", minWidth: "820px" }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 1, background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                <tr>
                  <th style={thStyle}>Actions</th>
                  <th style={thStyle}>Ref ID</th>
                  <th style={thStyle}>Company</th>
                  <th style={thStyle}>Contact</th>
                  <th style={thStyle}>Email / Mobile</th>
                  <th style={thStyle}>Selected Plan</th>
                  <th style={thStyle}>Users</th>
                  <th style={thStyle}>Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ padding: "48px 20px", textAlign: "center", color: "#64748b" }}>
                      No subscription inquiries found.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.Id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={tdStyle}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            type="button"
                            onClick={() => openViewModal(row)}
                            title={`View ${row.ReferenceId || row.CompanyName}`}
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
                            disabled={deletingId === row.Id}
                            onClick={() => handleDelete(row)}
                            title={`Delete ${row.ReferenceId || row.CompanyName}`}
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
                              cursor: deletingId === row.Id ? "wait" : "pointer",
                            }}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#0e7c86" }}>
                          {row.ReferenceId || `#${row.Id}`}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        <strong style={{ color: "#0f172a" }}>{row.CompanyName}</strong>
                      </td>
                      <td style={tdStyle}>{row.FullName}</td>
                      <td style={tdStyle}>
                        <div style={{ color: "#0e7c86" }}>{row.BusinessEmail}</div>
                        <div style={{ fontSize: "12px", color: "#64748b" }}>{row.OfficialMobile}</div>
                      </td>
                      <td style={tdStyle}>
                        <div style={{ fontWeight: 600, color: "#1e293b" }}>{row.SelectedPlan}</div>
                        {row.CustomisationLevel && (
                          <div style={{ fontSize: "11.5px", color: "#64748b" }}>{row.CustomisationLevel}</div>
                        )}
                      </td>
                      <td style={tdStyle}>{row.UserCount || "-"}</td>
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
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
            Page <strong>{page}</strong> of <strong>{pagination.totalPages}</strong>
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

      {/* View Inquiry Modal */}
      {viewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Subscription Inquiry ${viewItem.ReferenceId || viewItem.Id}`}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 1000,
          }}
          onClick={() => setViewItem(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "560px",
              overflow: "hidden",
              boxShadow: "0 20px 45px rgba(15, 23, 42, 0.25)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                background: "linear-gradient(135deg, #0f2a47 0%, #14524a 100%)",
                color: "#ffffff",
                padding: "18px 22px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#5eead4" }}>
                  Subscription Inquiry Details • {viewItem.ReferenceId || `#${viewItem.Id}`}
                </div>
                <h3 style={{ margin: "4px 0 0", fontSize: "18px", fontWeight: 700 }}>
                  {viewItem.SelectedPlan}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewItem(null)}
                aria-label="Close inquiry details"
                style={{
                  background: "rgba(255,255,255,0.14)",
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

            <div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: "14px", fontSize: "13.5px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
                <DetailBox icon={Building2} label="Company Name" value={viewItem.CompanyName} />
                <DetailBox icon={User} label="Contact Person" value={viewItem.FullName} />
                <DetailBox icon={Mail} label="Business Email" value={viewItem.BusinessEmail} />
                <DetailBox icon={Phone} label="Official Mobile" value={viewItem.OfficialMobile} />
                <DetailBox icon={Users} label="Estimated ERP Users" value={viewItem.UserCount || "Not specified"} />
                <DetailBox icon={Users} label="Customisation Level" value={viewItem.CustomisationLevel || "-"} />
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "12px 14px" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#64748b", marginBottom: "5px" }}>
                  Requirements / Questions
                </div>
                <div style={{ color: "#1e293b", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                  {viewItem.Requirement || "None specified"}
                </div>
              </div>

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
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#0f766e" }}>
                    Reply to {viewItem.BusinessEmail}
                  </div>
                  <input
                    type="text"
                    required
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                    placeholder="Email Subject"
                    aria-label="Reply email subject"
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
                    placeholder="Write your reply message..."
                    aria-label="Reply email message"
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
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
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
                </form>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", paddingTop: "6px" }}>
                <button
                  type="button"
                  onClick={() => handleDelete(viewItem)}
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
                  <Trash2 size={14} /> Delete Inquiry
                </button>

                <div style={{ display: "inline-flex", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setShowReplyBox((prev) => !prev)}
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
                    <Mail size={14} /> {showReplyBox ? "Hide Reply" : "Reply via Email"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewItem(null);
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
