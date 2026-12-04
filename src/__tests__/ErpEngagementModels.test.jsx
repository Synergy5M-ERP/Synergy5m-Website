import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import ErpEngagementModels, { ERP_ENGAGEMENT_MODELS } from "../components/ErpEngagementModels";

describe("ErpEngagementModels", () => {
  test("renders costing header, cards, flip toggle, and Choose Plan callbacks", () => {
    const onSelectPlan = jest.fn();
    const { container } = render(<ErpEngagementModels onSelectPlan={onSelectPlan} />);

    expect(ERP_ENGAGEMENT_MODELS).toHaveLength(3);
    expect(container.querySelector("#subscription-plan")).toBeInTheDocument();
    expect(container.querySelector(".erp-ring-badge")).not.toBeInTheDocument();
    expect(container.querySelector(".erp-circle-badge")).not.toBeInTheDocument();

    // Costing header & plan titles
    expect(
      screen.getByText(/Flexible Commercial & Costing Models/i)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Partial Investment + AMC").length
    ).toBeGreaterThanOrEqual(1);

    // Card points & Option 3 branding items
    expect(screen.getByText("Maximum flexibility")).toBeInTheDocument();
    expect(
      screen.getAllByText("One-Time Development & Ownership").length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText("User-Based Monthly Subscription").length
    ).toBeGreaterThanOrEqual(1);
    ["Company Name", "Registered Address", "GST / Tax Details", "Company Logo"].forEach(
      (brandingItem) => {
        expect(screen.getByText(brandingItem)).toBeInTheDocument();
      }
    );

    // Choose Plan button invokes onSelectPlan without flipping the card
    const flipButton = screen.getByRole("button", {
      name: /Partial Investment \+ AMC — flip for key terms/i,
    });
    const chooseBtn = screen.getByRole("button", {
      name: "Choose Plan: Partial Investment + AMC",
    });

    expect(flipButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chooseBtn);
    expect(onSelectPlan).toHaveBeenCalledWith(
      expect.objectContaining({ id: "option-2", modelTitle: "Partial Investment + AMC" })
    );
    expect(flipButton).toHaveAttribute("aria-pressed", "false");

    // Clicking card itself toggles flip state
    fireEvent.click(flipButton);
    expect(flipButton).toHaveAttribute("aria-pressed", "true");
  });
});
