import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Swal from "sweetalert2";
import GlobalTradeConnectSection from "../components/GlobalTradeConnectSection";
import GlobalTradeConnectModal from "../components/GlobalTradeConnectModal";

jest.mock("sweetalert2", () => ({
  fire: jest.fn(),
}));

jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn(),
}));

describe("Global Trade Connect 5th Module", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("renders Section 05 with blinking banner and triggers registration modal callback", () => {
    const onOpen = jest.fn();
    render(<GlobalTradeConnectSection onOpenRegistration={onOpen} />);

    expect(screen.getByText("05")).toBeInTheDocument();
    expect(screen.getByText("GLOBAL TRADE CONNECT")).toBeInTheDocument();
    const bannerBtn = screen.getByRole("button", {
      name: /We Are Actively Creating Global Trade Connect/i,
    });
    expect(bannerBtn).toBeInTheDocument();

    fireEvent.click(bannerBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test("validates 10-digit mno and 6-digit HSN, loads DB dropdowns, and submits FormData", async () => {
    const onClose = jest.fn();
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    global.fetch = jest.fn((url) => {
      if (url === "/api/enquiry-categories") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(["Industrial Polymers", "Specialty Chemicals"]),
        });
      }
      if (url === "/api/units") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(["Kg", "MT"]),
        });
      }
      if (url === "/api/currencies") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(["AED", "INR", "USD"]),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 201,
        json: () =>
          Promise.resolve({
            success: true,
            referenceId: "GTC-901234",
            message: "Thank you for registering!",
          }),
      });
    });

    render(<GlobalTradeConnectModal onClose={onClose} onOpenLegal={jest.fn()} />);

    // Step 1: Company & Role (verify India fields, switch to UAE, test 10-digit mobile validation)
    expect(screen.getByText(/Indian Company Statutory Credentials/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Country of Registration/i), {
      target: { value: "UAE" },
    });
    expect(screen.getByText(/International Company Tax & Trade Credentials/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Company Legal Name/i), {
      target: { value: "Gulf Polymer Exports LLC" },
    });
    // Immediately show inline validation error as user enters invalid email & non-10-digit mobile (before clicking Save)
    fireEvent.change(screen.getByLabelText(/Official Company Email/i), {
      target: { value: "invalid-email" },
    });
    expect(
      screen.getByText(/Please enter a valid Official Company Email/i)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Official Company Email/i), {
      target: { value: "trade@gulfpolymers.ae" },
    });
    expect(
      screen.queryByText(/Please enter a valid Official Company Email/i)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Manufacturer"));
    fireEvent.click(screen.getByLabelText("Exporter"));
    expect(screen.getByText("2 categories selected")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Contact Number/i), {
      target: { value: "5012345" },
    });
    expect(
      screen.getByText(/Mobile number must be 10 digits \(currently 7 digits\)/i)
    ).toBeInTheDocument();

    // Provide valid 10-digit mobile number -> inline error clears immediately
    fireEvent.change(screen.getByLabelText(/Contact Number/i), {
      target: { value: "5012345678" },
    });
    expect(
      screen.queryByText(/Mobile number must be 10 digits/i)
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Save & Next/i }));

    // Step 2: Product Portfolio (DB categories & UOM options, live 6 or 8-digit HSN validation)
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/enquiry-categories");
      expect(global.fetch).toHaveBeenCalledWith("/api/units");
      expect(global.fetch).toHaveBeenCalledWith("/api/currencies");
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Industrial Polymers" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Kg" })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("e.g. PVC Resin K67"), {
      target: { value: "PVC Resin K67" },
    });
    fireEvent.change(screen.getAllByLabelText(/Product Category/i)[0], {
      target: { value: "Industrial Polymers" },
    });
    fireEvent.change(screen.getAllByLabelText(/Unit \(UOM\)/i)[0], {
      target: { value: "Kg" },
    });

    // Inline error appears immediately on invalid 4-digit or 7-digit HSN without clicking Save
    const hsInput = screen.getByPlaceholderText(/e\.g\. 390410 or 39041000/i);
    fireEvent.change(hsInput, {
      target: { value: "3904" },
    });
    expect(
      screen.getByText(/HS Code must be a 6-digit or 8-digit number \(currently 4 digits\)/i)
    ).toBeInTheDocument();

    fireEvent.change(hsInput, {
      target: { value: "3904100" },
    });
    expect(
      screen.getByText(/HS Code must be a 6-digit or 8-digit number \(currently 7 digits\)/i)
    ).toBeInTheDocument();

    // Valid 8-digit HSN clears inline error immediately
    fireEvent.change(hsInput, {
      target: { value: "39041000" },
    });
    expect(
      screen.queryByText(/HS Code must be a 6-digit or 8-digit number/i)
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Save & Next/i }));

    // Step 3: Target Markets & Commercial Terms (FTA countries + DB Currency dropdown)
    fireEvent.click(screen.getByLabelText("UAE"));
    fireEvent.click(screen.getByLabelText("Vietnam"));
    fireEvent.click(screen.getByLabelText("Switzerland"));
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "AED" })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Preferred Currency/i), {
      target: { value: "USD" },
    });
    fireEvent.click(screen.getByLabelText("LC at Sight"));
    fireEvent.click(screen.getByLabelText("FOB"));
    fireEvent.click(screen.getByRole("button", { name: /Save & Next/i }));

    // Step 4: Consents & Submit
    expect(screen.getByText(/GLOBAL TRADE CONNECT — Company Registration Declaration/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getByLabelText(/I agree to the Platform Declaration and authorize Synergy5M LLP/i)
    );
    fireEvent.click(
      screen.getByLabelText(/I provide my free, specific, informed, and unambiguous consent/i)
    );

    fireEvent.click(screen.getByRole("button", { name: /Submit Global Trade Registration/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/global-trade-connect/register",
        expect.objectContaining({ method: "POST" })
      );
    });
    const postCall = global.fetch.mock.calls.find(
      ([reqUrl]) => reqUrl === "/api/global-trade-connect/register"
    );
    const submittedPayload = JSON.parse(postCall[1].body.get("payload"));
    expect(submittedPayload.company.legalName).toBe("Gulf Polymer Exports LLC");
    expect(submittedPayload.company.contactNumber).toBe("+971 5012345678");
    expect(submittedPayload.business.categories).toEqual(["Manufacturer", "Exporter"]);
    expect(submittedPayload.products[0].category).toBe("Industrial Polymers");
    expect(submittedPayload.products[0].hsCode).toBe("39041000");
    expect(submittedPayload.products[0].volume.uom).toBe("Kg");
    expect(submittedPayload.commercial.currency).toBe("USD");
    expect(submittedPayload.countries.selectedCountries).toContain("UAE");
    expect(submittedPayload.countries.selectedCountries).toContain("Vietnam");
    expect(submittedPayload.countries.selectedCountries).toContain("Switzerland");
    expect(submittedPayload.countries.priorityRankings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ country: "Vietnam", agreementGroup: "ASEAN FTA & Singapore CECA" }),
        expect.objectContaining({ country: "Switzerland", agreementGroup: "EFTA TEPA" }),
      ])
    );
    expect(submittedPayload.commercial.paymentTerms).toContain("LC at Sight");
    expect(submittedPayload.commercial.incoterms).toContain("FOB");
    expect(onClose).toHaveBeenCalled();
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: "success",
        title: "Global Trade Connect Registration Submitted",
      })
    );
  });
});
