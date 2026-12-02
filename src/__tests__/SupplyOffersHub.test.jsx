import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import SupplyOffersHub from '../SupplyOffersHub';

// Mock react-router-dom hooks and Link component
jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
  useSearchParams: () => [new URLSearchParams(), jest.fn()],
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>
}));

describe('SupplyOffersHub UI Component Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders initial loading state before API responds', () => {
    // Unresolved promise keeps component in loading state
    global.fetch = jest.fn(() => new Promise(() => {}));

    render(<SupplyOffersHub defaultTab="sent" />);

    // Verify loading indicator is present
    expect(screen.getByText(/Loading dispatched RFQ offers/i)).toBeInTheDocument();
  });

  test('renders empty state cleanly when zero RFQ records exist', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: [] })
      })
    );

    render(<SupplyOffersHub defaultTab="sent" />);

    await waitFor(() => {
      expect(screen.queryByText(/Loading dispatched RFQ offers/i)).not.toBeInTheDocument();
    });

    // Verify empty state display
    expect(screen.getByText(/No Dispatched RFQ Offers Found/i)).toBeInTheDocument();
  });

  test('gracefully handles network rejection without crashing', async () => {
    // When fetch fails, fetchHubData catches it and defaults to []
    global.fetch = jest.fn(() => Promise.reject(new Error('Connection failure')));

    render(<SupplyOffersHub defaultTab="sent" />);

    await waitFor(() => {
      expect(screen.queryByText(/Loading dispatched RFQ offers/i)).not.toBeInTheDocument();
    });

    // Verify graceful fallback to empty state
    expect(screen.getByText(/No Dispatched RFQ Offers Found/i)).toBeInTheDocument();
  });

  test('switches active tab cleanly between Sent, Submitted, and Commercial Evaluation', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: [] })
      })
    );

    render(<SupplyOffersHub defaultTab="sent" />);

    await waitFor(() => {
      expect(screen.queryByText(/Loading dispatched RFQ offers/i)).not.toBeInTheDocument();
    });

    // 1. Click "Submitted Offers" tab
    const submittedTabBtn = screen.getByRole('button', { name: /Submitted Offers/i });
    fireEvent.click(submittedTabBtn);

    // Verify submitted view rendered
    expect(screen.getByText(/No Submitted Offers Found/i)).toBeInTheDocument();

    // 2. Click "Commercial Evaluation (Step 5)" tab
    const evaluationTabBtn = screen.getByRole('button', { name: /Commercial Evaluation/i });
    fireEvent.click(evaluationTabBtn);

    // Verify evaluation hub view rendered
    expect(screen.getByText(/No sellers have submitted quotations yet/i)).toBeInTheDocument();
  });

  test('groups dispatched RFQs product-wise and shows vendor names with offered prices on Offers Submitted hover', async () => {
    const sentRows = [
      {
        Id: 1,
        RfqReference: 'RFQ-CB-2026-0001',
        ProductName: 'Soda Ash Dense',
        Category: 'Industrial Chemicals',
        Grade: '99.2%',
        TotalDemand: 100,
        Uom: 'MT',
        Destination: 'Pune',
        VendorName: 'Vendor Alpha',
        VendorEmail: 'alpha@example.com',
        SentAt: '2026-12-01T10:00:00Z'
      },
      {
        Id: 2,
        RfqReference: 'RFQ-CB-2026-0001',
        ProductName: 'Soda Ash Dense',
        Category: 'Industrial Chemicals',
        Grade: '99.2%',
        TotalDemand: 100,
        Uom: 'MT',
        Destination: 'Pune',
        VendorName: 'Vendor Beta',
        VendorEmail: 'beta@example.com',
        SentAt: '2026-12-01T10:05:00Z'
      }
    ];

    const submittedRows = [
      {
        Id: 11,
        OfferReference: 'OFF-11',
        RfqReference: 'RFQ-CB-2026-0001',
        ProductName: 'Soda Ash Dense',
        VendorName: 'Vendor Alpha',
        OfferedUnitPrice: 28500,
        OfferedQuantity: 100,
        Uom: 'MT',
        EstimatedTotalValue: 3363000,
        Status: 'Quotation Received'
      },
      {
        Id: 12,
        OfferReference: 'OFF-12',
        RfqReference: 'RFQ-CB-2026-0001',
        ProductName: 'Soda Ash Dense',
        VendorName: 'Vendor Beta',
        OfferedUnitPrice: 27900,
        OfferedQuantity: 100,
        Uom: 'MT',
        EstimatedTotalValue: 3292200,
        Status: 'Quotation Received'
      }
    ];

    global.fetch = jest.fn((url) => {
      if (String(url).includes('/api/supply-offers/sent')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: sentRows }) });
      }
      if (String(url).includes('/api/supply-offers/submitted')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: submittedRows }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: [] }) });
    });

    render(<SupplyOffersHub defaultTab="sent" />);

    await waitFor(() => {
      expect(screen.getByText('Soda Ash Dense')).toBeInTheDocument();
    });

    // Only 1 product-wise row rendered instead of 2 separate vendor rows
    expect(screen.getAllByText('RFQ-CB-2026-0001')).toHaveLength(1);
    expect(screen.getByText(/Sent to/i)).toBeInTheDocument();
    const offerBadgeText = screen
      .getAllByText(/Offers Submitted/i)
      .find((el) => el.closest('.soh-offer-hover-trigger'));
    expect(offerBadgeText).toBeInTheDocument();

    // Vendor names are not listed as separate vendor rows before hover
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    // Hover on the Offers Submitted badge -> shows popup with Vendor Name & Offered Price
    const hoverBadge = offerBadgeText.closest('.soh-offer-hover-trigger');
    fireEvent.mouseEnter(hoverBadge);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('Vendor Alpha');
    expect(tooltip).toHaveTextContent('₹28,500/MT');
    expect(tooltip).toHaveTextContent('Vendor Beta');
    expect(tooltip).toHaveTextContent('₹27,900/MT');

    fireEvent.mouseLeave(hoverBadge);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
