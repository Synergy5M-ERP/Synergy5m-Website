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
  createPasswordResetChallenge,
  verifyPasswordResetChallenge,
  reissuePasswordResetChallenge,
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

  test('binds DB admin email, id, and role across 2FA challenge, resend, and enforces admin-only role', () => {
    const challenge = createAdminOtpChallenge({
      adminId: 2,
      username: 'sales@synergy5m.com',
      email: 'sales@synergy5m.com',
      adminRole: 'admin',
      fullName: 'Sales Admin',
    });

    const verified = verifyAdminOtpChallenge(challenge.challengeToken, challenge.otp);
    expect(verified).toEqual({
      valid: true,
      username: 'sales@synergy5m.com',
      email: 'sales@synergy5m.com',
      adminId: 2,
      adminRole: 'admin',
      fullName: 'Sales Admin',
    });

    const adminJwt = generateAdminToken(verified);
    const check = isValidAdminRequest({ headers: { authorization: `Bearer ${adminJwt}` } });
    expect(check.valid).toBe(true);
    expect(check.admin.role).toBe('admin');
    expect(check.admin.adminRole).toBe('admin');
    expect(check.admin.email).toBe('sales@synergy5m.com');
    expect(check.admin.adminId).toBe(2);

    // Non-admin role accounts must be rejected even if they attempt token generation
    const nonAdminJwt = generateAdminToken({
      username: 'viewer@synergy5m.com',
      email: 'viewer@synergy5m.com',
      adminId: 9,
      adminRole: 'viewer',
    });
    expect(isValidAdminRequest({ headers: { authorization: `Bearer ${nonAdminJwt}` } }).valid).toBe(false);

    // Backdated challenge (>30s) reissues while keeping original admin email
    const issuedOld = jwt.sign(
      {
        purpose: 'admin_2fa',
        username: 'sales@synergy5m.com',
        email: 'sales@synergy5m.com',
        adminId: 2,
        adminRole: 'admin',
        jti: 'old-jti-1234',
        otpHmac: 'dummy',
        iat: Math.floor(Date.now() / 1000) - 45,
      },
      JWT_SECRET,
      { expiresIn: 300 }
    );
    const reissued = reissueAdminOtpChallenge(issuedOld);
    expect(reissued.ok).toBe(true);
    expect(reissued.email).toBe('sales@synergy5m.com');
    expect(reissued.adminId).toBe(2);
  });

  test('isolates password-reset OTP challenges from login 2FA and admin bearer tokens', () => {
    const resetChallenge = createPasswordResetChallenge({
      adminId: 1,
      username: 'sales@synergy5m.com',
      email: 'sales@synergy5m.com',
      adminRole: 'admin',
      fullName: 'Sales Admin',
    });

    // Reset challenge cannot be verified on login 2FA endpoint or as Admin Bearer JWT
    expect(verifyAdminOtpChallenge(resetChallenge.challengeToken, resetChallenge.otp).valid).toBe(false);
    expect(
      isValidAdminRequest({ headers: { authorization: `Bearer ${resetChallenge.challengeToken}` } }).valid
    ).toBe(false);

    // Login challenge cannot be verified on password reset endpoint
    const loginChallenge = createAdminOtpChallenge({
      adminId: 1,
      username: 'sales@synergy5m.com',
      email: 'sales@synergy5m.com',
      adminRole: 'admin',
    });
    expect(verifyPasswordResetChallenge(loginChallenge.challengeToken, loginChallenge.otp).valid).toBe(false);

    // Password reset succeeds once and blocks replay
    const verified = verifyPasswordResetChallenge(resetChallenge.challengeToken, resetChallenge.otp);
    expect(verified).toEqual({
      valid: true,
      username: 'sales@synergy5m.com',
      email: 'sales@synergy5m.com',
      adminId: 1,
      adminRole: 'admin',
      fullName: 'Sales Admin',
    });
    expect(verifyPasswordResetChallenge(resetChallenge.challengeToken, resetChallenge.otp).valid).toBe(false);
    expect(reissuePasswordResetChallenge(resetChallenge.challengeToken).ok).toBe(false);
  });
});
