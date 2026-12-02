// Unit tests for src/lib/emailVerification.ts: the register / sign-in hand-off to
// the verify-email screen, its error messages and its two clocks.
// Run: pnpm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CODE_LENGTH,
  DEFAULT_EXPIRES_IN,
  VERIFY_TEXT,
  challengeFromLoginRefusal,
  describeResendFailure,
  describeVerifyFailure,
  formatClock,
  normalizeChallenge,
  normalizeResendResult,
  sanitizeCode,
  secondsUntil,
  toSeconds,
  verifyEmailParams,
} from '../src/lib/emailVerification.ts';

// --- register 201 / login 403 hand-off -------------------------------------

test('register 201 body becomes the challenge (no token expected)', () => {
  const body = {
    verification_required: true,
    email: 'rider@example.com',
    otp_sent: true,
    expires_in: 300,
    resend_available_in: 60,
  };
  assert.deepEqual(normalizeChallenge(body, 'typed@example.com'), body);
  assert.equal('token' in normalizeChallenge(body), false);
});

test('register challenge falls back to the typed email and API defaults', () => {
  const c = normalizeChallenge({ otp_sent: false }, ' typed@example.com ');
  assert.equal(c.email, 'typed@example.com');
  assert.equal(c.otp_sent, false);
  assert.equal(c.expires_in, DEFAULT_EXPIRES_IN);
  assert.equal(c.resend_available_in, 0);
  assert.equal(c.verification_required, true);
});

test('login 403 email_unverified hands over with the account email (phone sign-in)', () => {
  const body = {
    message: 'Verify your email first.',
    code: 'email_unverified',
    data: { verification_required: true, email: 'acct@example.com', otp_sent: true, expires_in: 300, resend_available_in: 45 },
  };
  const c = challengeFromLoginRefusal(403, body, '+966512345678');
  assert.equal(c?.email, 'acct@example.com');
  assert.equal(c?.resend_available_in, 45);
});

test('login 403 without data.email uses the typed email, never a phone', () => {
  const body = { code: 'email_unverified', data: {} };
  assert.equal(challengeFromLoginRefusal(403, body, 'me@example.com')?.email, 'me@example.com');
  assert.equal(challengeFromLoginRefusal(403, body, '+966512345678'), null);
});

test('other login failures are not a hand-off', () => {
  assert.equal(challengeFromLoginRefusal(422, { errors: { login: ['Wrong password'] } }), null);
  assert.equal(challengeFromLoginRefusal(403, { message: 'Account suspended' }), null);
  assert.equal(challengeFromLoginRefusal(null, undefined), null);
  // The code alone on another status does not count.
  assert.equal(challengeFromLoginRefusal(422, { code: 'email_unverified', data: { email: 'a@b.co' } }), null);
});

test('route params carry the clocks as strings', () => {
  assert.deepEqual(
    verifyEmailParams({ verification_required: true, email: 'a@b.co', otp_sent: false, expires_in: 300, resend_available_in: 60 }),
    { email: 'a@b.co', resend: '60', expires: '300', sent: '0' },
  );
  assert.equal(verifyEmailParams(normalizeChallenge({ email: 'a@b.co' })).sent, '1');
});

// --- code input ------------------------------------------------------------

test('code input keeps digits only, max 6 (paste / autofill friendly)', () => {
  assert.equal(CODE_LENGTH, 6);
  assert.equal(sanitizeCode('123 456'), '123456');
  assert.equal(sanitizeCode('Code: 12-34-56'), '123456');
  assert.equal(sanitizeCode('1234567'), '123456');
  assert.equal(sanitizeCode('abc'), '');
  assert.equal(sanitizeCode('12'), '12');
});

// --- clocks ----------------------------------------------------------------

test('countdowns: seconds left, never negative, rounded up', () => {
  const t0 = 1_000_000;
  assert.equal(secondsUntil(t0 + 60_000, t0), 60);
  assert.equal(secondsUntil(t0 + 59_001, t0), 60);
  assert.equal(secondsUntil(t0 + 60_000, t0 + 59_500), 1);
  assert.equal(secondsUntil(t0, t0 + 5_000), 0);
});

test('clock formatting', () => {
  assert.equal(formatClock(300), '5:00');
  assert.equal(formatClock(61), '1:01');
  assert.equal(formatClock(9), '0:09');
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(-3), '0:00');
});

test('route params to seconds', () => {
  assert.equal(toSeconds('60', 0), 60);
  assert.equal(toSeconds(['45'], 0), 45);
  assert.equal(toSeconds(undefined, 300), 300);
  assert.equal(toSeconds('', 300), 300);
  assert.equal(toSeconds('-1', 0), 0);
  assert.equal(toSeconds('abc', 7), 7);
  assert.equal(toSeconds(12.2, 0), 13);
});

test('resend success seeds both clocks', () => {
  assert.deepEqual(normalizeResendResult({ expires_in: 300, resend_available_in: 60 }), { expires_in: 300, resend_available_in: 60 });
  assert.deepEqual(normalizeResendResult(undefined), { expires_in: 300, resend_available_in: 60 });
});

// --- verify errors ---------------------------------------------------------

test('otp_invalid shows attempts left, code still usable', () => {
  const f = describeVerifyFailure({
    status: 422,
    body: { message: 'Invalid', code: 'otp_invalid', attempts_remaining: 3, errors: { code: ['Invalid'] } },
  });
  assert.equal(f.kind, 'invalid');
  assert.equal(f.attemptsRemaining, 3);
  assert.equal(f.needsNewCode, false);
  assert.equal(f.message, VERIFY_TEXT.invalidWithAttempts(3));
  assert.match(f.message, /3 attempts left/);
  assert.match(describeVerifyFailure({ status: 422, body: { code: 'otp_invalid', attempts_remaining: 1 } }).message, /1 attempt left/);
});

test('otp_invalid without a count, and with 0 left', () => {
  assert.equal(describeVerifyFailure({ status: 422, body: { code: 'otp_invalid' } }).message, VERIFY_TEXT.invalid);
  assert.equal(describeVerifyFailure({ status: 422, body: { code: 'otp_invalid', attempts_remaining: 0 } }).needsNewCode, true);
});

test('otp_expired needs a new code', () => {
  const f = describeVerifyFailure({ status: 422, body: { code: 'otp_expired', message: 'Expired' } });
  assert.equal(f.kind, 'expired');
  assert.equal(f.needsNewCode, true);
  assert.equal(f.message, VERIFY_TEXT.expired);
});

test('otp_attempts_exceeded needs a new code', () => {
  const f = describeVerifyFailure({ status: 422, body: { code: 'otp_attempts_exceeded' } });
  assert.equal(f.kind, 'attempts_exceeded');
  assert.equal(f.needsNewCode, true);
  assert.equal(f.message, VERIFY_TEXT.attemptsExceeded);
});

test('route limiter 429 on verify', () => {
  const f = describeVerifyFailure({ status: 429, body: { message: 'Too Many Attempts.' } });
  assert.equal(f.kind, 'rate_limited');
  assert.equal(f.needsNewCode, false);
});

test('other verify failures use the client message, then the API message, then generic', () => {
  assert.equal(describeVerifyFailure({ status: null, body: null, fallbackMessage: "Can't reach the server" }).message, "Can't reach the server");
  assert.equal(describeVerifyFailure({ status: 422, body: { message: 'The email field is required.' } }).message, 'The email field is required.');
  assert.equal(describeVerifyFailure({ status: 500, body: '<html>' }).message, VERIFY_TEXT.generic);
});

// --- resend errors ---------------------------------------------------------

test('otp_resend_throttled seeds the countdown from retry_after', () => {
  const f = describeResendFailure({ status: 429, body: { code: 'otp_resend_throttled', retry_after: 42 }, retryAfterHeader: '42' });
  assert.equal(f.kind, 'throttled');
  assert.equal(f.retryAfter, 42);
  assert.equal(f.message, VERIFY_TEXT.resendThrottled);
});

test('generic 429 falls back to the Retry-After header', () => {
  const f = describeResendFailure({ status: 429, body: { message: 'Too Many Attempts.' }, retryAfterHeader: '30' });
  assert.equal(f.kind, 'throttled');
  assert.equal(f.retryAfter, 30);
  assert.equal(describeResendFailure({ status: 429, body: {} }).retryAfter, null);
});

test('otp_delivery_failed / any 503 uses our own message', () => {
  assert.equal(describeResendFailure({ status: 503, body: { code: 'otp_delivery_failed', message: 'x' } }).message, VERIFY_TEXT.deliveryFailed);
  const proxy = describeResendFailure({ status: 503, body: '<html>Service Unavailable</html>' });
  assert.equal(proxy.kind, 'delivery_failed');
  assert.equal(proxy.message, VERIFY_TEXT.deliveryFailed);
});

test('other resend failures', () => {
  assert.equal(describeResendFailure({ status: null, body: null, fallbackMessage: 'Offline' }).message, 'Offline');
  assert.equal(describeResendFailure({ status: 422, body: { message: 'No pending verification.' } }).message, 'No pending verification.');
});
