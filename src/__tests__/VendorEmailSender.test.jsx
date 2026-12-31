import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import VendorEmailSender from "../VendorEmailSender";

jest.mock("quill", () => {
  return class MockQuill {
    constructor() {
      this.root = { innerHTML: "" };
    }
    on() {}
    getSelection() {
      return { index: 0 };
    }
    getLength() {
      return 0;
    }
    insertText() {}
    get clipboard() {
      return { dangerouslyPasteHTML: () => {} };
    }
  };
});

const mockNavigate = jest.fn();
const mockLocation = { state: null };

jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

describe("VendorEmailSender — Update Vendor Email", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  test("opens Update Vendor Email window, displays Old Email and New Email, and updates Potential_Vendor via PATCH", async () => {
    const initialVendors = [
      {
        Id: 42,
        Company_Name: "Acme Polymers Ltd",
        Email: "old@acmepolymers.com",
        industry: "Plastics",
        Category: "Raw Material",
      },
      {
        Id: 43,
        Company_Name: "Apex Chemicals",
        Email: "sales@apexchem.in",
        industry: "Chemicals",
        Category: "Solvents",
      },
    ];

    global.fetch = jest.fn((url, options) => {
      if (url === "/api/email-templates") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, templates: [] }),
        });
      }
      if (url === "/api/vendor-filters") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              industries: ["Plastics", "Chemicals"],
              categories: ["Raw Material", "Solvents"],
            }),
        });
      }
      if (String(url).startsWith("/api/vendors?")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: initialVendors }),
        });
      }
      if (url === "/api/vendors") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: initialVendors }),
        });
      }
      if (url === "/api/vendors/42/email" && options?.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              message: "Updated email for Acme Polymers Ltd from old@acmepolymers.com to updated@acmepolymers.com.",
              data: {
                Id: 42,
                Company_Name: "Acme Polymers Ltd",
                Email: "updated@acmepolymers.com",
                oldEmail: "old@acmepolymers.com",
                industry: "Plastics",
                Category: "Raw Material",
              },
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
    });

    render(<VendorEmailSender />);

    await screen.findByText("Acme Polymers Ltd");

    const openBtn = await screen.findByRole("button", { name: /Update Vendor Email/i });
    fireEvent.click(openBtn);

    const dialog = await screen.findByRole("dialog", { name: /Update Vendor Email Window/i });
    await waitFor(() => {
      expect(within(dialog).getByText("Acme Polymers Ltd")).toBeInTheDocument();
      expect(within(dialog).getByText("old@acmepolymers.com")).toBeInTheDocument();
      expect(within(dialog).getByText("Plastics")).toBeInTheDocument();
      expect(within(dialog).getByText("Raw Material")).toBeInTheDocument();
    });

    const editButtons = within(dialog).getAllByRole("button", { name: /Edit Email/i });
    fireEvent.click(editButtons[0]);

    const oldEmailField = within(dialog).getByLabelText(/Old Email/i);
    expect(oldEmailField).toHaveValue("old@acmepolymers.com");
    expect(oldEmailField).toHaveAttribute("readonly");

    const newEmailField = within(dialog).getByLabelText(/New Email \*/i);
    fireEvent.change(newEmailField, { target: { value: "updated@acmepolymers.com" } });

    fireEvent.click(within(dialog).getByRole("button", { name: /^Update Email$/i }));

    await waitFor(() => {
      const patchCall = global.fetch.mock.calls.find(
        ([u, opts]) => u === "/api/vendors/42/email" && opts?.method === "PATCH"
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body)).toEqual({ newEmail: "updated@acmepolymers.com" });
    });

    await waitFor(() => {
      expect(within(dialog).getByText("updated@acmepolymers.com")).toBeInTheDocument();
      expect(screen.getAllByText("updated@acmepolymers.com").length).toBeGreaterThanOrEqual(2);
    });
  });
});
