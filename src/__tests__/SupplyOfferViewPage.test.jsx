import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import SupplyOfferViewPage from '../SupplyOfferViewPage';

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
      expect(screen.getByText('Quotation Not Found')).toBeInTheDocument();
    });

    expect(screen.getByText('Unable to Locate This Quotation')).toBeInTheDocument();
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go Back/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Return Home/i })).toBeInTheDocument();
  });

  test('displays offerRef chip and Retry Lookup button when quotation is not found, and retries fetch', async () => {
    mockParams = { offerRef: 'OFF-MISSING-99' };
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: false, message: 'Quotation record expired or deleted.' })
      })
    );

    render(<SupplyOfferViewPage />);

    await waitFor(() => {
      expect(screen.getByText('Unable to Locate This Quotation')).toBeInTheDocument();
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
});
