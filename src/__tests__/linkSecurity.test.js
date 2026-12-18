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
  buildSignedOfferViewUrl,
  signBuyerOfferRef,
  verifyBuyerOfferRef,
  buildSignedBuyerOfferUrl,
  verifyAdminToken,
  createAdminOtpChallenge,
  verifyAdminOtpChallenge,
  reissueAdminOtpChallenge,
  maskEmailAddress,
  JWT_SECRET
} = require('../../auth');
const jwt = require('jsonwebtoken');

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

    // Query-string JWT tokens and non-admin roles must be rejected
    expect(isValidAdminRequest({ headers: {}, query: { token } }).valid).toBe(false);
    const nonAdminToken = jwt.sign({ username: 'user', role: 'viewer' }, JWT_SECRET, { expiresIn: '1h' });
    expect(isValidAdminRequest({ headers: { authorization: `Bearer ${nonAdminToken}` } }).valid).toBe(false);

    const mockRes = () => {
      const res = { statusCode: 200, body: null };
      res.status = (c) => { res.statusCode = c; return res; };
      res.json = (b) => { res.body = b; return res; };
      return res;
    };
    const next = jest.fn();
    const res403 = mockRes();
    verifyAdminToken({ headers: { authorization: `Bearer ${nonAdminToken}` } }, res403, next);
    expect(res403.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  test('verifies buyer allocation offer signatures and rejects enumeration', () => {
    const url = buildSignedBuyerOfferUrl('https://synergy5m.com', 'ALLOC-2026-0001-1');
    const parsed = new URL(url);
    const sig = parsed.searchParams.get('sig');

    expect(sig).toBe(signBuyerOfferRef('ALLOC-2026-0001-1'));
    expect(verifyBuyerOfferRef('ALLOC-2026-0001-1', sig)).toBe(true);
    expect(verifyBuyerOfferRef('ALLOC-2026-0001-2', sig)).toBe(false);
    expect(verifyBuyerOfferRef('ALLOC-2026-0001-1', '')).toBe(false);
  });

  test('enforces single-use, attempt lockouts, and non-admin isolation on 2FA OTP challenges', () => {
    const challenge = createAdminOtpChallenge('admin');
    expect(challenge.otp).toMatch(/^\d{6}$/);
    expect(challenge.expiresInSeconds).toBe(300);

    // 2FA challenge token must NOT pass Admin Bearer middleware
    expect(
      isValidAdminRequest({ headers: { authorization: `Bearer ${challenge.challengeToken}` } }).valid
    ).toBe(false);

    // Immediate resend before cooldown is blocked
    const earlyResend = reissueAdminOtpChallenge(challenge.challengeToken);
    expect(earlyResend.ok).toBe(false);
    expect(earlyResend.status).toBe(429);

    // Valid verification succeeds once, then replay fails
    const ok = verifyAdminOtpChallenge(challenge.challengeToken, challenge.otp);
    expect(ok).toEqual({ valid: true, username: 'admin' });

    const replay = verifyAdminOtpChallenge(challenge.challengeToken, challenge.otp);
    expect(replay.valid).toBe(false);
    expect(replay.status).toBe(401);

    // Wrong OTP locks after 5 attempts
    const lockChallenge = createAdminOtpChallenge('admin');
    const wrongOtp = lockChallenge.otp === '000000' ? '999999' : '000000';
    for (let i = 1; i <= 4; i += 1) {
      const attempt = verifyAdminOtpChallenge(lockChallenge.challengeToken, wrongOtp);
      expect(attempt.valid).toBe(false);
      expect(attempt.locked).toBe(false);
      expect(attempt.remainingAttempts).toBe(5 - i);
    }
    const fifthAttempt = verifyAdminOtpChallenge(lockChallenge.challengeToken, wrongOtp);
    expect(fifthAttempt.valid).toBe(false);
    expect(fifthAttempt.locked).toBe(true);
    expect(fifthAttempt.status).toBe(429);

    // Even the real OTP cannot unlock a locked challenge
    expect(verifyAdminOtpChallenge(lockChallenge.challengeToken, lockChallenge.otp).valid).toBe(false);

    expect(maskEmailAddress('admin@synergy5m.com')).toBe('a***n@synergy5m.com');
  });
});
