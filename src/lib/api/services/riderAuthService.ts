import { isAxiosError } from 'axios';

import {
  challengeFromLoginRefusal,
  normalizeChallenge,
  normalizeResendResult,
  type EmailVerificationChallenge,
  type FailureInput,
  type ResendEmailCodeResult,
} from '../../emailVerification';
import { apiClient, extractErrorMessage } from '../client';
import type { DriverProfileState, RiderUser } from '../types';

/** The session payload of login and of a verified email. */
export interface AuthResponse {
  token: string;
  user: RiderUser;
  driver_profile: DriverProfileState;
}

export interface MeResponse {
  user: RiderUser;
  driver_profile: DriverProfileState;
}

export interface RegisterPayload {
  name: string;
  phone: string;
  email: string;
  password: string;
  password_confirmation: string;
  branch_id?: number | null;
}

const DEVICE_NAME = 'rider-app';

export const riderAuthService = {
  /**
   * POST /rider/auth/register → 201 with NO token: the verification challenge.
   * The rider is signed in only once the mailed code is entered (`verifyEmail`).
   * Re-registering a still-unverified email answers the same 201.
   */
  register: async (payload: RegisterPayload): Promise<EmailVerificationChallenge> => {
    const { data } = await apiClient.post<{ data: unknown }>('/rider/auth/register', {
      ...payload,
      device_name: DEVICE_NAME,
    });
    return normalizeChallenge(data?.data, payload.email);
  },

  /**
   * POST /rider/auth/login. An unverified account is refused with 403
   * `email_unverified` (after a correct password): see `emailVerificationChallengeFrom`.
   */
  login: async (payload: { login: string; password: string }): Promise<AuthResponse> => {
    const { data } = await apiClient.post<{ data: AuthResponse }>('/rider/auth/login', {
      ...payload,
      device_name: DEVICE_NAME,
    });
    return data.data;
  },

  /**
   * POST /rider/auth/email/verify → the login payload. 422 refusals carry a
   * `code`: otp_invalid (+ attempts_remaining), otp_expired, otp_attempts_exceeded.
   */
  verifyEmail: async (payload: { email: string; code: string }): Promise<AuthResponse> => {
    const { data } = await apiClient.post<{ data: AuthResponse }>('/rider/auth/email/verify', {
      ...payload,
      device_name: DEVICE_NAME,
    });
    return data.data;
  },

  /** POST /rider/auth/email/resend. 429 otp_resend_throttled (retry_after), 503 otp_delivery_failed. */
  resendEmailCode: async (email: string): Promise<ResendEmailCodeResult> => {
    const { data } = await apiClient.post<{ data: unknown }>('/rider/auth/email/resend', { email });
    return normalizeResendResult(data?.data);
  },

  me: async (): Promise<MeResponse> => {
    const { data } = await apiClient.get<{ data: MeResponse }>('/rider/me');
    return data.data;
  },

  /**
   * Delete the account for good. POST twin of DELETE /rider/me (some proxies
   * drop a DELETE body). A 401 here must not trigger the sign-out handler.
   */
  deleteAccount: async (password: string): Promise<void> => {
    await apiClient.post('/rider/me/delete', { password }, { skipAuthRedirect: true });
  },

  /**
   * Revokes the token. Passed explicitly: sign-out deletes it from the device
   * first, so the rider never waits on this call. A 401 here just means the
   * session was already gone.
   */
  logout: async (authToken?: string): Promise<void> => {
    await apiClient.post('/rider/auth/logout', undefined, {
      skipAuthRedirect: true,
      timeout: 8000,
      ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
    });
  },
};

/** The verification challenge behind a 403 `email_unverified` sign-in refusal, else null. */
export function emailVerificationChallengeFrom(
  error: unknown,
  fallbackEmail = '',
): EmailVerificationChallenge | null {
  if (!isAxiosError(error)) return null;
  return challengeFromLoginRefusal(error.response?.status, error.response?.data, fallbackEmail);
}

/** A failed verify/resend request, as the pure helpers in lib/emailVerification read it. */
export function failureInputFrom(error: unknown): FailureInput {
  if (isAxiosError(error)) {
    const status = error.response?.status ?? null;
    return {
      status,
      body: error.response?.data,
      retryAfterHeader: error.response?.headers?.['retry-after'],
      // No response: the client's offline / timeout sentence. A 5xx body may
      // be a proxy page rather than the API's JSON, so only trust its message below 500.
      fallbackMessage: status === null || status < 500 ? extractErrorMessage(error) : null,
    };
  }
  return { status: null, body: null, fallbackMessage: extractErrorMessage(error) };
}
