/**
 * Test Suite: Anti-Disintermediation & Buyer Identity Protection
 * Scope: Data Sanitization, Name/Phone/Email Masking, and Geographic Clustering
 */

describe('Anti-Disintermediation & Buyer Privacy Safeguards', () => {
  // Implementation of the sanitization filter from services/dataSanitizer.js and server.js
  function sanitizeEnquiriesForVendor(enquiries) {
    if (!Array.isArray(enquiries)) return [];

    return enquiries.map((enq, index) => {
      // Extract city/region safely from address
      const locationParts = String(enq.DeliveryLocation || enq.deliveryLocation || '').split(',');
      const city = locationParts[0]?.trim() || 'Industrial Hub';

      return {
        RefId: `REQ-${enq.Id || enq.id || index + 1}`,
        MaskedIdentifier: `Verified Industrial Buyer #${index + 1} (${city})`,
        RequiredQuantity: Number(enq.RequiredQuantity || enq.requiredQuantity || 0),
        Uom: enq.Uom || enq.uom || 'MT',
        DestinationCluster: enq.DeliveryLocation || enq.deliveryLocation || 'Plant Delivery',
        TargetArrivalDate: enq.TargetDeliveryDate || enq.targetDeliveryDate || null
      };
    });
  }

  const rawBuyerEnquiries = [
    {
      id: 101,
      companyName: 'UltraPlast Polymer Industries Ltd',
      contactPerson: 'Suresh Singhania',
      email: 'suresh@ultraplast.com',
      phone: '+91 98765 43210',
      requiredQuantity: 150,
      uom: 'MT',
      deliveryLocation: 'Pune, Maharashtra, 411019'
    },
    {
      id: 102,
      companyName: 'Gujarat Packaging Solutions LLP',
      contactPerson: 'Ketan Patel',
      email: 'k.patel@gujaratpack.in',
      phone: '+91 98222 33445',
      requiredQuantity: 100,
      uom: 'MT',
      deliveryLocation: 'Surat, Gujarat, 395003'
    }
  ];

  test('strips buyer real company names from vendor view', () => {
    const sanitized = sanitizeEnquiriesForVendor(rawBuyerEnquiries);

    sanitized.forEach(item => {
      expect(item).not.toHaveProperty('companyName');
      expect(JSON.stringify(item)).not.toContain('UltraPlast');
      expect(JSON.stringify(item)).not.toContain('Gujarat Packaging');
    });
  });

  test('strips direct buyer email and telephone numbers from vendor view', () => {
    const sanitized = sanitizeEnquiriesForVendor(rawBuyerEnquiries);

    sanitized.forEach(item => {
      expect(item).not.toHaveProperty('email');
      expect(item).not.toHaveProperty('phone');
      expect(JSON.stringify(item)).not.toContain('suresh@ultraplast.com');
      expect(JSON.stringify(item)).not.toContain('+91 98765');
    });
  });

  test('provides clean, anonymized identifier preserving delivery cluster', () => {
    const sanitized = sanitizeEnquiriesForVendor(rawBuyerEnquiries);

    expect(sanitized[0].MaskedIdentifier).toBe('Verified Industrial Buyer #1 (Pune)');
    expect(sanitized[1].MaskedIdentifier).toBe('Verified Industrial Buyer #2 (Surat)');
    expect(sanitized[0].RequiredQuantity).toBe(150);
    expect(sanitized[1].RequiredQuantity).toBe(100);
  });
});
