import React from 'react';
import { Navigate } from 'react-router-dom';

/**
 * Returns common Authorization headers with Bearer token
 */
export function getAuthHeaders(extraHeaders = {}) {
  const token = localStorage.getItem('admin_token');
  return {
    ...extraHeaders,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * Clears admin session credentials and redirects to /admin login
 */
export function clearAdminSession(navigate, state) {
  try {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_logged_in');
    localStorage.removeItem('erp_company_logo');
    localStorage.removeItem('erp_company_name');
  } catch {
    // Ignore storage errors
  }
  if (navigate) {
    navigate('/admin', state ? { replace: true, state } : { replace: true });
  } else {
    window.location.href = '/admin';
  }
}

/**
 * Global helper to handle token expiration or unauthorized responses
 */
export function handleAuthError(status, navigate) {
  if (status === 401 || status === 403) {
    clearAdminSession(navigate, { sessionExpired: true });
    return true;
  }
  return false;
}

/**
 * Route protection wrapper for administrative panels
 */
export default function AdminAuthGuard({ children }) {
  const token = localStorage.getItem('admin_token');
  const isLoggedIn = localStorage.getItem('admin_logged_in') === 'true';

  if (!token || !isLoggedIn) {
    return <Navigate to="/admin" replace />;
  }

  return children;
}
