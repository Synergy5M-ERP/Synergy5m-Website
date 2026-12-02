import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import SupplyOfferViewPage from '../SupplyOfferViewPage';
import { computeOfferValuationBreakdown } from '../utils/offerValuation';

const mockNavigate = jest.fn();
let mockSearchParams = new URLSearchParams();
let mockParams = {};

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams],
  useParams: () => mockParams
}));

describe('SupplyOfferViewPage Not Found UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    mockParams = {};
  });

  test('renders animated Not Found screen when offerRef is missing', async () => {
    render(<SupplyOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText(/Quotation Not Found/i)).toBeInTheDocument();
    });

    expect(screen.getByText('We Have Nothing to Show Here')).toBeInTheDocument();
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Return Home/i })).toBeInTheDocument();
  });

  test('displays offerRef chip and Retry Lookup button when transient lookup fails, and retries fetch', async () => {
    mockParams = { offerRef: 'OFF-MISSING-99' };
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: false, message: 'Quotation record expired or deleted.' })
      })
    );

    render(<SupplyOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText('We Have Nothing to Show Here')).toBeInTheDocument();
    });

    expect(screen.getByText('Ref: OFF-MISSING-99')).toBeInTheDocument();
    expect(screen.getByText('Quotation record expired or deleted.')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Retry Lookup/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    const returnHomeBtn = await screen.findByRole('button', { name: /Return Home/i });
    fireEvent.click(returnHomeBtn);
    expect(mockNavigate).toHaveBeenCalledWith('/');
  });

  test('breaks down Platform Fee per unit vs total, Taxable Subtotal, GST, and Effective Rate accurately', async () => {
    const sampleQuote = {
      OfferReference: 'OFF-2026-0008',
      RfqReference: 'RFQ-CB-2026-0001',
      VendorName: 'Skant Healthcare Ltd',
      ProductName: 'Soda Ash Dense',
      OfferedQuantity: 20,
      TotalRequiredDemand: 20,
      Uom: 'MT',
      OfferedUnitPrice: 8600,
      Currency: 'INR',
      PriceBasis: 'FOR Destination',
      OtherCharges: 200,
      TotalBasicAmount: 172000,
      FreightIncluded: true,
      FreightCharges: 0,
      GstRate: '18%',
      GstAmount: 30996,
      EstimatedTotalValue: 203196
    };

    const breakdown = computeOfferValuationBreakdown(sampleQuote);
    expect(breakdown.platformFeePerUnit).toBe(10);
    expect(breakdown.taxableSubtotal).toBe(172200);
    expect(breakdown.effectiveUnitRate).toBe(8610);
    expect(breakdown.grandTotalValue).toBe(203196);

    mockParams = { offerRef: 'OFF-2026-0008' };
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: sampleQuote })
      })
    );

    render(<SupplyOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText('2. Commercial Valuation Breakdown')).toBeInTheDocument();
    });

    expect(screen.getByText('₹1,72,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹200.00')).toBeInTheDocument();
    expect(screen.getByText('₹10.00 / MT')).toBeInTheDocument();
    expect(screen.getByText('₹1,72,200.00')).toBeInTheDocument();
    expect(screen.getByText('Effective: ₹8,610.00/MT')).toBeInTheDocument();
    expect(screen.getByText('₹30,996.00')).toBeInTheDocument();
    expect(screen.getByText('₹2,03,196.00')).toBeInTheDocument();
  });

  test('computes ₹9/NOS platform fee on 30 NOS (total ₹270) rather than ₹270/NOS', () => {
    const breakdown = computeOfferValuationBreakdown({
      OfferedQuantity: 30,
      OfferedUnitPrice: 100,
      OtherCharges: 270,
      TotalBasicAmount: 3000,
      FreightIncluded: true,
      FreightCharges: 0,
      GstAmount: 588.6,
      EstimatedTotalValue: 3858.6
    });

    expect(breakdown.platformFeePerUnit).toBe(9);
    expect(breakdown.platformFeeTotal).toBe(270);
    expect(breakdown.taxableSubtotal).toBe(3270);
    expect(breakdown.effectiveUnitRate).toBe(109);
    expect(breakdown.grandTotalValue).toBe(3858.6);
  });
});
