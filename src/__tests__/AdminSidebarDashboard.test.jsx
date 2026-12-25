import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Swal from "sweetalert2";
import AdminLayout from "../components/AdminLayout";
import AdminDashboardOverview from "../components/AdminDashboardOverview";
import SubscriptionInquiriesPanel from "../components/SubscriptionInquiriesPanel";
import GlobalTradeConnectPanel from "../components/GlobalTradeConnectPanel";
import GlobalTradeSendProductPage from "../GlobalTradeSendProductPage";
import AdminLogin2FA from "../components/AdminLogin2FA";
import GlobalTradeSidebarLayout from "../components/GlobalTradeSidebarLayout";
import GlobalTradeFtaTariffsPage from "../GlobalTradeFtaTariffsPage";
import { validateHsCodeFormatAndChapter, searchWcoHsNomenclature, calculateFtaAmounts } from "../../services/hsnFtaValidator";
import { assessRulesOfOrigin, calculateDetailedLandedCost } from "../utils/ftaCalculations";
import {
  parsePercentageFromDutyString,
  parseDutyExpressionDetails,
  calculateStagedPreferentialRate,
  resolveBilateralFtaAgreement,
  autoFetchOfficialTariff,
  fetchEuTaricTariff,
} from "../../services/tariffApiClient";

jest.mock("sweetalert2", () => ({
  fire: jest.fn(),
}));

const mockNavigate = jest.fn();

jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: "7" }),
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
      "Subscription Inquiries",
      "Global Trade Connect",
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

    fireEvent.click(screen.getByTitle("Global Trade Connect"));
    expect(mockNavigate).toHaveBeenCalledWith("/admin/global-trade-connect");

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

  test("keeps AdminLayout sidebar branded as Synergy 5M without calling /api/erp/company-branding", () => {
    const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload = btoa(JSON.stringify({ username: "sales@synergy5m.com", role: "admin" }));
    localStorage.setItem("admin_token", `${header}.${payload}.sig`);

    global.fetch = jest.fn();

    render(
      <AdminLayout title="Dashboard" activeKey="dashboard" onLogout={jest.fn()}>
        <div>Workspace</div>
      </AdminLayout>
    );

    expect(screen.getByText("Synergy 5M")).toBeInTheDocument();
    expect(screen.getByText("S5")).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/erp/company-branding")
    );
  });

  test("GlobalTradeConnectPanel lists registrations, inspects detail, updates verification status, sends reply email, and deletes", async () => {
    localStorage.setItem("admin_token", "valid-admin-jwt");
    Swal.fire.mockResolvedValue({ isConfirmed: true });

    const sampleRow = {
      RegistrationId: 7,
      ReferenceId: "GTC-778899",
      CompanyLegalName: "Deccan Polymers Pvt Ltd",
      CountryOfRegistration: "India",
      CompanyEmail: "export@deccanpolymers.in",
      ContactNumber: "+91 9876543210",
      BusinessCategories: "Manufacturer, Exporter",
      VerificationStatus: "Registration Submitted",
      ProductCount: 1,
      CountryCount: 2,
      CreatedAt: "2026-12-23T08:00:00Z",
    };

    const sampleDetail = {
      registration: {
        ...sampleRow,
        Website: "https://deccanpolymers.in",
        KeyManagementContact: "Rajesh Kulkarni",
        RegisteredAddress: "Pune, Maharashtra",
        indianCompliance: { gstin: "27ABCDE1234F1Z5", iec: "AAACD1234E" },
        intlCompliance: {},
        commercialTerms: {
          currency: "USD",
          paymentTerms: ["LC at Sight"],
          incoterms: ["FOB", "CIF"],
        },
        businessDirections: ["Export"],
        preferredCountries: ["UAE", "Vietnam"],
        certifications: { selected: ["ISO 9001"] },
        verificationDocs: {
          companyProfile: [
            { originalName: "company_cert.pdf", filename: "company_cert-123.pdf" },
          ],
        },
      },
      products: [
        {
          ProductId: 101,
          ProductName: "PVC Resin K67",
          ProductCategory: "Industrial Polymers",
          HsCode: "39041000",
          ModelGrade: "K67 Suspension Grade",
          capacity: { monthlyCapacity: "500", moq: "25" },
          volumeFrequency: { uom: "MT" },
          attachments: [
            { originalName: "pvc_tds.pdf", filename: "pvc_tds-456.pdf" },
          ],
        },
      ],
      countryPreferences: [
        {
          PreferenceId: 201,
          PreferredCountry: "UAE",
          TradeAgreementGroup: "Bilateral FTAs / CEPAs / ECTAs",
        },
        {
          PreferenceId: 202,
          PreferredCountry: "Vietnam",
          TradeAgreementGroup: "ASEAN FTA & Singapore CECA",
        },
      ],
    };

    global.fetch = jest.fn((url, opts = {}) => {
      if (url.startsWith("/api/admin/global-trade-registrations?")) {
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
      }
      if (url === "/api/admin/global-trade-registrations/7" && (!opts.method || opts.method === "GET")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: sampleDetail }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7/status" && opts.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              status: "Company Verified",
              emailSent: true,
              message: 'Status updated to "Company Verified".',
            }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7/reply" && opts.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, message: "Email sent." }),
        });
      }
      if (url.startsWith("/api/admin/global-trade-registrations/7/matching-sellers")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              enteredCountries: ["UAE", "Vietnam"],
              indianRecipients: [
                {
                  targetKey: "pv:11",
                  sourceTable: "VendorDirectory",
                  companyName: "Bharat Plastics Pvt Ltd",
                  email: "exports@bharatplastics.in",
                  country: "India",
                  category: "Polymers",
                  matchesEnteredCountry: false,
                },
              ],
              internationalRecipients: [
                {
                  targetKey: "gtc:19",
                  sourceTable: "GlobalTrade",
                  companyName: "Gulf Resin Traders LLC",
                  email: "sales@gulfresin.ae",
                  country: "UAE",
                  category: "Polymers",
                  matchesEnteredCountry: true,
                },
              ],
              recipients: [
                {
                  targetKey: "gtc:19",
                  sourceTable: "GlobalTrade",
                  companyName: "Gulf Resin Traders LLC",
                  email: "sales@gulfresin.ae",
                  country: "UAE",
                },
              ],
            }),
        });
      }
      if (url === "/api/admin/global-trade-connect/validate-hsn-fta" && opts.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              tariffTableExists: true,
              results: [
                {
                  productId: 101,
                  productName: "PVC Resin K67",
                  validation: {
                    isValid: true,
                    normalizedHs6: "390410",
                    chapter: "39",
                    chapterTitle: "Plastics and articles thereof",
                    hsDescription: "Vinyl chloride polymers; poly(vinyl chloride)",
                    issues: [],
                  },
                  matchedTariffs: [
                    {
                      TariffId: 1,
                      HsCode: "390410",
                      HsDescription: "PVC Polymer",
                      FtaAgreement: "India-UAE CEPA",
                      NormalDutyPct: 5,
                      PreferentialFtaPct: 0,
                      OriginRule: "CTH + 40% RVC",
                    },
                  ],
                },
              ],
            }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7/send-product-details" && opts.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              sentCount: 1,
              message: "Product details dispatched to 1 seller/counterparty email(s).",
            }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7" && opts.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, message: "Deleted." }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
    });

    const onUpdated = jest.fn();
    render(<GlobalTradeConnectPanel onUnauthorized={jest.fn()} onUpdated={onUpdated} />);

    await waitFor(() => {
      expect(screen.getByText("Deccan Polymers Pvt Ltd")).toBeInTheDocument();
    });
    expect(screen.getByText("GTC-778899")).toBeInTheDocument();

    // Open Detail View
    fireEvent.click(screen.getByRole("button", { name: /View/i }));
    await waitFor(() => {
      expect(screen.getByText("PVC Resin K67")).toBeInTheDocument();
    });
    expect(screen.getByText("39041000")).toBeInTheDocument();
    expect(screen.getByText(/Bilateral FTAs \/ CEPAs \/ ECTAs/)).toBeInTheDocument();
    expect(screen.getByText(/ASEAN FTA & Singapore CECA/)).toBeInTheDocument();
    expect(screen.getByText(/company_cert\.pdf/)).toBeInTheDocument();

    // Update Verification Status -> Company Verified
    fireEvent.click(screen.getByRole("button", { name: "Company Verified" }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/global-trade-registrations/7/status",
        expect.objectContaining({ method: "PATCH" })
      );
    });
    expect(onUpdated).toHaveBeenCalled();

    // Send Reply / Approval Email
    fireEvent.click(screen.getByRole("button", { name: /Reply \/ Approve via Email/i }));
    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/global-trade-registrations/7/reply",
        expect.objectContaining({ method: "POST" })
      );
    });

    // Clicking Send Product Details navigates to dedicated two-column India / International dispatch page
    fireEvent.click(screen.getByRole("button", { name: /Send Product Details/i }));
    expect(mockNavigate).toHaveBeenCalledWith(
      "/admin/global-trade-connect/7/send-product-details"
    );

    // Re-open detail modal to verify Delete Registration still works
    fireEvent.click(screen.getByRole("button", { name: /View/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Delete Registration/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Delete Registration/i }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/global-trade-registrations/7",
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });

  test("GlobalTradeSendProductPage renders Indian and International sides with dedicated Send Email buttons", async () => {
    const sampleDetail = {
      registration: {
        RegistrationId: 7,
        ReferenceId: "GTC-778899",
        CompanyLegalName: "Deccan Polymers Pvt Ltd",
        CountryOfRegistration: "India",
        BusinessCategories: "Manufacturer, Exporter",
        VerificationStatus: "Company Verified",
        CommercialTermsJson: JSON.stringify({ currency: "USD", incoterms: ["FOB", "CIF"] }),
      },
      products: [
        {
          ProductId: 101,
          ProductName: "PVC Resin K67",
          ProductCategory: "Polymers",
          HsCode: "390410",
        },
      ],
    };

    global.fetch = jest.fn((url, opts = {}) => {
      if (url.startsWith("/api/admin/global-trade-registrations?")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [sampleDetail.registration],
              pagination: { totalRecords: 1, totalPages: 1, currentPage: 1, limit: 100 },
            }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7" && (!opts.method || opts.method === "GET")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: sampleDetail }),
        });
      }
      if (url.startsWith("/api/admin/global-trade-registrations/7/matching-sellers")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              enteredCountries: ["UAE", "Vietnam"],
              indianRecipients: [
                {
                  targetKey: "pv:11",
                  sourceTable: "VendorDirectory",
                  companyName: "Bharat Plastics Pvt Ltd",
                  email: "exports@bharatplastics.in",
                  country: "India",
                  category: "Polymers",
                  matchesEnteredCountry: false,
                },
              ],
              internationalRecipients: [
                {
                  targetKey: "gtc:19",
                  sourceTable: "GlobalTrade",
                  companyName: "Gulf Resin Traders LLC",
                  email: "sales@gulfresin.ae",
                  country: "UAE",
                  category: "Polymers",
                  matchesEnteredCountry: true,
                },
              ],
            }),
        });
      }
      if (url === "/api/admin/global-trade-connect/validate-hsn-fta" && opts.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              tariffTableExists: true,
              results: [
                {
                  productId: 101,
                  productName: "PVC Resin K67",
                  validation: {
                    isValid: true,
                    normalizedHs6: "390410",
                    chapter: "39",
                    chapterTitle: "Plastics and articles thereof",
                    hsDescription: "Vinyl chloride polymers; poly(vinyl chloride)",
                    issues: [],
                  },
                  matchedTariffs: [
                    {
                      TariffId: 1,
                      HsCode: "390410",
                      HsDescription: "PVC Polymer",
                      FtaAgreement: "India-UAE CEPA",
                      NormalDutyPct: 5,
                      PreferentialFtaPct: 0,
                      OriginRule: "CTH + 40% RVC",
                    },
                  ],
                },
              ],
            }),
        });
      }
      if (url === "/api/admin/global-trade-registrations/7/send-product-details" && opts.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              sentCount: 1,
              message: "Product details dispatched to 1 seller/counterparty email(s).",
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
    });

    render(<GlobalTradeSendProductPage />);

    await waitFor(
      () => {
        expect(screen.getByText("Bharat Plastics Pvt Ltd")).toBeInTheDocument();
        expect(screen.getByText("Gulf Resin Traders LLC")).toBeInTheDocument();
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/admin/global-trade-connect/validate-hsn-fta",
          expect.objectContaining({ method: "POST" })
        );
      },
      { timeout: 5000 }
    );

    // Send on International side (pre-checked entered country match gtc:19)
    fireEvent.click(screen.getByRole("button", { name: /Send Email \(International\)/i }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/admin/global-trade-registrations/7/send-product-details",
        expect.objectContaining({ method: "POST" })
      );
    });
    const intlCall = global.fetch.mock.calls.find(
      ([u]) => u === "/api/admin/global-trade-registrations/7/send-product-details"
    );
    const intlBody = JSON.parse(intlCall[1].body);
    expect(intlBody.productIds).toEqual([101]);
    expect(intlBody.recipientKeys).toEqual(["gtc:19"]);
    expect(intlBody.sideLabel).toBe("International");
    expect(intlBody.ftaDetails[0]).toEqual(
      expect.objectContaining({
        productId: 101,
        hsCode: "390410",
        ftaAgreement: "India-UAE CEPA",
        normalDutyPct: "5",
        preferentialFtaPct: "0",
      })
    );

    // Select Indian counterparty and click Send Email (India)
    fireEvent.click(screen.getByLabelText("Select Indian seller Bharat Plastics Pvt Ltd"));
    fireEvent.click(screen.getByRole("button", { name: /Send Email \(India\)/i }));
    await waitFor(() => {
      const postCalls = global.fetch.mock.calls.filter(
        ([u]) => u === "/api/admin/global-trade-registrations/7/send-product-details"
      );
      expect(postCalls.length).toBe(2);
      const indBody = JSON.parse(postCalls[1][1].body);
      expect(indBody.recipientKeys).toEqual(["pv:11"]);
      expect(indBody.targetCountries).toEqual(["India"]);
      expect(indBody.sideLabel).toBe("India");
    });
  });

  test("GlobalTradeSidebarLayout renders isolated Global Trade sidebar items (Vendor List, Send Enquiry, Admin Panel)", () => {
    render(
      <GlobalTradeSidebarLayout title="Global Trade Connect — Vendor List" activeKey="vendors">
        <div>Vendor Table Body</div>
      </GlobalTradeSidebarLayout>
    );

    expect(screen.getByText("Vendor List")).toBeInTheDocument();
    expect(screen.getByText("Send Enquiry")).toBeInTheDocument();
    expect(screen.getByText("Admin Panel")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Send Enquiry"));
    expect(mockNavigate).toHaveBeenCalledWith("/admin/global-trade-connect/send-enquiry");

    fireEvent.click(screen.getByTitle("Admin Panel"));
    expect(mockNavigate).toHaveBeenCalledWith("/admin");
  });

  test("hsnFtaValidator validates WCO HS chapters, rejects invalid/dummy codes, and calculates FTA savings", () => {
    const valid = validateHsCodeFormatAndChapter("390410", "39041000");
    expect(valid.isValid).toBe(true);
    expect(valid.chapter).toBe("39");

    const reservedCh = validateHsCodeFormatAndChapter("770100");
    expect(reservedCh.isValid).toBe(false);
    expect(reservedCh.issues[0]).toMatch(/Chapter 77 is reserved/i);

    const dummy = validateHsCodeFormatAndChapter("123456");
    expect(dummy.isValid).toBe(false);

    const fakeInk = validateHsCodeFormatAndChapter("567567", "", { productName: "ink" });
    expect(fakeInk.isValid).toBe(false);
    expect(fakeInk.issues.join(" ")).toMatch(/Heading 5675 does not exist/i);
    expect(fakeInk.suggestions.some((s) => s.hsCode === "321511")).toBe(true);

    const mismatchInk = validateHsCodeFormatAndChapter("560121", "", { productName: "ink" });
    expect(mismatchInk.isValid).toBe(true);
    expect(mismatchInk.warnings.length).toBeGreaterThan(0);

    const realInk = validateHsCodeFormatAndChapter("321511", "", { productName: "ink" });
    expect(realInk.isValid).toBe(true);
    expect(realInk.warnings.length).toBe(0);

    const maMatches = searchWcoHsNomenclature("ma", 10);
    expect(maMatches.length).toBeGreaterThan(0);
    expect(maMatches.every((m) => /^\d{6}$/.test(m.hsCode) && m.description.toLowerCase().includes("ma"))).toBe(true);

    // 8-digit ITC-HS / national tariff code search & validation preserves full 8 digits
    const eightDigitCheck = validateHsCodeFormatAndChapter("39041090");
    expect(eightDigitCheck.isValid).toBe(true);
    expect(eightDigitCheck.normalizedHs6).toBe("390410");
    expect(eightDigitCheck.normalizedHs8).toBe("39041090");

    const eightDigitSearch = searchWcoHsNomenclature("39041090", 5);
    expect(eightDigitSearch.length).toBe(1);
    expect(eightDigitSearch[0].hsCode).toBe("39041090");
    expect(eightDigitSearch[0].parentHs6).toBe("390410");

    const calc = calculateFtaAmounts({
      customsValue: 100000,
      normalDutyPct: 5,
      preferentialFtaPct: 0,
    });
    expect(calc.hasCalculatedAmounts).toBe(true);
    expect(calc.normalDutyAmount).toBe(5000);
    expect(calc.ftaDutyAmount).toBe(0);
    expect(calc.ftaSavingsAmount).toBe(5000);

    expect(parsePercentageFromDutyString("6.5%")).toBe(6.5);
    expect(parsePercentageFromDutyString("Free")).toBe(0);
    expect(parsePercentageFromDutyString("$1.20/kg")).toBeNull();

    // Parse EU TARIC Specific & Compound Duty expressions (e.g. France 11081200 Maize starch)
    const specDuty = parseDutyExpressionDetails("166.00 EUR / 1000 kg");
    expect(specDuty.dutyCalculationType).toBe("Specific (Per Unit)");
    expect(specDuty.specificAmount).toBe(166);
    expect(specDuty.adValoremPct).toBe(0);

    const compDuty = parseDutyExpressionDetails("6.5% + 12.00 EUR / 100 kg");
    expect(compDuty.dutyCalculationType).toBe("Compound");
    expect(compDuty.adValoremPct).toBe(6.5);
    expect(compDuty.specificAmount).toBe(12);

    // Bidirectional bilateral India FTA corridor resolution (e.g. uae -> India AND India -> uae)
    const uaeToIndia = resolveBilateralFtaAgreement("uae", "India");
    expect(uaeToIndia.exportCanonical).toBe("UAE");
    expect(uaeToIndia.importCanonical).toBe("India");
    expect(uaeToIndia.ftaAgreement).toBe("India-UAE CEPA");
    expect(uaeToIndia.isOperational).toBe(true);
    expect(uaeToIndia.sourceReference).toMatch(/India-UAE CEPA/i);

    const indiaToAus = resolveBilateralFtaAgreement("India", "australia");
    expect(indiaToAus.ftaAgreement).toBe("India-Australia ECTA");
  });

  test("GlobalTradeFtaTariffsPage shows connector status and auto-fills form via Official API Auto-Fetch", async () => {
    global.fetch = jest.fn((url) => {
      if (url === "/api/admin/global-trade-fta-tariffs/connectors") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              connectors: {
                usitcHts: { active: true },
                ukTradeTariff: { active: true },
                euTaric: { active: true },
                wtoTimeseries: { active: false },
              },
            }),
        });
      }
      if (url.startsWith("/api/admin/global-trade-connect/search-hs")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              results: [
                {
                  hsCode: "100590",
                  description: "Cereals; maize (corn), other than seed",
                  chapter: "10",
                },
                {
                  hsCode: "080450",
                  description: "Fruit, edible; guavas, mangoes and mangosteens",
                  chapter: "08",
                },
              ],
            }),
        });
      }
      if (url.startsWith("/api/admin/global-trade-fta-tariffs/auto-fetch")) {
        const isGermany = url.includes("importCountry=Germany");
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: isGermany
                ? {
                    hsCode: "392020",
                    hsDescription: "Biaxially oriented polypropylene film",
                    exportCountry: "India",
                    importCountry: "Germany",
                    normalDutyPct: 6.5,
                    preferentialFtaPct: 3,
                    ftaAgreement: "EU GSP - General arrangements",
                    originRule: "EU GSP Rules of Origin & REX / CoO apply",
                    sourceReference: "EU TARIC API (via GOV.UK /xi/api/v2)",
                    apiUsed: "EU TARIC API (via GOV.UK /xi/api/v2)",
                    note: "EU TARIC CN 3920202150: MFN 6.50 %, Preferential: 3%.",
                  }
                : {
                    hsCode: "390410",
                    hsDescription: "Poly(vinyl chloride), not mixed with any other substances",
                    exportCountry: "India",
                    importCountry: "USA",
                    normalDutyPct: 6.5,
                    preferentialFtaPct: 0,
                    ftaAgreement: "US HTS Special",
                    originRule: "US HTS Rules of Origin",
                    sourceReference: "USITC HTS REST API",
                    apiUsed: "USITC HTS REST API",
                    note: "USITC HTS general rate: 6.5%.",
                  },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, tableMissing: false, data: [] }),
      });
    });

    render(<GlobalTradeFtaTariffsPage />);

    await waitFor(() => {
      expect(screen.getByText(/USITC HTS API \(USA\)/i)).toBeInTheDocument();
      expect(screen.getByText(/EU Access2Markets \/ TARIC API \(EU27\)/i)).toBeInTheDocument();
      expect(screen.getByText(/India \(ICEGATE \/ Indian Trade Portal Ref\)/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/HS \/ CN \/ TARIC Code \(6\/8\/10 digits\)/i), {
      target: { value: "ma" },
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Cereals; maize \(corn\)/i })).toBeInTheDocument();
    });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Cereals; maize \(corn\)/i }));
    expect(screen.getByLabelText(/HS \/ CN \/ TARIC Code \(6\/8\/10 digits\)/i).value).toBe("100590");

    fireEvent.change(screen.getByLabelText(/HS \/ CN \/ TARIC Code \(6\/8\/10 digits\)/i), {
      target: { value: "390410" },
    });
    const importCountryBox = screen.getByLabelText(/Import Country \*/i);
    fireEvent.focus(importCountryBox);
    fireEvent.change(importCountryBox, {
      target: { value: "United States" },
    });
    // Searchable dropdown should display matching option with API tag
    expect(screen.getByRole("option", { name: /United States/i })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("option", { name: /United States/i }));

    fireEvent.click(screen.getByRole("button", { name: /Auto-Fetch Official API/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/HS Description/i).value).toBe(
        "Poly(vinyl chloride), not mixed with any other substances"
      );
      expect(screen.getByLabelText(/Current Customs Duty \(MFN %\)/i).value).toBe("6.5");
      expect(screen.getByLabelText(/Duty After FTA Applied \(%\)/i).value).toBe("0");
    });

    // Switching Import Country to Germany clears old USA fields and auto-fetches EU TARIC rates
    fireEvent.change(screen.getByLabelText(/HS \/ CN \/ TARIC Code \(6\/8\/10 digits\)/i), {
      target: { value: "392020" },
    });
    fireEvent.change(screen.getByLabelText(/Import Country \*/i), {
      target: { value: "Germany" },
    });

    await waitFor(
      () => {
        expect(screen.getByLabelText(/FTA Agreement \*/i).value).toBe(
          "EU GSP - General arrangements"
        );
        expect(screen.getByLabelText(/Duty After FTA Applied \(%\)/i).value).toBe("3");
      },
      { timeout: 2500 }
    );

    // Extra audit/effective fields remain absent from default essential form
    expect(screen.queryByLabelText(/Expected Import Date/i)).not.toBeInTheDocument();

    // Live Duty Savings & Landed Cost Calculator automatically computes savings from fetched rates
    expect(screen.getByText(/Potential Customs Duty Savings:/i)).toBeInTheDocument();
  });

  test("assessRulesOfOrigin and calculateDetailedLandedCost enforce domain compliance rules", () => {
    const eligible = assessRulesOfOrigin({
      ruleType: "CTH + RVC Combined",
      rvcFormula: "Build-Down",
      rvcThresholdPct: 40,
      productHsCode: "392020",
      fobValue: 1000,
      nonOriginatingCost: 500,
      nonOriginatingHsCodes: "271019",
      cooAvailable: true,
      agreementOperational: true,
    });
    expect(eligible.outcome).toBe("Likely Eligible");
    expect(eligible.rvcPct).toBe(50);

    const sameHeading = assessRulesOfOrigin({
      ruleType: "CTH + RVC Combined",
      rvcThresholdPct: 40,
      productHsCode: "392020",
      fobValue: 1000,
      nonOriginatingCost: 200,
      nonOriginatingHsCodes: "392099",
      cooAvailable: true,
      agreementOperational: true,
    });
    expect(sameHeading.outcome).toBe("Not Eligible");

    const notOperational = assessRulesOfOrigin({
      ruleType: "Wholly Obtained (WO)",
      whollyObtained: true,
      cooAvailable: true,
      agreementOperational: false,
    });
    expect(notOperational.outcome).toBe("Manual Review Required");

    const landed = calculateDetailedLandedCost({
      customsValue: 100000,
      normalDutyPct: 6.5,
      preferentialFtaPct: 3,
      additionalDutiesPct: 1,
      importVatPct: 19,
    });
    expect(landed.hasCalculated).toBe(true);
    expect(landed.normalCustomsDuty).toBe(6500);
    expect(landed.preferentialFtaDuty).toBe(3000);
    expect(landed.potentialDutySavings).toBe(3500);
    expect(landed.additionalDuties).toBe(1000);
    expect(landed.importVatWithoutFta).toBe(20425);
    expect(landed.importVatWithFta).toBe(19760);
    expect(landed.totalSavingsIncludingVat).toBe(4165);
  });

  test("autoFetchOfficialTariff returns official Indian portal links for India imports and EU Access2Markets link (not gov.uk) for EU imports", async () => {
    const prevWtoKey = process.env.WTO_API_KEY;
    delete process.env.WTO_API_KEY;
    const axios = require("axios");
    let getSpy;
    try {
      const uaeToIndia = await autoFetchOfficialTariff({
        hsCode: "390410",
        exportCountry: "UAE",
        importCountry: "India",
      });
      expect(uaeToIndia.ok).toBe(true);
      expect(uaeToIndia.data.ftaAgreement).toBe("India-UAE CEPA");
      expect(uaeToIndia.data.sourceUrl).toBe("https://indiantradeportal.in/");
      expect(uaeToIndia.data.sourceUrl).not.toContain(".gov.uk");
      expect(uaeToIndia.data.normalDutyPct).toBeNull();

      const usToIndia = await autoFetchOfficialTariff({
        hsCode: "847130",
        exportCountry: "USA",
        importCountry: "India",
      });
      expect(usToIndia.ok).toBe(true);
      expect(usToIndia.data.sourceUrl).toBe("https://www.icegate.gov.in/Webappl/index.jsp");
      expect(usToIndia.data.sourceUrl).not.toContain(".gov.uk");

      getSpy = jest.spyOn(axios, "get").mockImplementation(async (url) => {
        if (String(url).includes("/headings/1108")) {
          return {
            data: {
              included: [
                {
                  type: "commodity",
                  attributes: { declarable: true, goods_nomenclature_item_id: "1108120000", description: "Maize (corn) starch" },
                },
              ],
            },
          };
        }
        return {
          data: {
            data: { attributes: { description: "Maize (corn) starch" } },
            included: [
              { type: "measure", relationships: { measure_type: { data: { id: "103" } }, geographical_area: { data: { id: "1011" } }, duty_expression: { data: { id: "d1" } } } },
              { type: "duty_expression", id: "d1", attributes: { base: "166.00 EUR / 1000 kg" } },
              { type: "geographical_area", id: "1011", attributes: { description: "ERGA OMNES" } },
            ],
          },
        };
      });

      const euRes = await fetchEuTaricTariff("11081200", "India", "France", "India", "2026-12-24");
      expect(euRes.sourceName).toBe("European Commission Access2Markets / EU TARIC");
      expect(euRes.sourceUrl).toBe(
        "https://trade.ec.europa.eu/access-to-markets/en/results?product=110812&origin=IN&destination=FR"
      );
      expect(euRes.sourceUrl).not.toContain(".gov.uk");
      expect(euRes.specificDutyText).toBe("166.00 EUR / 1000 kg");
      // Never convert Specific-only duty data to 0%
      expect(euRes.normalDutyPct).toBeNull();
      expect(euRes.preferentialFtaPct).toBeNull();
      expect(Array.isArray(euRes.matchedCommodities)).toBe(true);
      expect(euRes.matchedCommodities.length).toBe(1);

      const hs10Check = validateHsCodeFormatAndChapter("3920202150");
      expect(hs10Check.isValid).toBe(true);
      expect(hs10Check.normalizedHs10).toBe("3920202150");

      const hs6Check = validateHsCodeFormatAndChapter("392020");
      expect(hs6Check.isValid).toBe(true);
      expect(hs6Check.precisionWarning).toMatch(/8\/10-digit/i);

      // India -> UAE CEPA Annex 2B check (must NOT use India Notification 22/2022-Customs or fake 0%)
      const inToUae = await autoFetchOfficialTariff({
        hsCode: "390410",
        exportCountry: "India",
        importCountry: "UAE",
        asOfDate: "2026-12-24",
      });
      expect(inToUae.ok).toBe(true);
      expect(inToUae.data.ftaAgreement).toBe("India-UAE CEPA");
      expect(inToUae.data.sourceAgency).toBe("UAE Ministry of Economy (MOEC)");
      expect(inToUae.data.sourceUrl).toBe("https://tradestatfta.moec.gov.ae/");
      expect(inToUae.data.sourceReference).toMatch(/Annex 2B/i);
      expect(inToUae.data.sourceReference).not.toMatch(/22\/2022/i);
      expect(inToUae.data.normalDutyPct).toBeNull();
      expect(inToUae.data.preferentialFtaPct).toBeNull();
      expect(inToUae.data.verificationStatus).toBe("Pending Verification");
      expect(inToUae.data.stageDiagnostics.hsClassification.status).toBe("ok");
      expect(inToUae.data.stageDiagnostics.agreementMatching.status).toBe("ok");
      expect(inToUae.data.stageDiagnostics.tariffLookup.status).toBe("unavailable");

      // Staging schedule calculations
      expect(
        calculateStagedPreferentialRate({
          baseMfnRate: 5,
          stagingCategory: "Category A (Immediate Elimination)",
          agreementEifDate: "2022-05-01",
          expectedImportDate: "2026-12-24",
        }).preferentialRate
      ).toBe(0);
      expect(
        calculateStagedPreferentialRate({
          baseMfnRate: 5,
          stagingCategory: "Category C (5-Year)",
          agreementEifDate: "2022-05-01",
          expectedImportDate: "2024-06-01",
        }).preferentialRate
      ).toBe(2);
      expect(
        calculateStagedPreferentialRate({
          baseMfnRate: 5,
          stagingCategory: "Excluded",
          agreementEifDate: "2022-05-01",
          expectedImportDate: "2026-12-24",
        }).preferentialRate
      ).toBe(5);
      expect(
        calculateStagedPreferentialRate({
          baseMfnRate: null,
          stagingCategory: "Category A",
          agreementEifDate: "2022-05-01",
          expectedImportDate: "2026-12-24",
        }).preferentialRate
      ).toBeNull();
    } finally {
      if (getSpy) getSpy.mockRestore();
      if (prevWtoKey !== undefined) process.env.WTO_API_KEY = prevWtoKey;
    }
  });
});
