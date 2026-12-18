import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Swal from "sweetalert2";
import AdminLayout from "../components/AdminLayout";
import AdminDashboardOverview from "../components/AdminDashboardOverview";
import SubscriptionInquiriesPanel from "../components/SubscriptionInquiriesPanel";
import AdminLogin2FA from "../components/AdminLogin2FA";

jest.mock("sweetalert2", () => ({
  fire: jest.fn(),
}));

const mockNavigate = jest.fn();

jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

describe("AdminLayout & AdminDashboardOverview", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  test("renders collapsible sidebar with all admin navigation links and toggle", () => {
    const onLogout = jest.fn();
    const { container } = render(
      <AdminLayout title="Executive Dashboard" activeKey="dashboard" onLogout={onLogout}>
        <div>Dashboard Body</div>
      </AdminLayout>
    );

    [
      "Dashboard",
      "ERP Requests",
      "Buying & Selling",
      "Aggregate Product",
      "Email Dispatch",
      "Whatsapp Broadcast",
      "Email Tracker",
      "Buyer Seller Email",
      "ERP Tracker",
      "Website",
      "Log out",
    ].forEach((label) => {
      expect(screen.getByText(label)).toBeInTheDocument();
    });

    // Collective Buy's own sidebar items must remain isolated to the Collective Buy pages
    [
      "Add Product",
      "View Products",
      "Aggregate Enquiries",
      "Opportunity View",
      "Sent Supply Offer",
      "Submitted Offer",
      "Commercial Evaluation",
    ].forEach((collectiveItem) => {
      expect(screen.queryByText(collectiveItem)).not.toBeInTheDocument();
    });

    const aside = container.querySelector("aside.adm-sidebar");
    expect(aside).not.toHaveClass("is-collapsed");

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(aside).toHaveClass("is-collapsed");

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    expect(aside).not.toHaveClass("is-collapsed");

    fireEvent.click(screen.getByTitle("Aggregate Product"));
    expect(mockNavigate).toHaveBeenCalledWith("/admin/products/add");

    fireEvent.click(screen.getByTitle("Log out"));
    expect(onLogout).toHaveBeenCalled();
  });

  test("renders dashboard KPI count blocks and Pie, Line, and Bar charts", () => {
    const sampleStats = {
      erpTrials: { total: 42, approved: 28, rejected: 4, pending: 10 },
      businessEnquiries: { total: 64, buyers: 30, sellers: 22, both: 12, approved: 40, rejected: 6, pending: 18 },
      demoRequests: { total: 19, approved: 11, rejected: 1, pending: 7 },
      subscriptionInquiries: {
        total: 15,
        byPlan: [{ plan: "Partial Investment + AMC", count: 8 }],
      },
      collective: { products: 9, enquiries: 51, offers: 24, allocations: 14 },
      outreach: { vendors: 180, emailBatches: 12, emailsSent: 430, emailsFailed: 5 },
      monthlyTrend: [
        { monthKey: "2026-07", label: "Jul 26", erp: 5, business: 8, demo: 2, collective: 6 },
        { monthKey: "2026-08", label: "Aug 26", erp: 9, business: 12, demo: 4, collective: 11 },
      ],
    };

    const onSelectTab = jest.fn();
    render(
      <AdminDashboardOverview
        stats={sampleStats}
        loading={false}
        onRefresh={jest.fn()}
        onSelectTab={onSelectTab}
      />
    );

    expect(screen.getAllByText("42").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("64").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("180")).toBeInTheDocument();
    expect(screen.getAllByText("430").length).toBeGreaterThanOrEqual(2);

    expect(screen.getByRole("img", { name: "Monthly inquiries line chart" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Distribution pie chart" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Platform volume bar chart" })).toBeInTheDocument();

    fireEvent.click(screen.getByText("Subscription Inquiries"));
    expect(onSelectTab).toHaveBeenCalledWith("subscription");

    fireEvent.click(screen.getByRole("button", { name: "Statuses" }));
    expect(screen.getByText("Pending Review")).toBeInTheDocument();
    expect(screen.getByText("Approved / Active")).toBeInTheDocument();
  });

  test("SubscriptionInquiriesPanel views inquiry modal and deletes with confirmation", async () => {
    const sampleRow = {
      Id: 12,
      ReferenceId: "SUB-445566",
      FullName: "Amit Deshmukh",
      BusinessEmail: "amit@acmeind.com",
      CompanyName: "Acme Industrial Ltd",
      OfficialMobile: "9876543210",
      SelectedPlan: "Partial Investment + AMC",
      CustomisationLevel: "Moderate / Selective Customisation",
      UserCount: "11 - 25 Users",
      Requirement: "Need custom GST billing and inventory alerts.",
      CreatedAt: "2026-12-04T09:00:00.000Z",
    };

    global.fetch = jest.fn((url, opts) => {
      if (opts?.method === "POST" && String(url).includes("/reply")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, message: "Reply email sent successfully to amit@acmeind.com." }),
        });
      }
      if (opts?.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, message: "Subscription inquiry deleted successfully." }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: [sampleRow],
            pagination: { totalRecords: 1, totalPages: 1, currentPage: 1, limit: 10 },
          }),
      });
    });

    Swal.fire.mockResolvedValue({ isConfirmed: true });
    const onDeleted = jest.fn();

    render(<SubscriptionInquiriesPanel onUnauthorized={jest.fn()} onDeleted={onDeleted} />);

    await waitFor(() => {
      expect(screen.getByText("SUB-445566")).toBeInTheDocument();
    });
    expect(screen.getByText("Acme Industrial Ltd")).toBeInTheDocument();

    // Open View Modal & Reply via backend Email API
    fireEvent.click(screen.getByRole("button", { name: /View/i }));
    expect(screen.getByRole("dialog", { name: /Subscription Inquiry SUB-445566/i })).toBeInTheDocument();
    expect(screen.getByText("Need custom GST billing and inventory alerts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reply via Email/i }));
    fireEvent.change(screen.getByLabelText("Reply email message"), {
      target: { value: "Attached commercial proposal details for 15 users." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/subscription-inquiries/12/reply",
        expect.objectContaining({ method: "POST" })
      );
    });

    // Trigger Delete from modal
    fireEvent.click(screen.getByRole("button", { name: /Delete Inquiry/i }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/subscription-inquiries/12",
        expect.objectContaining({ method: "DELETE" })
      );
    });
    expect(onDeleted).toHaveBeenCalled();
  });

  test("handles two-step admin login with password step, OTP paste, and verification", async () => {
    const onAuthenticated = jest.fn();
    global.fetch = jest.fn((url) => {
      if (url === "/api/admin/login") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              requiresOtp: true,
              challengeToken: "challenge-jwt-123",
              maskedEmail: "a***n@synergy5m.com",
              expiresInSeconds: 300,
              resendCooldownSeconds: 30,
              message: "Verification code sent to your registered admin email.",
            }),
        });
      }
      if (url === "/api/admin/verify-otp") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              token: "final-admin-jwt-999",
              user: "admin",
            }),
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<AdminLogin2FA onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Enter verification code")).toBeInTheDocument();
    });
    expect(screen.getByText("a***n@synergy5m.com")).toBeInTheDocument();

    // Back button returns cleanly to Step 1 while keeping username
    fireEvent.click(screen.getByRole("button", { name: "Back to credentials" }));
    expect(screen.getByText("Sign in to the admin panel")).toBeInTheDocument();
    expect(screen.getByLabelText("Username or email")).toHaveValue("admin");

    // Continue back into Step 2 for OTP paste & verification
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(screen.getByText("Enter verification code")).toBeInTheDocument();
    });

    // Test paste across all 6 OTP cells
    const otpGroup = screen.getByRole("group", { name: "6-digit verification code" });
    fireEvent.paste(otpGroup, {
      clipboardData: { getData: () => "482910" },
    });

    expect(screen.getByLabelText("Verification digit 1 of 6")).toHaveValue("4");
    expect(screen.getByLabelText("Verification digit 6 of 6")).toHaveValue("0");

    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/verify-otp",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ challengeToken: "challenge-jwt-123", otp: "482910" }),
        })
      );
    });
    expect(onAuthenticated).toHaveBeenCalledWith("final-admin-jwt-999");
  });

  test("handles Forgot password OTP reset flow in AdminLogin2FA", async () => {
    global.fetch = jest.fn((url) => {
      if (url === "/api/admin/forgot-password") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              challengeToken: "reset-challenge-77",
              maskedEmail: "s***s@synergy5m.com",
              expiresInSeconds: 300,
              resendCooldownSeconds: 30,
              message: "Password reset verification code sent to your registered email.",
            }),
        });
      }
      if (url === "/api/admin/reset-password") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              username: "sales@synergy5m.com",
              message: "Password updated successfully. You can now sign in with your new password.",
            }),
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<AdminLogin2FA onAuthenticated={jest.fn()} />);

    fireEvent.change(screen.getByLabelText("Username or email"), {
      target: { value: "sales@synergy5m.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    expect(screen.getByText("Reset your password")).toBeInTheDocument();
    expect(screen.getByLabelText("Username or email")).toHaveValue("sales@synergy5m.com");

    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(screen.getByText("Create a new password")).toBeInTheDocument();
    });

    fireEvent.paste(screen.getByRole("group", { name: "6-digit verification code" }), {
      clipboardData: { getData: () => "654321" },
    });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "NewPass@2026" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "NewPass@2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/reset-password",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            challengeToken: "reset-challenge-77",
            otp: "654321",
            newPassword: "NewPass@2026",
            confirmPassword: "NewPass@2026",
          }),
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Sign in to the admin panel")).toBeInTheDocument();
    });
    expect(
      screen.getByText("Password updated successfully. You can now sign in with your new password.")
    ).toBeInTheDocument();
  });

  test("opens Change Password modal from AdminLayout sidebar and updates password", async () => {
    localStorage.setItem("admin_token", "valid-admin-jwt");
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, message: "Password changed successfully." }),
      })
    );

    render(
      <AdminLayout title="Dashboard" activeKey="dashboard" onLogout={jest.fn()}>
        <div>Content</div>
      </AdminLayout>
    );

    fireEvent.click(screen.getByRole("button", { name: "Change Password" }));
    expect(screen.getByRole("dialog", { name: /Change password/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "Sales@123" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "SalesNew@456" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "SalesNew@456" } });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/change-password",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            currentPassword: "Sales@123",
            newPassword: "SalesNew@456",
            confirmPassword: "SalesNew@456",
          }),
        })
      );
    });
    await waitFor(() => {
      expect(screen.getByText("Password changed successfully.")).toBeInTheDocument();
    });
  });
});
