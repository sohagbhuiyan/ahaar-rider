import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { API_BASE_URL, TOKEN_KEY } from '@/lib/api/client';
import type { LocationPoint } from '@/lib/api/types';
import { loadOptionalNative } from '@/lib/nativeCompat';
import { colors } from '@/lib/theme';

import { MAX_POINTS, parseStored, stillUseful, withoutSent } from './unsent';

/**
 * expo-task-manager is optional: a dev client built before it was added has
 * no `ExpoTaskManager` native module, and a top-level import would throw
 * `Cannot find native module` and kill the app. Without it there is no
 * background task: SessionEffects falls back to the foreground watcher.
 */
const TaskManager = loadOptionalNative<typeof import('expo-task-manager')>('ExpoTaskManager', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when the native module exists
  require('expo-task-manager'),
);

/** The binary can run the background location task (expo-task-manager is built in). */
export function isBackgroundTaskAvailable(): boolean {
  return TaskManager != null;
}

if (__DEV__ && !TaskManager && Platform.OS !== 'web') {
  console.warn('ExpoTaskManager missing from this build — foreground-only tracking; rebuild the dev client');
}

/**
 * Live rider position while a job is in hand.
 *
 * The task runs with the app in the background (Android foreground service,
 * iOS background location) and posts batches to POST /rider/location. It
 * can't use the axios client or React state: it may run headless after the
 * app is killed, so it reads the token and the tracking plan from SecureStore
 * itself. Points that could not be sent are also written to the phone, so they
 * survive the OS killing the app on a stretch without internet.
 *
 * Cadence follows the delivery phase (see PROFILES):
 *  - to_pickup   heading to the kitchen: send every 30 s
 *  - on_the_way  picked up / car on the road: every 15 s
 *  - near        within 500 m of the customer: every 8 s, unbatched, High accuracy
 *                (the only phase on GPS-grade accuracy; the others use Balanced)
 * expo-location is reconfigured only when the phase changes (React on a
 * status change, or the task itself crossing the 500 m / 800 m line), never
 * per fix or per API response. Re-registering a running task updates its
 * options in place: the Android foreground service and its notification stay
 * up, iOS keeps its background session.
 *
 * Stationary heartbeat: the OS is asked for fixes on a timer with no
 * distance filter, so a rider waiting at the kitchen still produces fixes;
 * the JS side thins them (only points ≥ 20 m apart are kept) and sends at
 * least one a minute, which keeps the customer's "last seen" fresh without
 * a separate timer (JS timers don't run reliably in the background).
 */
export const LOCATION_TASK = 'ahaar-rider-location';

export type TrackingPhase = 'to_pickup' | 'on_the_way' | 'near';

/** What React knows from the job: the phase from its status, and where the rider is heading. */
export interface TrackingPlan {
  phase: 'to_pickup' | 'on_the_way';
  /** The customer (or the car's next stop); null before pickup. */
  target: { lat: number; lng: number } | null;
}

interface Profile {
  accuracy: Location.Accuracy;
  /** Android: how often the OS produces a fix. iOS ignores it (no distance filter → about 1 Hz). */
  timeInterval: number;
  /** Background only: how long the OS collects fixes before waking the task. */
  batchMs: number;
  /** How often the task sends what it has (JS side, both platforms). */
  sendEveryMs: number;
}

export const PROFILES: Record<TrackingPhase, Profile> = {
  // Nobody needs metre precision on the way to the kitchen.
  to_pickup: { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, batchMs: 30_000, sendEveryMs: 30_000 },
  // Balanced (~100 m, network-assisted) is plenty to follow a rider across town and to spot the
  // 500 m line (exit at 800 m absorbs its jitter); GPS-grade High only for the last stretch.
  on_the_way: { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, batchMs: 15_000, sendEveryMs: 15_000 },
  near: { accuracy: Location.Accuracy.High, timeInterval: 5_000, batchMs: 0, sendEveryMs: 8_000 },
};

const NEAR_ENTER_M = 500;
const NEAR_EXIT_M = 800; // hysteresis: GPS jitter at the edge never flips the profile back and forth
const HEARTBEAT_MS = 60_000;
const KEEP_MIN_M = 20;
/** A request on a dead connection can hang for minutes; the next fix tries again. */
const SEND_TIMEOUT_MS = 20_000;
const UNSENT_KEY = 'ahaar.rider.unsentLocations';
const PLAN_KEY = 'ahaar.rider.trackingPlan';

let plan: TrackingPlan | null = null;
let planLoaded = false;
/** The profile expo-location currently runs with (null: unknown, e.g. after a JS restart). */
let activePhase: TrackingPhase | null = null;
/** Background task vs. foreground watcher (no background permission). */
let mode: 'background' | 'foreground' | null = null;
let buffer: LocationPoint[] = [];
let lastKept: LocationPoint | null = null;
let latest: LocationPoint | null = null;
let lastSentAt = 0;
let flushing = false;
/** Unsent points of an earlier run are read once; `stored` = something is on the phone now. */
let restored = false;
let stored = false;

/** expo-location calls run one at a time (React and the task may both reconfigure). */
let chain: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

export function toPoint(loc: Location.LocationObject): LocationPoint {
  const { latitude, longitude, heading, speed, accuracy } = loc.coords;
  return {
    lat: latitude,
    lng: longitude,
    heading: heading != null && heading >= 0 && heading <= 360 ? heading : null,
    speed: speed != null && speed >= 0 ? Math.min(speed, 100) : null,
    accuracy: accuracy != null && accuracy >= 0 ? accuracy : null,
    recorded_at: new Date(loc.timestamp).toISOString(),
  };
}

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

async function restoreUnsent(): Promise<void> {
  if (restored) return;
  restored = true;
  const raw = await AsyncStorage.getItem(UNSENT_KEY).catch(() => null);
  stored = raw != null;
  buffer = [...parseStored(raw), ...buffer].slice(-MAX_POINTS);
}

/** Only after a failed send, and once more when it is empty: no disk work on a normal ride. */
async function storeUnsent(): Promise<void> {
  if (buffer.length === 0 && !stored) return;
  stored = buffer.length > 0;
  await (stored ? AsyncStorage.setItem(UNSENT_KEY, JSON.stringify(buffer)) : AsyncStorage.removeItem(UNSENT_KEY)).catch(() => undefined);
}

type FlushResult = 'sent' | 'failed' | 'unauthorized' | 'not_tracking' | 'empty';

/**
 * Take new fixes (task or foreground watcher) and send when due: the phase's
 * cadence for movement, or the heartbeat when standing still.
 */
export async function recordFixes(points: LocationPoint[]): Promise<FlushResult> {
  if (points.length === 0) return 'empty';
  await restoreUnsent();
  for (const p of points) {
    latest = p;
    if (!lastKept || metersBetween(lastKept, p) >= KEEP_MIN_M) {
      buffer.push(p);
      lastKept = p;
    }
  }
  buffer = buffer.slice(-MAX_POINTS);

  await maybeSwitchNear();

  const now = Date.now();
  const phase = activePhase ?? plan?.phase ?? 'on_the_way';
  const moved = buffer.length > 0 && now - lastSentAt >= PROFILES[phase].sendEveryMs;
  const heartbeat = now - lastSentAt >= HEARTBEAT_MS;
  if (!moved && !heartbeat) return 'empty';
  if (buffer.length === 0 && latest) buffer.push(latest); // standing still: re-send the freshest fix
  return flush();
}

/** @deprecated kept for callers of the old name; same as recordFixes. */
export const queueAndFlush = recordFixes;

async function flush(): Promise<FlushResult> {
  if (flushing) return 'empty';
  buffer = stillUseful(buffer);
  if (buffer.length === 0) return 'empty';
  flushing = true;
  const batch = buffer;
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), SEND_TIMEOUT_MS);
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!token) {
      buffer = [];
      await storeUnsent();
      return 'unauthorized';
    }
    const res = await fetch(`${API_BASE_URL}/rider/location`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(batch.length === 1 ? batch[0] : { points: batch }),
      signal: giveUp.signal,
    });
    if (res.status === 401) {
      buffer = [];
      await storeUnsent();
      return 'unauthorized';
    }
    if (!res.ok) {
      // 429/5xx: keep the points for the next run. 422 means a bad point: drop the batch.
      if (res.status === 422) buffer = withoutSent(buffer, batch);
      await storeUnsent();
      return 'failed';
    }
    buffer = withoutSent(buffer, batch);
    lastSentAt = Date.now();
    await storeUnsent();
    const json = (await res.json().catch(() => null)) as { data?: { tracking?: boolean } } | null;
    return json?.data?.tracking === false ? 'not_tracking' : 'sent';
  } catch {
    await storeUnsent();
    return 'failed'; // offline: keep buffering (capped), retry on the next fix
  } finally {
    clearTimeout(timer);
    flushing = false;
  }
}

// ─── Phase ────────────────────────────────────────────────────────────────

async function currentPlan(): Promise<TrackingPlan | null> {
  if (!planLoaded) {
    planLoaded = true;
    try {
      const raw = await SecureStore.getItemAsync(PLAN_KEY);
      if (raw && !plan) plan = JSON.parse(raw) as TrackingPlan;
    } catch {
      // no plan: the phase stays as it is
    }
  }
  return plan;
}

async function setPlan(next: TrackingPlan): Promise<void> {
  const changed = JSON.stringify(next) !== JSON.stringify(plan);
  plan = next;
  planLoaded = true;
  if (changed) {
    // Persisted for a headless restart (app killed mid-delivery).
    await SecureStore.setItemAsync(PLAN_KEY, JSON.stringify(next)).catch(() => {});
  }
}

/** Within 500 m of the target: switch to `near`; back out past 800 m. */
async function maybeSwitchNear(): Promise<void> {
  const p = await currentPlan();
  if (!p || p.phase !== 'on_the_way' || !p.target || !latest) return;
  const distance = metersBetween(latest, p.target);
  const want: TrackingPhase =
    activePhase === 'near' ? (distance > NEAR_EXIT_M ? 'on_the_way' : 'near') : distance < NEAR_ENTER_M ? 'near' : 'on_the_way';
  if (want !== activePhase) await applyProfile(want);
}

function taskOptions(phase: TrackingPhase): Location.LocationTaskOptions {
  const profile = PROFILES[phase];
  return {
    accuracy: profile.accuracy,
    timeInterval: profile.timeInterval,
    distanceInterval: 0, // fixes even standing still: the heartbeat depends on it
    deferredUpdatesInterval: profile.batchMs,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    // Identical in every phase, so Android never restarts the service or its notification.
    foregroundService: {
      notificationTitle: 'Delivering order…',
      notificationBody: 'AHAAR is sharing your location with the kitchen and the customer.',
      notificationColor: colors.brand[500],
      killServiceOnDestroy: false,
    },
  };
}

/** Run expo-location with a phase's profile. In foreground mode only the send cadence changes. */
function applyProfile(phase: TrackingPhase): Promise<boolean> {
  return serialized(async () => {
    if (mode !== 'background') {
      activePhase = phase;
      return true;
    }
    if (!TaskManager) return false;
    try {
      await Location.startLocationUpdatesAsync(LOCATION_TASK, taskOptions(phase));
      activePhase = phase;
      return true;
    } catch {
      // Expo Go (no background services on Android), or permission revoked.
      return false;
    }
  });
}

// Must be defined at module scope, before React renders (imported by the root layout).
if (TaskManager && !TaskManager.isTaskDefined(LOCATION_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    // Started by a previous JS context (headless after a kill): this is the background task.
    if (mode === null) mode = 'background';
    const result = await recordFixes(data.locations.map(toPoint));
    // Signed out, or the server says no job is in hand: stop the service.
    if (result === 'unauthorized' || result === 'not_tracking') {
      await stopBackgroundLocation();
    }
  });
}

// ─── Public ───────────────────────────────────────────────────────────────

export async function isBackgroundLocationRunning(): Promise<boolean> {
  if (!TaskManager) return false;
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

/**
 * Start the background task, or move it to the plan's phase. Needs
 * foreground + background permission already granted. Idempotent: the same
 * plan again (a re-render, a refetch) touches nothing.
 */
export async function startBackgroundLocation(next: TrackingPlan): Promise<boolean> {
  if (!TaskManager) return false; // the caller falls back to startForegroundTracking
  await setPlan(next);
  mode = 'background';
  // Same base phase as before: keep `near` if the task already switched to it.
  const phase: TrackingPhase = next.phase === 'on_the_way' && activePhase === 'near' ? 'near' : next.phase;
  if (activePhase === phase && (await isBackgroundLocationRunning())) return true;
  return applyProfile(phase);
}

/** Foreground fallback (no background permission): same cadence and heartbeat, while the app is open. */
export async function startForegroundTracking(next: TrackingPlan): Promise<Location.LocationTaskOptions> {
  await setPlan(next);
  mode = 'foreground';
  // Same rule as the background task: a status re-render never undoes `near`.
  if (!(next.phase === 'on_the_way' && activePhase === 'near')) activePhase = next.phase;
  return taskOptions(next.phase);
}

export async function stopBackgroundLocation(): Promise<void> {
  await serialized(async () => {
    if (!TaskManager) return;
    try {
      if (await isBackgroundLocationRunning()) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      }
    } catch {
      // not running
    }
  });
  buffer = [];
  restored = true;
  stored = false;
  await AsyncStorage.removeItem(UNSENT_KEY).catch(() => undefined);
  lastKept = null;
  latest = null;
  lastSentAt = 0;
  plan = null;
  planLoaded = true;
  activePhase = null;
  mode = null;
  await SecureStore.deleteItemAsync(PLAN_KEY).catch(() => {});
}

/** Never sooner than this after the last successful send (accept and the start effect fire together). */
const FIX_NOW_MIN_GAP_MS = 3_000;

/**
 * One fresh position, sent now, outside the cadence: right after accept and
 * after every status step, so the customer and dispatch see the rider at
 * once. Best effort, never throws; offline, the point stays buffered and
 * goes out with the next fix.
 */
let fixInFlight = false;
export async function sendFixNow(): Promise<void> {
  if (fixInFlight || Date.now() - lastSentAt < FIX_NOW_MIN_GAP_MS) return;
  fixInFlight = true;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return;
    const loc =
      (await Location.getLastKnownPositionAsync({ maxAge: 15_000 })) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    if (!loc) return;
    const p = toPoint(loc);
    latest = p;
    lastKept = p;
    buffer = [...buffer, p].slice(-MAX_POINTS);
    await flush();
  } catch {
    // no fix (GPS off, permission revoked): the regular cadence takes over
  } finally {
    fixInFlight = false;
  }
}

/** Send whatever is buffered (e.g. points kept while offline) now. Never throws. */
export async function flushPending(): Promise<void> {
  if (buffer.length === 0) return;
  await flush().catch(() => undefined);
}

export async function hasBackgroundPermission(): Promise<boolean> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted) return false;
    if (Platform.OS === 'web') return false;
    const bg = await Location.getBackgroundPermissionsAsync();
    return bg.granted;
  } catch {
    return false;
  }
}
