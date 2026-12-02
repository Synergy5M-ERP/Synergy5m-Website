/**
 * @jest-environment node
 */
const {
  generateAdminToken,
  isValidAdminRequest,
  signRfqLinkParams,
  verifyRfqLinkParams,
  buildSignedSupplyOfferUrl,
  signOfferViewRef,
  verifyOfferViewRef,
  buildSignedOfferViewUrl
} = require('../../auth');

describe('Vendor & Offer Link Cryptographic Security (HMAC-SHA256)', () => {
  const sampleParams = {
    rfq: 'RFQ-CB-2026-0002',
    prodId: '',
    vendor: 'CHEMIKER PHARMACEUTICALS PVT LTD',
    email: 'sdm@synergy5m.com',
    product: 'Laptop',
    demand: '30',
    uom: 'NOS',
    dest: 'Pune'
  };

  test('verifies untampered signed RFQ URL and rejects any parameter tampering or stripped signature', () => {
    const signedUrl = buildSignedSupplyOfferUrl('https://synergy5m.com', sampleParams);
    const parsed = new URL(signedUrl);
    const query = Object.fromEntries(parsed.searchParams.entries());

    expect(query.sig).toBeTruthy();
    expect(verifyRfqLinkParams(query)).toBe(true);

    // Stripped signature (or direct /supply-offer with no sig) is rejected
    expect(verifyRfqLinkParams({ ...query, sig: '' })).toBe(false);
    expect(verifyRfqLinkParams({})).toBe(false);

    // Modifying vendor name, email, RFQ, demand, or product invalidates the signature
    expect(verifyRfqLinkParams({ ...query, vendor: 'Another Vendor' })).toBe(false);
    expect(verifyRfqLinkParams({ ...query, email: 'attacker@evil.com' })).toBe(false);
    expect(verifyRfqLinkParams({ ...query, rfq: 'RFQ-CB-2026-0001' })).toBe(false);
    expect(verifyRfqLinkParams({ ...query, product: 'Sodium Hydroxide' })).toBe(false);
    expect(verifyRfqLinkParams({ ...query, demand: '500' })).toBe(false);

    // Explicit signRfqLinkParams matches buildSignedSupplyOfferUrl sig
    expect(signRfqLinkParams(sampleParams)).toBe(query.sig);
  });

  test('verifies offer-view signatures and rejects offerRef enumeration attempts', () => {
    const viewUrl = buildSignedOfferViewUrl('https://synergy5m.com', 'OFFER-CB-1764672000');
    const parsed = new URL(viewUrl);
    const offerRef = parsed.searchParams.get('offerRef');
    const sig = parsed.searchParams.get('sig');

    expect(verifyOfferViewRef(offerRef, sig)).toBe(true);
    expect(sig).toBe(signOfferViewRef('OFFER-CB-1764672000'));

    // Attacker trying another OfferReference or missing signature is rejected
    expect(verifyOfferViewRef('OFFER-CB-1764672001', sig)).toBe(false);
    expect(verifyOfferViewRef(offerRef, '')).toBe(false);
    expect(verifyOfferViewRef(offerRef, 'tampered-sig')).toBe(false);
  });

  test('validates Admin Bearer JWT strictly in isValidAdminRequest', () => {
    expect(isValidAdminRequest({ headers: {} }).valid).toBe(false);
    expect(isValidAdminRequest({ headers: { authorization: 'Bearer forged.jwt.token' } }).valid).toBe(false);

    const token = generateAdminToken('admin');
    const check = isValidAdminRequest({ headers: { authorization: `Bearer ${token}` } });
    expect(check.valid).toBe(true);
    expect(check.admin.role).toBe('admin');
  });
});
