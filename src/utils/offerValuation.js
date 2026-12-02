/**
 * Computes a complete, reconcilable commercial valuation breakdown for a vendor quotation.
 * Note: OfferedUnitPrice is per-unit; TotalBasicAmount, OtherCharges (Platform Fee), and FreightCharges are totals.
 */
export function computeOfferValuationBreakdown(quote = {}) {
  const offeredQty = Math.max(0, Number(quote.OfferedQuantity || quote.offeredQuantity || 0));
  const baseUnitPrice = Math.max(0, Number(quote.OfferedUnitPrice || quote.offeredUnitPrice || 0));
  const rawBasicTotal = Number(quote.TotalBasicAmount || quote.totalBasicAmount || 0);
  const basicAmountTotal = rawBasicTotal > 0 ? rawBasicTotal : baseUnitPrice * offeredQty;

  const platformFeeTotal = Math.max(0, Number(quote.OtherCharges || quote.otherCharges || 0));
  const platformFeePerUnit = offeredQty > 0 ? platformFeeTotal / offeredQty : 0;

  const freightIncluded = quote.FreightIncluded !== undefined
    ? Boolean(quote.FreightIncluded)
    : Boolean(quote.freightIncluded);
  const freightExtraTotal = !freightIncluded
    ? Math.max(0, Number(quote.FreightCharges || quote.freightCharges || 0))
    : 0;
  const freightExtraPerUnit = offeredQty > 0 ? freightExtraTotal / offeredQty : 0;

  const taxableSubtotal = basicAmountTotal + platformFeeTotal + freightExtraTotal;
  const effectiveUnitRate = baseUnitPrice + platformFeePerUnit + freightExtraPerUnit;

  const gstAmountTotal = Math.max(0, Number(quote.GstAmount || quote.gstAmount || 0));
  const rawGrandTotal = Number(quote.EstimatedTotalValue || quote.estimatedTotalValue || 0);
  const grandTotalValue = rawGrandTotal > 0 ? rawGrandTotal : taxableSubtotal + gstAmountTotal;
  const allInUnitRate = offeredQty > 0 ? grandTotalValue / offeredQty : 0;

  return {
    offeredQty,
    baseUnitPrice,
    basicAmountTotal,
    platformFeeTotal,
    platformFeePerUnit,
    freightIncluded,
    freightExtraTotal,
    freightExtraPerUnit,
    taxableSubtotal,
    effectiveUnitRate,
    gstAmountTotal,
    grandTotalValue,
    allInUnitRate
  };
}
