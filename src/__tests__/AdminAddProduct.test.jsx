import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Swal from 'sweetalert2';
import AdminAddProduct from '../AdminAddProduct';

jest.mock('sweetalert2', () => ({
  fire: jest.fn()
}));

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/admin/products', search: '' })
}));

const sampleProducts = [
  {
    id: 'PROD-101',
    publishedAt: '2026-11-15T10:00:00.000Z',
    productMaster: {
      productName: 'Caustic Soda Flakes',
      category: 'Industrial Chemicals',
      gradeVariant: '99% Pure Grade',
      sku: 'SYN-CSF-99',
      hsnCode: '28151110',
      shortDescription: 'High purity caustic soda flakes for industrial processing.',
      primaryImage: {
        name: 'caustic.png',
        size: '42 KB',
        url: 'data:image/png;base64,iVBORw0KGgo='
      },
      additionalImages: [],
      specifications: [{ key: 'Purity', value: '99% Min' }],
      uom: 'MT'
    },
    opportunity: {
      status: 'Open for Enquiries',
      enquiryOpeningDate: '2026-11-15T00:00:00.000Z',
      enquiryClosingDate: '2026-12-30T00:00:00.000Z',
      minEnquiryQuantity: 10,
      maxEnquiryQuantity: 100,
      sourcingOptions: ['Domestic', 'Import'],
      allowedImportOrigins: ['UAE'],
      defaultDeliveryWindow: '7-10 working days'
    }
  }
];

describe('AdminAddProduct View & Edit Product Workflow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.scrollTo = jest.fn();
  });

  function setupFetchMock(products = sampleProducts) {
    global.fetch = jest.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr === '/api/admin/products' && (!options.method || options.method === 'GET')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, data: products })
        });
      }
      if (urlStr === '/api/admin/products/PROD-101' && options.method === 'PUT') {
        const body = JSON.parse(options.body || '{}');
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, message: 'Product updated successfully.', data: body })
        });
      }
      if (urlStr === '/api/admin/products/PROD-101' && options.method === 'DELETE') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, message: 'Product removed from database' })
        });
      }
      if (urlStr.includes('/api/units')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(['MT', 'Kg', 'Liters'])
        });
      }
      if (urlStr.includes('/api/vendor-filters')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, categories: ['Industrial Chemicals', 'PVC Resin'] })
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: [] })
      });
    });
  }

  test('displays Edit button in View Products table, cards view, and View Product modal', async () => {
    setupFetchMock();
    render(<AdminAddProduct initialTab="table" />);

    await waitFor(() => {
      expect(screen.getByText('Caustic Soda Flakes')).toBeInTheDocument();
    });

    // Table view has View and Edit buttons
    expect(screen.getByRole('button', { name: /^View$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Edit$/i })).toBeInTheDocument();

    // Switch to Cards view and verify Edit button exists there too
    fireEvent.click(screen.getByTitle('Card / Cart Grid View'));
    expect(screen.getByRole('button', { name: /^View Details$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Edit$/i })).toBeInTheDocument();

    // Open View Details modal and verify Edit Product button in modal footer
    fireEvent.click(screen.getByRole('button', { name: /^View Details$/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit Product/i })).toBeInTheDocument();
  });

  test('prefills form from View Product modal Edit Product action and saves changes via PUT', async () => {
    setupFetchMock();
    render(<AdminAddProduct initialTab="table" />);

    await waitFor(() => {
      expect(screen.getByText('Caustic Soda Flakes')).toBeInTheDocument();
    });

    // Open View Product modal, then click Edit Product
    fireEvent.click(screen.getByRole('button', { name: /^View$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit Product/i }));

    // Modal closes and form switches to Edit mode with prefilled fields
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Edit Collective Buy Product')).toBeInTheDocument();
    expect(screen.getByText('ID: PROD-101')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Caustic Soda Flakes')).toBeInTheDocument();
    expect(screen.getByDisplayValue('99% Pure Grade')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-12-30')).toBeInTheDocument();

    // Modify product name and minimum quantity
    fireEvent.change(screen.getByLabelText(/Product Name/i), {
      target: { value: 'Caustic Soda Flakes (Updated)' }
    });
    fireEvent.change(screen.getByLabelText(/Min\. Enquiry Qty/i), {
      target: { value: '25' }
    });

    // Submit using Save Changes
    const saveButtons = screen.getAllByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    await waitFor(() => {
      const putCall = global.fetch.mock.calls.find(
        ([url, opts]) => url === '/api/admin/products/PROD-101' && opts?.method === 'PUT'
      );
      expect(putCall).toBeTruthy();
      const sentPayload = JSON.parse(putCall[1].body);
      expect(sentPayload.id).toBe('PROD-101');
      expect(sentPayload.productMaster.productName).toBe('Caustic Soda Flakes (Updated)');
      expect(sentPayload.opportunity.minEnquiryQuantity).toBe(25);
    });

    // Returns cleanly to View Products table
    await waitFor(() => {
      expect(screen.getByText('View and manage all active collective buy products.')).toBeInTheDocument();
    });
  });

  test('asks SweetAlert confirmation before deleting a product and deletes only when confirmed', async () => {
    setupFetchMock();
    Swal.fire.mockResolvedValueOnce({ isConfirmed: false });

    render(<AdminAddProduct initialTab="table" />);

    await waitFor(() => {
      expect(screen.getByText('Caustic Soda Flakes')).toBeInTheDocument();
    });

    // Click Delete button -> Cancel in SweetAlert -> no DELETE request sent
    fireEvent.click(screen.getByTitle('Delete Product'));

    await waitFor(() => {
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Do you want to delete?',
          icon: 'warning',
          showCancelButton: true
        })
      );
    });

    const cancelledDeleteCalls = global.fetch.mock.calls.filter(
      ([, opts]) => opts?.method === 'DELETE'
    );
    expect(cancelledDeleteCalls).toHaveLength(0);

    // Confirm deletion in SweetAlert -> DELETE request executed
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    fireEvent.click(screen.getByTitle('Delete Product'));

    await waitFor(() => {
      const confirmedDeleteCall = global.fetch.mock.calls.find(
        ([url, opts]) => url === '/api/admin/products/PROD-101' && opts?.method === 'DELETE'
      );
      expect(confirmedDeleteCall).toBeTruthy();
    });
  });
});
