import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import BuyerOfferViewPage from '../BuyerOfferViewPage';

jest.setTimeout(15000);

jest.mock('react-router-dom', () => ({
  useParams: () => ({ allocationId: 'ALLOC-2026-0001-2' }),
  useSearchParams: () => [new URLSearchParams(), jest.fn()],
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>
}));

describe('BuyerOfferViewPage Multi-Offer Linking, Negotiation & PDF View', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const sampleSecondOfferResponse = {
    success: true,
    data: {
      Id: 2,
      AllocationRef: 'ALLOC-2026-0001-2',
      EnquiryId: 1,
      RfqReference: 'RFQ-2026-101',
      ProductName: 'Soda Ash Dense',
      Category: 'Industrial Chemicals',
      Grade: '99.2% Min',
      BuyerCompanyName: 'Acme Glass Works',
      BuyerContactPerson: 'Rajesh Verma',
      DeliveryLocation: 'Pune, Maharashtra',
      Region: 'Domestic',
      TotalPoolDemand: 100,
      RequestedQuantity: 50,
      AllocatedQuantity: 50,
      Uom: 'MT',
      OfferedUnitPrice: 28500,
      Currency: 'INR',
      PriceBasis: 'FOR Destination',
      FreightIncluded: true,
      FreightCharges: 0,
      GstRate: '18%',
      GstAmount: 256500,
      TotalBasicAmount: 1425000,
      TotalEstimatedValue: 1681500,
      DeliveryLeadTimeDays: 5,
      SupplierPaymentTerms: '30 Days Credit',
      AdvancePaymentPercentage: 0,
      CreditPeriodDays: 30,
      OfferValidUntil: new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString(),
      Status: 'Offer Sent',
      OfferSequence: 2,
      PreviousAllocationRef: 'ALLOC-2026-0001-1',
      SourcingPartner: 'Verified Synergy5M Consortium Partner'
    },
    linkedOffers: [
      {
        Id: 1,
        AllocationRef: 'ALLOC-2026-0001-1',
        OfferSequence: 1,
        OfferedUnitPrice: 29200,
        Currency: 'INR',
        Uom: 'MT',
        TotalEstimatedValue: 1722800,
        DeliveryLeadTimeDays: 7,
        Status: 'Offer Sent'
      },
      {
        Id: 2,
        AllocationRef: 'ALLOC-2026-0001-2',
        OfferSequence: 2,
        PreviousAllocationRef: 'ALLOC-2026-0001-1',
        OfferedUnitPrice: 28500,
        Currency: 'INR',
        Uom: 'MT',
        TotalEstimatedValue: 1681500,
        DeliveryLeadTimeDays: 5,
        Status: 'Offer Sent'
      }
    ]
  };

  test('renders Offer #2 with cross-link to Offer #1 and PDF-visible Accept, Negotiation & Decline tracks', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(sampleSecondOfferResponse)
      })
    );

    render(<BuyerOfferViewPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/Acme Glass Works/i).length).toBeGreaterThan(0);
    });

    // 1. Cross-linked Offer #1 banner & link
    expect(screen.getByText(/Linked to Your 1st Offer \(#ALLOC-2026-0001-1\)/i)).toBeInTheDocument();
    const firstOfferLink = screen.getByRole('link', { name: /View 1st Offer \(#ALLOC-2026-0001-1\)/i });
    expect(firstOfferLink).toHaveAttribute('href', '/buyer/offer/ALLOC-2026-0001-1');

    // 2. Three interactive buyer action buttons
    expect(screen.getByRole('button', { name: /Accept Allocation & Confirm Order/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request Negotiation/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Decline Offer/i })).toBeInTheDocument();

    // 3. Print-visible PDF Decision, Negotiation & Sign-off box
    expect(screen.getByText(/Buyer Response, Negotiation & Decision Summary/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Accept Allocation Offer/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Negotiation \/ Accept for Negotiation/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. Decline Offer/i)).toBeInTheDocument();
  });

  test('allows buyer to submit a negotiation request with target price and remarks', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(sampleSecondOfferResponse)
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            success: true,
            status: 'Negotiation Requested',
            message: 'Your negotiation request has been submitted.'
          })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            ...sampleSecondOfferResponse,
            data: {
              ...sampleSecondOfferResponse.data,
              Status: 'Negotiation Requested',
              BuyerNegotiatedPrice: 27800,
              BuyerNegotiatedTerms: 'Need 45 days credit at Rs 27,800/MT',
              NegotiationStatus: 'Pending Review'
            }
          })
      });

    render(<BuyerOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Request Negotiation/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Request Negotiation/i }));

    const priceInput = screen.getByRole('spinbutton');
    fireEvent.change(priceInput, { target: { value: '27800' } });

    const remarksBox = screen.getByRole('textbox');
    fireEvent.change(remarksBox, { target: { value: 'Need 45 days credit at Rs 27,800/MT' } });

    fireEvent.click(screen.getByRole('button', { name: /Send Negotiation Request/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/buyer-allocations/respond',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            allocationRef: 'ALLOC-2026-0001-2',
            response: 'negotiate',
            remarks: 'Need 45 days credit at Rs 27,800/MT',
            negotiatedPrice: '27800',
            negotiatedTerms: 'Need 45 days credit at Rs 27,800/MT'
          })
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Negotiation Request Submitted \(Pending Review\)/i)).toBeInTheDocument();
    });
  });

  test('displays Accepted for Negotiation status cleanly in view and PDF summary', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ...sampleSecondOfferResponse,
            data: {
              ...sampleSecondOfferResponse.data,
              Status: 'Negotiation Accepted',
              OfferedUnitPrice: 27800,
              BuyerNegotiatedPrice: 27800,
              BuyerNegotiatedTerms: 'Requested ₹27,800/MT',
              AdminNegotiationResponse: 'Approved at ₹27,800/MT for immediate PO',
              NegotiationStatus: 'Accepted for Negotiation'
            }
          })
      })
    );

    render(<BuyerOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText(/Accepted for Negotiation — Updated Commercials Ready/i)).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Approved at ₹27,800\/MT for immediate PO/i).length).toBeGreaterThan(0);
  });

  test('allows buyer to approve a second quotation even when Option #1 is already approved (multi-approve) and masks seller PII', async () => {
    const multiApproveResponse = {
      ...sampleSecondOfferResponse,
      linkedOffers: [
        {
          ...sampleSecondOfferResponse.linkedOffers[0],
          Status: 'Accepted'
        },
        {
          ...sampleSecondOfferResponse.linkedOffers[1],
          Status: 'Offer Sent'
        }
      ]
    };

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(multiApproveResponse)
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: true, status: 'Accepted', message: 'Thank you! Option #2 approved.' })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            ...multiApproveResponse,
            data: { ...multiApproveResponse.data, Status: 'Accepted' }
          })
      });

    render(<BuyerOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve Option #2/i })).toBeInTheDocument();
    });

    // Strict anonymity check: no seller details anywhere
    expect(screen.queryByText(/SKANT HEALTHCARE/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Verified Synergy5M Consortium Partner/i).length).toBeGreaterThan(0);

    // Buyer clicks Approve Option #2 while Option #1 is already Accepted
    fireEvent.click(screen.getByRole('button', { name: /Approve Option #2/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Approve Option/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/buyer-allocations/respond',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            allocationRef: 'ALLOC-2026-0001-2',
            response: 'accept',
            remarks: '',
            approvedQuantity: '50'
          })
        })
      );
    });
  });

  test('renders Revised Quotation Ready verification banner when seller submits a revised offer', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ...sampleSecondOfferResponse,
            data: {
              ...sampleSecondOfferResponse.data,
              Status: 'Offer Sent',
              OfferedUnitPrice: 27900,
              NegotiationStatus: 'Revised Offer Ready',
              AdminNegotiationResponse: 'Supplier submitted revised quotation at ₹27,900/MT. Ready for buyer verification.'
            }
          })
      })
    );

    render(<BuyerOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText(/Revised Quotation Received — Please Verify & Confirm/i)).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Supplier submitted revised quotation at ₹27,900\/MT/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Accept Allocation & Confirm Order/i })).toBeInTheDocument();
  });
});
