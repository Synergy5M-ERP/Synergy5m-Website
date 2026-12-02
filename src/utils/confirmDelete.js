import Swal from 'sweetalert2';

/**
 * Prompt the user with a SweetAlert2 confirmation dialog before any delete action.
 * Returns true only if the user explicitly confirms deletion.
 */
export async function confirmDelete({
  title = 'Do you want to delete?',
  text = 'This action cannot be undone.',
  confirmButtonText = 'Yes, delete it!',
  cancelButtonText = 'Cancel'
} = {}) {
  const result = await Swal.fire({
    title,
    text,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#C4362E',
    cancelButtonColor: '#64748b',
    confirmButtonText,
    cancelButtonText,
    focusCancel: true
  });

  return Boolean(result && result.isConfirmed);
}

/**
 * Show a SweetAlert2 notification after a delete request completes.
 */
export function showDeleteAlert({ success, title, text }) {
  return Swal.fire({
    title: title || (success ? 'Deleted!' : 'Delete Failed'),
    text,
    icon: success ? 'success' : 'error',
    confirmButtonColor: '#0E7C86',
    ...(success ? { timer: 2000, timerProgressBar: true } : {})
  });
}
