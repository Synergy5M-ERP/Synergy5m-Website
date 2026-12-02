import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import VendorSupplyOfferForm from '../VendorSupplyOfferForm';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams()]
}));

describe('VendorSupplyOfferForm Packaging Type Dropdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  test('allows adding a custom packaging type into the dropdown and selecting it', () => {
    render(<VendorSupplyOfferForm />);

    const select = screen.getByLabelText('Packaging Type');
    expect(select).toHaveValue('Standard 25kg HDPE Bags');

    // Open custom packaging input via dropdown option
    fireEvent.change(select, { target: { value: '__CUSTOM__' } });

    const customInput = screen.getByLabelText('Custom Packaging Type');
    expect(customInput).toBeInTheDocument();

    // Empty add shows validation error
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByText(/Please enter a custom packaging type name\./i)).toBeInTheDocument();

    // Enter custom packaging and add it
    fireEvent.change(customInput, { target: { value: '50L HDPE Carboys' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    // Custom input closes, option exists in dropdown, and it is selected
    expect(screen.queryByLabelText('Custom Packaging Type')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Packaging Type')).toHaveValue('50L HDPE Carboys');
    expect(screen.getByRole('option', { name: '50L HDPE Carboys' })).toBeInTheDocument();
  });
});
