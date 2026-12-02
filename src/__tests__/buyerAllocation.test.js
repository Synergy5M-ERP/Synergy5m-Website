/**
 * Test Suite: Buyer Quota Allocation & Proforma Expiration Engine
 * Scope: Proportional Allocation, Final Landed Formulation, and 72-Hour Deadline
 */

describe('Buyer Quota Allocation & Proforma Expiration Engine', () => {
  // Proportional volume allocation formulation
  function generateBuyerAllocations({
    enquiries = [],
    winningQuote = {},
    platformFeePercent = 1.5,
    gstRate = 18.0
  }) {
    if (!Array.isArray(enquiries) || enquiries.length === 0) return [];

    const totalDemanded = enquiries.reduce((sum, e) => sum + (Number(e.requiredQuantity) || 0), 0);
    const supplierCapacity = Number(winningQuote.offeredQuantity || totalDemanded);
    const baseUnitPrice = Number(winningQuote.offeredUnitPrice || 0);
    const unitFreight = Boolean(winningQuote.freightIncluded) ? 0 : Number(winningQuote.freightCharges || 0);

    // Allocation ratio (1.0 if supplier supplies 100%, <1.0 if supplier supplies partial)
    const allocationRatio = totalDemanded > 0 ? Math.min(1.0, supplierCapacity / totalDemanded) : 1.0;

    // Platform fee and GST per unit
    const unitPlatformFee = Math.round((baseUnitPrice * (platformFeePercent / 100)) * 100) / 100;
    const taxableUnitPrice = baseUnitPrice + unitFreight;
    const unitGst = Math.round((taxableUnitPrice * (gstRate / 100)) * 100) / 100;
    const finalLandedUnitPrice = Math.round((taxableUnitPrice + unitPlatformFee + unitGst) * 100) / 100;

    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + 72 * 60 * 60 * 1000); // 72 Hours

    return enquiries.map(enq => {
      const demandedQty = Number(enq.requiredQuantity || 0);
      const allocatedQty = Math.round(demandedQty * allocationRatio * 100) / 100;
      const totalAllocatedValue = Math.round(allocatedQty * finalLandedUnitPrice * 100) / 100;

      return {
        allocationId: `ALLOC-2026-${enq.id}`,
        enquiryId: enq.id,
        buyerCompanyName: enq.companyName,
        demandedQty,
        allocatedQty,
        allocationRatio,
        unitBasePrice: baseUnitPrice,
        unitFreight,
        unitPlatformFee,
        unitGst,
        finalLandedUnitPrice,
        totalAllocatedValue,
        proformaStatus: 'Proforma Issued',
        proformaExpiresAt: expiresAt
      };
    });
  }

  const sampleEnquiries = [
    { id: 1, companyName: 'Buyer Alpha', requiredQuantity: 60 },
    { id: 2, companyName: 'Buyer Beta', requiredQuantity: 40 }
  ];

  test('allocates 100% volume when supplier capacity matches or exceeds total demand', () => {
    const quote = {
      offerReference: 'OFFER-100',
      offeredQuantity: 100, // Total demand is 100
      offeredUnitPrice: 90,
      freightIncluded: true,
      freightCharges: 0
    };

    const allocations = generateBuyerAllocations({
      enquiries: sampleEnquiries,
      winningQuote: quote,
      platformFeePercent: 1.5,
      gstRate: 18.0
    });

    expect(allocations).toHaveLength(2);
    expect(allocations[0].allocatedQty).toBe(60);
    expect(allocations[1].allocatedQty).toBe(40);
    expect(allocations[0].allocationRatio).toBe(1.0);
  });

  test('proportionally scales down buyer volume when supplier offers partial capacity', () => {
    const partialQuote = {
      offerReference: 'OFFER-050',
      offeredQuantity: 50, // Only 50 MT offered against 100 MT demanded (50% ratio)
      offeredUnitPrice: 90,
      freightIncluded: true,
      freightCharges: 0
    };

    const allocations = generateBuyerAllocations({
      enquiries: sampleEnquiries,
      winningQuote: partialQuote,
      platformFeePercent: 1.5,
      gstRate: 18.0
    });

    expect(allocations[0].allocatedQty).toBe(30); // 60 * 0.5 = 30 MT
    expect(allocations[1].allocatedQty).toBe(20); // 40 * 0.5 = 20 MT
    expect(allocations[0].allocationRatio).toBe(0.5);
  });

  test('calculates correct final landed unit price including compulsory platform fee and GST', () => {
    const quote = {
      offeredQuantity: 100,
      offeredUnitPrice: 100,
      freightIncluded: false,
      freightCharges: 10 // Taxable = 110
    };

    const allocations = generateBuyerAllocations({
      enquiries: sampleEnquiries,
      winningQuote: quote,
      platformFeePercent: 1.5, // 1.5% of 100 = 1.50
      gstRate: 18.0 // 18% of 110 = 19.80
    });

    // Final landed = 100 (base) + 10 (freight) + 1.50 (fee) + 19.80 (gst) = 131.30
    expect(allocations[0].unitPlatformFee).toBe(1.50);
    expect(allocations[0].unitGst).toBe(19.80);
    expect(allocations[0].finalLandedUnitPrice).toBe(131.30);
  });

  test('sets 72-hour expiration window on generated proformas', () => {
    const quote = { offeredQuantity: 100, offeredUnitPrice: 90 };
    const allocations = generateBuyerAllocations({
      enquiries: sampleEnquiries,
      winningQuote: quote
    });

    const now = new Date();
    const expiry = new Date(allocations[0].proformaExpiresAt);
    const diffHours = (expiry.getTime() - now.getTime()) / (1000 * 60 * 60);

    expect(Math.round(diffHours)).toBe(72);
  });
});
