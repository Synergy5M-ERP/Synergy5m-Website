import Swal from 'sweetalert2';
import { confirmDelete, showDeleteAlert } from '../utils/confirmDelete';

jest.mock('sweetalert2', () => ({
  fire: jest.fn()
}));

describe('confirmDelete SweetAlert2 helper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('asks "Do you want to delete?" with warning icon and returns true when confirmed', async () => {
    Swal.fire.mockResolvedValue({ isConfirmed: true });

    const confirmed = await confirmDelete({
      text: 'Do you want to delete "Caustic Soda"? This action cannot be undone.'
    });

    expect(confirmed).toBe(true);
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Do you want to delete?',
        text: 'Do you want to delete "Caustic Soda"? This action cannot be undone.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Yes, delete it!',
        cancelButtonText: 'Cancel'
      })
    );
  });

  test('returns false when user cancels deletion', async () => {
    Swal.fire.mockResolvedValue({ isConfirmed: false, isDismissed: true });

    const confirmed = await confirmDelete();
    expect(confirmed).toBe(false);
  });

  test('showDeleteAlert displays success and error SweetAlert notifications', async () => {
    Swal.fire.mockResolvedValue({ isConfirmed: true });

    await showDeleteAlert({ success: true, text: 'Removed cleanly' });
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Deleted!',
        text: 'Removed cleanly',
        icon: 'success'
      })
    );

    await showDeleteAlert({ success: false, text: 'Server error' });
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Delete Failed',
        text: 'Server error',
        icon: 'error'
      })
    );
  });
});
