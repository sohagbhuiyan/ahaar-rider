import { router } from 'expo-router';
import { toast } from 'sonner-native';

import { getAuthToken, removeAuthToken, setUnauthorizedHandler } from '@/lib/api/client';
import { queryClient } from '@/lib/api/queryClient';
import { riderAuthService } from '@/lib/api/services/riderAuthService';
import { useAuthStore } from '@/lib/auth/authStore';
import { stopBackgroundLocation } from '@/lib/location/backgroundLocation';
import {
  clearDeviceNotifications,
  dropDevicePushToken,
  takeRegisteredPushToken,
} from '@/lib/notifications';
import { createSignOut, logoutWith, type ServerSignOutSteps } from '@/lib/signOut';
import { useDeliveryStore } from '@/lib/store';

/**
 * The one way a session ends on this phone, whether the rider signed out, the
 * account was deleted or the server answered 401. The order of the steps (and
 * why the rider never waits on the network) is in `signOut.ts`.
 */
const session = createSignOut({
  clearSession: () => {
    // The token going null is what the root Stack's auth guard watches: every
    // signed-in screen is dropped from the stack, so Back can't return to one.
    useAuthStore.getState().reset();
    useDeliveryStore.getState().reset();
    void queryClient.cancelQueries();
    queryClient.clear();
  },
  removeStoredToken: removeAuthToken,
  leavePrivateScreens: () => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  },
  stopTracking: stopBackgroundLocation,
  clearNotifications: clearDeviceNotifications,
});

export const signOutLocally = session.signOutLocally;

const server: ServerSignOutSteps = {
  readToken: getAuthToken,
  takePushToken: takeRegisteredPushToken,
  dropPushToken: dropDevicePushToken,
  revoke: (authToken) => riderAuthService.logout(authToken),
};

/**
 * The rider tapped "Sign out": signed out on the phone at once, the server
 * told in the background (push token dropped, API token revoked). Offline,
 * the phone is still signed out.
 */
export async function logout(): Promise<void> {
  await logoutWith(session, server);
  toast.success('Signed out.');
}

/**
 * Delete the account on the server, then wipe this phone. Throws (and leaves
 * the session alone) when the server refuses: wrong password, or a delivery
 * still in hand. The server drops the account's tokens itself.
 */
export async function deleteAccount(password: string): Promise<void> {
  await riderAuthService.deleteAccount(password);
  takeRegisteredPushToken();
  await signOutLocally();
}

// A 401 means the session is gone (expired, revoked, signed out elsewhere).
// Requests still in flight when the rider signed out come back 401 too: by
// then there is no session, so they change nothing.
setUnauthorizedHandler(() => {
  if (session.isSigningOut() || !useAuthStore.getState().token) return;
  void signOutLocally();
});
