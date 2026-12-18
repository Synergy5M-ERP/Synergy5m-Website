import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DpdpConsentField, DpdpLegalModal } from '../components/DpdpCompliance';

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn()
}));

describe('DPDP Act 2023 Compliance Components', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders itemized DPDP consent checkbox unchecked by default and opens legal tabs', () => {
    const onOpenLegal = jest.fn();
    render(
      <DpdpConsentField
        purpose="handling your enquiry"
        onOpenLegal={onOpenLegal}
      />
    );

    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeRequired();
    expect(screen.getByText(/Zero first-party tracking cookies are used/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Privacy Policy \(DPDP Notice\)/i }));
    expect(onOpenLegal).toHaveBeenCalledWith('privacy');

    fireEvent.click(screen.getByRole('button', { name: /Terms of Use/i }));
    expect(onOpenLegal).toHaveBeenCalledWith('terms');

    fireEvent.click(screen.getByRole('button', { name: /DPDP Data Rights Portal/i }));
    expect(onOpenLegal).toHaveBeenCalledWith('rights');
  });

  test('renders DPDP Privacy Policy, Terms of Use, and submits Data Principal request cleanly', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            success: true,
            referenceId: 'DPDP-12345678',
            message: 'Your DPDP Data Request has been logged under Reference DPDP-12345678.'
          })
      })
    );

    const onClose = jest.fn();
    render(<DpdpLegalModal isOpen={true} initialTab="privacy" onClose={onClose} />);

    // Default tab shows DPDP Act 2023 & Rules 2025 Privacy Notice, Zero Cookie statement & Consent Declaration
    expect(screen.getByText(/DPDP Act, 2023 Itemized Notice/i)).toBeInTheDocument();
    expect(screen.getAllByText(/DPDP Rules, 2025/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Zero First-Party Cookies/i)).toBeInTheDocument();
    expect(screen.getByText(/Data Protection Board of India/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Personal Data Consent Declaration/i })).toBeInTheDocument();

    // Switch to Terms of Use tab
    fireEvent.click(screen.getByRole('tab', { name: /Terms of Use/i }));
    expect(screen.getByText(/Commercial Intermediary & Confidentiality Terms/i)).toBeInTheDocument();

    // Switch to Data Rights & Grievance tab and submit a request
    fireEvent.click(screen.getByRole('tab', { name: /Data Rights & Grievance/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Kulkarni' } });
    fireEvent.change(screen.getByLabelText(/Registered \/ Business Email/i), {
      target: { value: 'rohan@example.com' }
    });
    fireEvent.change(screen.getByLabelText(/Request \/ Grievance Type/i), {
      target: { value: 'Erase / Delete Data' }
    });
    fireEvent.change(screen.getByLabelText(/Details of Request/i), {
      target: { value: 'Please erase my trial request contact details.' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit DPDP Request/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/privacy-request',
        expect.objectContaining({ method: 'POST' })
      );
      expect(
        screen.getByText(/Your DPDP Data Request has been logged under Reference DPDP-12345678/i)
      ).toBeInTheDocument();
    });

    // Escape key closes modal cleanly
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
