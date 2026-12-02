// Email verification for new rider accounts: the pure part (no React Native,
// no axios), so `node --test` can cover it (scripts/emailVerification.test.mjs).
//
// Register answers 201 without a token, and sign-in answers 403
// `email_unverified` (only after a correct password). Both carry a
// "challenge": the account's email and the two clocks. The rider types the
// 6-digit mailed code on /verify-email; a correct code returns the login
// payload, which is stored exactly like a sign-in.

export const CODE_LENGTH = 6;
/** The API's code lifetime, when a caller didn't pass one. */
export const DEFAULT_EXPIRES_IN = 300;
/** The API's resend cooldown after a successful resend that didn't say. */
export const DEFAULT_RESEND_COOLDOWN = 60;

export interface EmailVerificationChallenge {
  verification_required: boolean;
  /** The account's email, also when the rider signed in with a phone number. */
  email: string;
  /** False: no new mail went out this time (cooldown, or the mail failed). */
  otp_sent: boolean;
  expires_in: number;
  resend_available_in: number;
}

export interface ResendEmailCodeResult {
  expires_in: number;
  resend_available_in: number;
}

/** Route params of /verify-email (all strings, as expo-router carries them). */
export interface VerifyEmailParams {
  email: string;
  resend: string;
  expires: string;
  sent: '0' | '1';
  [key: string]: string;
}

type Obj = Record<string, unknown>;

function asObj(value: unknown): Obj | null {
  return value && typeof value === 'object' ? (value as Obj) : null;
}

/** A non-negative whole number of seconds, or `fallback`. */
export function toSeconds(value: unknown, fallback: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : fallback;
}

export function normalizeChallenge(raw: unknown, fallbackEmail = ''): EmailVerificationChallenge {
  const d = asObj(raw) ?? {};
  const email = typeof d.email === 'string' && d.email.trim() ? d.email.trim() : fallbackEmail.trim();
  return {
    verification_required: d.verification_required !== false,
    email,
    otp_sent: d.otp_sent !== false,
    expires_in: toSeconds(d.expires_in, DEFAULT_EXPIRES_IN),
    resend_available_in: toSeconds(d.resend_available_in, 0),
  };
}

export function normalizeResendResult(raw: unknown): ResendEmailCodeResult {
  const d = asObj(raw) ?? {};
  return {
    expires_in: toSeconds(d.expires_in, DEFAULT_EXPIRES_IN),
    resend_available_in: toSeconds(d.resend_available_in, DEFAULT_RESEND_COOLDOWN),
  };
}

/**
 * The challenge behind a refused sign-in: 403 `{ code: "email_unverified", data }`.
 * Anything else (bad password 422, suspended 403, network) is a normal error.
 */
export function challengeFromLoginRefusal(
  status: number | null | undefined,
  body: unknown,
  fallbackEmail = '',
): EmailVerificationChallenge | null {
  const b = asObj(body);
  if (status !== 403 || b?.code !== 'email_unverified') return null;
  const challenge = normalizeChallenge(b.data, fallbackEmail.includes('@') ? fallbackEmail : '');
  return challenge.email ? challenge : null;
}

export function verifyEmailParams(challenge: EmailVerificationChallenge): VerifyEmailParams {
  return {
    email: challenge.email,
    resend: String(challenge.resend_available_in),
    expires: String(challenge.expires_in),
    sent: challenge.otp_sent ? '1' : '0',
  };
}

/** Digits only, whatever was typed, pasted or autofilled ("123 456", "Code: 123456"). */
export function sanitizeCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

/** Whole seconds until `deadline` (a `Date.now()` timestamp), never negative. */
export function secondsUntil(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** 300 → "5:00", 59 → "0:59". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const VERIFY_TEXT = {
  invalid: 'That code is not right. Check the email and try again.',
  invalidWithAttempts: (left: number) =>
    left === 1
      ? 'That code is not right. 1 attempt left.'
      : `That code is not right. ${left} attempts left.`,
  expired: 'This code has expired. Tap Resend to get a new one.',
  attemptsExceeded: 'Too many wrong codes. Tap Resend to get a new one.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
  resendThrottled: 'Please wait before asking for another code.',
  deliveryFailed: "We couldn't send the email right now. Please try again in a moment.",
  generic: 'Something went wrong. Please try again.',
} as const;

/** What the screen needs from a failed request; built from the axios error by the service layer. */
export interface FailureInput {
  /** HTTP status, or null when no response came back (offline, timeout). */
  status: number | null;
  body: unknown;
  /** The `Retry-After` header, if any. */
  retryAfterHeader?: unknown;
  /** The client's own sentence for this error (API message, or the offline text). */
  fallbackMessage?: string | null;
}

export type VerifyFailureKind = 'invalid' | 'expired' | 'attempts_exceeded' | 'rate_limited' | 'other';

export interface VerifyFailure {
  kind: VerifyFailureKind;
  message: string;
  /** The code can no longer work: only Resend helps. */
  needsNewCode: boolean;
  attemptsRemaining: number | null;
}

function domainCode(body: unknown): string | null {
  const code = asObj(body)?.code;
  return typeof code === 'string' ? code : null;
}

function apiMessage(body: unknown): string | null {
  const message = asObj(body)?.message;
  return typeof message === 'string' && message.trim() ? message : null;
}

export function describeVerifyFailure({ status, body, fallbackMessage }: FailureInput): VerifyFailure {
  const code = domainCode(body);
  if (code === 'otp_invalid') {
    const raw = asObj(body)?.attempts_remaining;
    const left = raw === null || raw === undefined ? NaN : Number(raw);
    const attemptsRemaining = Number.isFinite(left) && left >= 0 ? left : null;
    return {
      kind: 'invalid',
      message: attemptsRemaining !== null ? VERIFY_TEXT.invalidWithAttempts(attemptsRemaining) : VERIFY_TEXT.invalid,
      // 0 left: the code is burnt, same as otp_attempts_exceeded.
      needsNewCode: attemptsRemaining === 0,
      attemptsRemaining,
    };
  }
  if (code === 'otp_expired') {
    return { kind: 'expired', message: VERIFY_TEXT.expired, needsNewCode: true, attemptsRemaining: null };
  }
  if (code === 'otp_attempts_exceeded') {
    return { kind: 'attempts_exceeded', message: VERIFY_TEXT.attemptsExceeded, needsNewCode: true, attemptsRemaining: 0 };
  }
  if (status === 429) {
    return { kind: 'rate_limited', message: VERIFY_TEXT.rateLimited, needsNewCode: false, attemptsRemaining: null };
  }
  return {
    kind: 'other',
    message: fallbackMessage || apiMessage(body) || VERIFY_TEXT.generic,
    needsNewCode: false,
    attemptsRemaining: null,
  };
}

export type ResendFailureKind = 'throttled' | 'delivery_failed' | 'other';

export interface ResendFailure {
  kind: ResendFailureKind;
  message: string;
  /** Seconds until Resend may be tried again (seeds the countdown), when the API said. */
  retryAfter: number | null;
}

export function describeResendFailure({ status, body, retryAfterHeader, fallbackMessage }: FailureInput): ResendFailure {
  const code = domainCode(body);
  if (code === 'otp_resend_throttled' || status === 429) {
    const fromBody = toSeconds(asObj(body)?.retry_after, 0);
    const retryAfter = fromBody > 0 ? fromBody : toSeconds(retryAfterHeader, 0);
    return { kind: 'throttled', message: VERIFY_TEXT.resendThrottled, retryAfter: retryAfter > 0 ? retryAfter : null };
  }
  if (code === 'otp_delivery_failed' || status === 503) {
    // A 5xx body is not guaranteed to be the API's JSON (a proxy page): own sentence.
    return { kind: 'delivery_failed', message: VERIFY_TEXT.deliveryFailed, retryAfter: null };
  }
  return { kind: 'other', message: fallbackMessage || apiMessage(body) || VERIFY_TEXT.generic, retryAfter: null };
}
