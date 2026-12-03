/**
 * How a session ends on this phone: the order of the steps, kept free of
 * React Native so it is tested with plain `node --test` (scripts/signOut.test.mjs).
 * `session.ts` plugs in the real stores, SecureStore, router and native calls.
 *
 * The rider must never wait on the network or a native module to be signed
 * out. So:
 *   1. the session is forgotten in memory and the token deleted from the
 *      device, and the app leaves every signed-in screen: at once;
 *   2. location tracking stops and notifications are cleared: each bounded by
 *      a timeout, so a stuck native call can't hold anything up;
 *   3. (manual sign-out only) the server is told — the push token dropped,
 *      then the API token revoked — in the background with the token read
 *      before it was deleted. Offline, the phone is still signed out.
 */

/** No device clean-up step may hold sign-out longer than this. */
export const DEVICE_STEP_TIMEOUT_MS = 4_000;

/** `work`, or `undefined` once `ms` have passed. Never rejects. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  return Promise.race([work.catch(() => undefined), timeout]).finally(() => clearTimeout(timer));
}

export interface LocalSignOutSteps {
  /** In-memory session, stores and cached data. Synchronous: the UI reacts at once. */
  clearSession(): void;
  /** The API token on the device (SecureStore). */
  removeStoredToken(): Promise<void>;
  /** Off every signed-in screen, back to the sign-in screen, with no history to go back to. */
  leavePrivateScreens(): void;
  stopTracking(): Promise<void>;
  /** Delivered notifications and the app badge. */
  clearNotifications(): Promise<void>;
}

export interface SignOut {
  /** Wipe this phone and go to sign-in. Concurrent calls share one run. */
  signOutLocally(): Promise<void>;
  /** True while a sign-out runs (a late 401 then changes nothing). */
  isSigningOut(): boolean;
}

export function createSignOut(steps: LocalSignOutSteps, timeoutMs = DEVICE_STEP_TIMEOUT_MS): SignOut {
  let running: Promise<void> | null = null;

  const run = async () => {
    // 1 — instant: nothing here waits on the network.
    try {
      steps.clearSession();
    } catch {
      // keep going: the token must still go
    }
    await steps.removeStoredToken().catch(() => undefined);
    try {
      steps.leavePrivateScreens();
    } catch {
      // the auth guard still drops the signed-in screens
    }

    // 2 — bounded device clean-up, side by side.
    await Promise.all([
      withTimeout(steps.stopTracking(), timeoutMs),
      withTimeout(steps.clearNotifications(), timeoutMs),
    ]);
  };

  return {
    signOutLocally() {
      if (!running) {
        running = run().finally(() => {
          running = null;
        });
      }
      return running;
    },
    isSigningOut: () => running !== null,
  };
}

export interface ServerSignOutSteps {
  /** The API token, read before it is deleted. */
  readToken(): Promise<string | null>;
  /** The push token this phone registered, forgotten locally as it is taken. */
  takePushToken(): string | null;
  /** DELETE /device-tokens, authorised with `authToken`. */
  dropPushToken(pushToken: string, authToken: string): Promise<void>;
  /** POST /rider/auth/logout, authorised with `authToken`. */
  revoke(authToken: string): Promise<void>;
}

/** Best effort, never throws: the push token first (logout revokes the token that authorises it). */
export async function signOutOnServer(
  authToken: string,
  pushToken: string | null,
  steps: ServerSignOutSteps,
  timeoutMs = DEVICE_STEP_TIMEOUT_MS * 2,
): Promise<void> {
  if (pushToken) await withTimeout(steps.dropPushToken(pushToken, authToken), timeoutMs);
  await withTimeout(steps.revoke(authToken), timeoutMs);
}

/**
 * The rider tapped "Sign out". Resolves once the phone is signed out (fast);
 * the server is told in the background, and `onServerDone` (tests) when it is.
 */
export async function logoutWith(
  local: SignOut,
  server: ServerSignOutSteps,
  onServerDone?: (done: Promise<void>) => void,
): Promise<void> {
  const authToken = await server.readToken().catch(() => null);
  const pushToken = server.takePushToken();

  await local.signOutLocally();

  if (authToken) {
    const done = signOutOnServer(authToken, pushToken, server);
    onServerDone?.(done);
  }
}
