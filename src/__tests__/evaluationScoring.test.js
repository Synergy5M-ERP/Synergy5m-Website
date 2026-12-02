/**
 * Test Suite: Multi-Factor Commercial Evaluation Scoring & Ranking Engine
 * Scope: 100-Point Composite Algorithm, L1/L2/L3 Assignment, Multi-Source Split Validation
 */

describe('Multi-Factor Commercial Evaluation & Ranking Engine', () => {
  // Evaluates quotes matching SupplyOffersHub evaluation algorithm
  function evaluateQuotations(quotes, targetDemand, targetDestination) {
    if (!Array.isArray(quotes) || quotes.length === 0) return [];

    const scoredQuotes = quotes.map(quote => {
      const basePrice = Number(quote.OfferedUnitPrice || 0);
      const offeredQty = Number(quote.OfferedQuantity || 0);
      const isFreightInc = Boolean(quote.FreightIncluded);
      const freightCharges = !isFreightInc ? Number(quote.FreightCharges || 0) : 0;
      const netLandedRate = basePrice + freightCharges;

      const turnaroundDays = Number(quote.DeliveryLeadTimeDays || 7);
      const creditDays = Number(quote.CreditPeriodDays || 0);
      const advancePct = Number(quote.AdvancePaymentPercentage || 0);

      // Factor 1: Location & Transport Proximity (Up to 35 pts)
      const isExactLocation = targetDestination && quote.Destination &&
        quote.Destination.toLowerCase().includes(targetDestination.toLowerCase());
      const isDoorDelivery = quote.PriceBasis === 'FOR Destination' || isFreightInc;

      let locationScore = 12;
      if (isExactLocation) locationScore = 35;
      else if (isDoorDelivery) locationScore = 28;

      // Factor 2: Delivery Speed & Readiness (Up to 20 pts)
      let speedScore = 8;
      if (turnaroundDays <= 3) speedScore = 20;
      else if (turnaroundDays <= 7) speedScore = 17;
      else if (turnaroundDays <= 14) speedScore = 13;

      // Factor 3: Commercial Credit Terms (Up to 15 pts)
      let creditScore = 4;
      if (creditDays >= 60) creditScore = 15;
      else if (creditDays >= 30) creditScore = 12;
      else if (creditDays >= 15) creditScore = 9;
      else if (advancePct === 0) creditScore = 7;

      // Factor 4: Supply Volume Capacity (Up to 10 pts)
      const supplyRatio = targetDemand > 0 ? (offeredQty / targetDemand) : 1;
      let capacityScore = Math.min(10, Math.round(supplyRatio * 10));
      if (quote.CanSupplyFull || offeredQty >= targetDemand) capacityScore = 10;

      return {
        quote,
        netLandedRate,
        locationScore,
        speedScore,
        creditScore,
        capacityScore
      };
    });

    const positiveRates = scoredQuotes.map(q => q.netLandedRate).filter(r => r > 0);
    const minLanded = positiveRates.length > 0 ? Math.min(...positiveRates) : 1;

    // Normalize Price Score (Up to 35 pts) & Compute Total (Max 100)
    const evaluated = scoredQuotes.map(item => {
      const priceRatio = item.netLandedRate > 0 ? (minLanded / item.netLandedRate) : 0.8;
      const priceScore = Math.round(35 * priceRatio);
      const totalScore = Math.min(100, item.locationScore + priceScore + item.speedScore + item.creditScore + item.capacityScore);

      return {
        ...item,
        priceScore,
        totalScore
      };
    });

    // Rank suppliers by lowest Net Landed Rate to assign L1, L2, L3...
    const sortedByPrice = [...evaluated].sort((a, b) => a.netLandedRate - b.netLandedRate);
    const rankMap = {};
    sortedByPrice.forEach((item, idx) => {
      rankMap[item.quote.OfferReference] = `L${idx + 1}`;
    });

    // Smart sort winner
    const sortedBySmart = [...evaluated].sort((a, b) => b.totalScore - a.totalScore);
    const bestOverall = sortedBySmart[0];

    return evaluated.map(item => ({
      ...item,
      rank: rankMap[item.quote.OfferReference],
      isL1: rankMap[item.quote.OfferReference] === 'L1',
      isGoodFit: item.quote.OfferReference === bestOverall?.quote?.OfferReference
    }));
  }

  // Multi-Source Split Percentage Validation
  function validateMultiSourceSplit(splits) {
    if (!Array.isArray(splits) || splits.length < 2) {
      return { valid: false, error: 'A multi-source split requires at least 2 vendor quotations.' };
    }

    const totalPct = splits.reduce((acc, s) => acc + (parseFloat(s.splitPercent) || 0), 0);
    const roundedTotal = Math.round(totalPct * 10) / 10;

    if (roundedTotal !== 100.0) {
      return {
        valid: false,
        error: `Total split percentage must equal exactly 100.0% (Current sum: ${roundedTotal}%).`
      };
    }

    const hasInvalidQty = splits.some(s => !s.allocatedQty || parseFloat(s.allocatedQty) <= 0);
    if (hasInvalidQty) {
      return { valid: false, error: 'Each split vendor must have an allocated quantity greater than zero.' };
    }

    return { valid: true, error: null };
  }

  describe('Composite Scoring & Ranking', () => {
    const mockQuotes = [
      {
        OfferReference: 'OFFER-001',
        VendorName: 'Vendor A (Low Price, Ex-Works, No Credit)',
        OfferedUnitPrice: 85,
        FreightIncluded: false,
        FreightCharges: 8, // Net landed = 93
        Destination: 'Remote Hub',
        DeliveryLeadTimeDays: 14,
        CreditPeriodDays: 0,
        AdvancePaymentPercentage: 100,
        OfferedQuantity: 500
      },
      {
        OfferReference: 'OFFER-002',
        VendorName: 'Vendor B (Direct Delivery, 30d Credit, Fast Turnaround)',
        OfferedUnitPrice: 90,
        FreightIncluded: true,
        FreightCharges: 0, // Net landed = 90 (L1 lowest landed rate)
        Destination: 'Pune Plant',
        DeliveryLeadTimeDays: 4,
        CreditPeriodDays: 30,
        AdvancePaymentPercentage: 0,
        OfferedQuantity: 500
      }
    ];

    test('correctly identifies L1 based on lowest net landed rate', () => {
      const results = evaluateQuotations(mockQuotes, 500, 'Pune');
      const quote2 = results.find(r => r.quote.OfferReference === 'OFFER-002');
      const quote1 = results.find(r => r.quote.OfferReference === 'OFFER-001');

      expect(quote2.netLandedRate).toBe(90);
      expect(quote1.netLandedRate).toBe(93);

      expect(quote2.rank).toBe('L1');
      expect(quote2.isL1).toBe(true);
      expect(quote1.rank).toBe('L2');
      expect(quote1.isL1).toBe(false);
    });

    test('awards higher location and credit scores to Vendor B for direct delivery and credit', () => {
      const results = evaluateQuotations(mockQuotes, 500, 'Pune');
      const quote2 = results.find(r => r.quote.OfferReference === 'OFFER-002');
      const quote1 = results.find(r => r.quote.OfferReference === 'OFFER-001');

      expect(quote2.locationScore).toBe(35); // Exact location match
      expect(quote1.locationScore).toBe(12); // Ex-works / remote

      expect(quote2.creditScore).toBe(12); // 30 days credit
      expect(quote1.creditScore).toBe(4);  // 100% advance

      expect(quote2.totalScore).toBeGreaterThan(quote1.totalScore);
      expect(quote2.isGoodFit).toBe(true);
    });
  });

  describe('Multi-Source Split Validations', () => {
    test('passes when two vendors sum to exactly 100.0%', () => {
      const validSplits = [
        { offerRef: 'OFFER-001', allocatedQty: 300, splitPercent: 60.0 },
        { offerRef: 'OFFER-002', allocatedQty: 200, splitPercent: 40.0 }
      ];

      const validation = validateMultiSourceSplit(validSplits);
      expect(validation.valid).toBe(true);
      expect(validation.error).toBeNull();
    });

    test('fails when split percentages sum to less than 100%', () => {
      const invalidSplits = [
        { offerRef: 'OFFER-001', allocatedQty: 250, splitPercent: 50.0 },
        { offerRef: 'OFFER-002', allocatedQty: 200, splitPercent: 40.0 }
      ];

      const validation = validateMultiSourceSplit(invalidSplits);
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('must equal exactly 100.0%');
    });

    test('fails when only 1 vendor is selected for a split', () => {
      const singleVendor = [
        { offerRef: 'OFFER-001', allocatedQty: 500, splitPercent: 100.0 }
      ];

      const validation = validateMultiSourceSplit(singleVendor);
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('requires at least 2 vendor quotations');
    });

    test('fails when any split vendor has zero or negative allocated quantity', () => {
      const zeroQtySplits = [
        { offerRef: 'OFFER-001', allocatedQty: 500, splitPercent: 60.0 },
        { offerRef: 'OFFER-002', allocatedQty: 0, splitPercent: 40.0 }
      ];

      const validation = validateMultiSourceSplit(zeroQtySplits);
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('allocated quantity greater than zero');
    });
  });
});
