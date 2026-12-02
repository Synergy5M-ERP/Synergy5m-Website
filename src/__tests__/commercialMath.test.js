/**
 * Test Suite: Commercial Math & Financial Calculation Engine
 * Scope: Basic Value, Net Landed Unit Price, GST 18%, Compulsory Platform Fee, and Edge Cases
 */

describe('Commercial Math & Financial Calculations', () => {
  // Helper implementing the standard commercial calculation logic from VendorSupplyOfferForm & PRD
  function calculateCommercialSummary({
    unitPrice = 0,
    offeredQty = 0,
    freightScope = 'Extra', // 'Extra' | 'Included'
    freightAmount = 0,
    platformFeeRate = 1.5, // 1.5% default domestic
    gstRate = 18.0 // 18% default
  }) {
    const safeUnitPrice = Math.max(0, parseFloat(unitPrice) || 0);
    const safeQty = Math.max(0, parseFloat(offeredQty) || 0);
    const safeFreightAmount = freightScope === 'Extra' ? Math.max(0, parseFloat(freightAmount) || 0) : 0;
    const safeGstRate = Math.max(0, parseFloat(gstRate) || 0);

    const totalBasicAmount = Math.round(safeUnitPrice * safeQty * 100) / 100;
    const totalFreightAmount = Math.round(safeFreightAmount * safeQty * 100) / 100;
    
    // Platform fee calculated on basic amount
    const platformFeeTotal = Math.round((totalBasicAmount * (platformFeeRate / 100)) * 100) / 100;
    const platformFeePerUnit = safeQty > 0 ? Math.round((platformFeeTotal / safeQty) * 100) / 100 : 0;

    // GST applied on taxable value (Basic + Freight)
    const taxableAmount = totalBasicAmount + totalFreightAmount;
    const gstTotal = Math.round((taxableAmount * (safeGstRate / 100)) * 100) / 100;

    // Grand total
    const estimatedGrandTotal = Math.round((taxableAmount + platformFeeTotal + gstTotal) * 100) / 100;

    // Net Landed Unit Price (Excluding GST = Basic + Freight + Platform Fee)
    const netLandedUnitPrice = safeUnitPrice + safeFreightAmount + platformFeePerUnit;
    // Total Landed Unit Price (Including GST)
    const totalLandedUnitPrice = safeQty > 0 ? Math.round((estimatedGrandTotal / safeQty) * 100) / 100 : 0;

    return {
      totalBasicAmount,
      totalFreightAmount,
      platformFeeTotal,
      platformFeePerUnit,
      gstTotal,
      estimatedGrandTotal,
      netLandedUnitPrice,
      totalLandedUnitPrice
    };
  }

  describe('Happy Path Calculations', () => {
    test('calculates correct values for Ex-Works quote with extra freight and 18% GST', () => {
      // 100 MT of PVC Resin at ₹88/kg (₹88,000/MT) + ₹2,000/MT freight
      const result = calculateCommercialSummary({
        unitPrice: 88000,
        offeredQty: 100,
        freightScope: 'Extra',
        freightAmount: 2000,
        platformFeeRate: 1.5,
        gstRate: 18.0
      });

      expect(result.totalBasicAmount).toBe(8800000); // 88,000 * 100
      expect(result.totalFreightAmount).toBe(200000); // 2,000 * 100
      expect(result.platformFeeTotal).toBe(132000); // 1.5% of 8,800,000
      expect(result.platformFeePerUnit).toBe(1320); // 132,000 / 100
      expect(result.gstTotal).toBe(1620000); // 18% of (8.8M + 200k) = 18% of 9.0M
      expect(result.estimatedGrandTotal).toBe(10752000); // 9M + 132k + 1.62M
      expect(result.netLandedUnitPrice).toBe(91320); // 88,000 + 2,000 + 1,320
      expect(result.totalLandedUnitPrice).toBe(107520); // 10,752,000 / 100
    });

    test('calculates correct values for FOR Destination quote where freight is included', () => {
      const result = calculateCommercialSummary({
        unitPrice: 90000,
        offeredQty: 50,
        freightScope: 'Included',
        freightAmount: 0,
        platformFeeRate: 1.5,
        gstRate: 18.0
      });

      expect(result.totalBasicAmount).toBe(4500000);
      expect(result.totalFreightAmount).toBe(0);
      expect(result.platformFeeTotal).toBe(67500); // 1.5% of 4.5M
      expect(result.gstTotal).toBe(810000); // 18% of 4.5M
      expect(result.estimatedGrandTotal).toBe(5377500);
      expect(result.netLandedUnitPrice).toBe(91350); // 90,000 + 0 + 1,350
    });
  });

  describe('Edge Cases and Defensive Handlings', () => {
    test('handles zero quantity safely without division by zero', () => {
      const result = calculateCommercialSummary({
        unitPrice: 88000,
        offeredQty: 0,
        freightScope: 'Extra',
        freightAmount: 2000
      });

      expect(result.totalBasicAmount).toBe(0);
      expect(result.totalFreightAmount).toBe(0);
      expect(result.platformFeeTotal).toBe(0);
      expect(result.platformFeePerUnit).toBe(0);
      expect(result.gstTotal).toBe(0);
      expect(result.estimatedGrandTotal).toBe(0);
      expect(result.totalLandedUnitPrice).toBe(0);
    });

    test('handles negative unit price and freight by converting to zero', () => {
      const result = calculateCommercialSummary({
        unitPrice: -500,
        offeredQty: 10,
        freightScope: 'Extra',
        freightAmount: -50
      });

      expect(result.totalBasicAmount).toBe(0);
      expect(result.totalFreightAmount).toBe(0);
      expect(result.netLandedUnitPrice).toBe(0);
    });

    test('handles string inputs cleanly via coercion', () => {
      const result = calculateCommercialSummary({
        unitPrice: '88000',
        offeredQty: '25',
        freightScope: 'Extra',
        freightAmount: '1500'
      });

      expect(result.totalBasicAmount).toBe(2200000);
      expect(result.totalFreightAmount).toBe(37500);
      expect(Number.isFinite(result.estimatedGrandTotal)).toBe(true);
    });

    test('handles non-numeric strings without crashing (NaN safety)', () => {
      const result = calculateCommercialSummary({
        unitPrice: 'invalid-price',
        offeredQty: 'invalid-qty'
      });

      expect(result.totalBasicAmount).toBe(0);
      expect(result.estimatedGrandTotal).toBe(0);
    });
  });
});
