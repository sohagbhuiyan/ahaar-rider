import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deleteAccount, logout } from '../../session';
import { useAuthStore } from '../../auth/authStore';
import { queryKeys } from '../queryKeys';
import { riderAuthService, type AuthResponse } from '../services/riderAuthService';

/**
 * GET /rider/me, mirrored into the auth store. Enabled only with a token; a
 * 401 is handled by the client interceptor (signOutLocally), and a network
 * error surfaces as `isError` so screens can offer a retry.
 */
export function useRiderMe(
  enabled = true,
  options: { refetchInterval?: number | false } = {},
) {
  const token = useAuthStore((s) => s.token);
  const setSession = useAuthStore((s) => s.setSession);

  return useQuery({
    queryKey: queryKeys.rider.me(),
    queryFn: async () => {
      const res = await riderAuthService.me();
      if (res?.user && res?.driver_profile) setSession(res.user, res.driver_profile);
      return res;
    },
    enabled: enabled && Boolean(token),
    staleTime: 1000 * 60,
    refetchInterval: options.refetchInterval,
  });
}

/**
 * A session payload (sign-in, or a verified email: the same shape) becomes the
 * signed-in state: token in SecureStore, user + profile in the store, /rider/me
 * seeded. Everything else (push registration, routing by approval status)
 * follows from the token, so both paths behave identically.
 */
function useStoreSession() {
  const qc = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  return async (data: AuthResponse) => {
    await setAuth(data.token, data.user, data.driver_profile);
    qc.setQueryData(queryKeys.rider.me(), { user: data.user, driver_profile: data.driver_profile });
  };
}

export function useLogin() {
  const storeSession = useStoreSession();

  return useMutation({
    mutationFn: riderAuthService.login,
    onSuccess: storeSession,
  });
}

/** 201 without a session: the result is the email-verification challenge. */
export function useRegister() {
  return useMutation({ mutationFn: riderAuthService.register });
}

/** A correct emailed code signs the rider in, exactly like `useLogin`. */
export function useVerifyEmail() {
  const storeSession = useStoreSession();

  return useMutation({
    mutationFn: riderAuthService.verifyEmail,
    onSuccess: storeSession,
  });
}

export function useResendEmailCode() {
  return useMutation({ mutationFn: riderAuthService.resendEmailCode });
}

/** POST /rider/auth/logout, then the full local clean-up (always, even offline). */
export function useLogout() {
  return useMutation({ mutationFn: logout });
}

/** POST /rider/me/delete with the password; on success the session is wiped and the app returns to the gateway. */
export function useDeleteAccount() {
  return useMutation({ mutationFn: deleteAccount });
}
