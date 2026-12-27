import { useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { toast } from 'sonner-native';

import { IncomingOrderCard } from '@/components/delivery/IncomingOrderCard';
import { removeOfferFromCache, useActiveJob } from '@/lib/api/hooks/useRiderDeliveries';
import { queryKeys } from '@/lib/api/queryKeys';
import { notificationService } from '@/lib/api/services/notificationService';
import { riderShiftService } from '@/lib/api/services/riderShiftService';
import type { ActiveJob } from '@/lib/api/types';
import { useAuthStore } from '@/lib/auth/authStore';
import { refreshOpenChat } from '@/lib/chatPresence';
import { onReconnected } from '@/lib/connection';
import { needsTracking, trackingPlan, trackingPlanKey } from '@/lib/delivery';
import {
  flushPending,
  hasBackgroundPermission,
  isBackgroundTaskAvailable,
  metersBetween,
  recordFixes,
  sendFixNow,
  startBackgroundLocation,
  startForegroundTracking,
  stopBackgroundLocation,
  toPoint,
} from '@/lib/location/backgroundLocation';
import { useUnreadNotificationCount } from '@/lib/api/hooks/useNotifications';
import {
  ensureNotificationChannels,
  listenForPushTokenChanges,
  pushData,
  registerDevicePush,
  routeForNotification,
  setAppBadge,
} from '@/lib/notifications';
import { useDeliveryStore } from '@/lib/store';
import { useAppActive } from '@/lib/useAppActive';

/** Online without a job (app open): a point this often, or sooner after IDLE_MOVE_M. */
const IDLE_BEACON_MS = 150_000;
const IDLE_MOVE_M = 300;

/**
 * Everything that lives as long as a signed-in session, independent of the
 * screen: push registration, push handling and taps, location tracking, and
 * the incoming-order card. Mounted once in the root layout.
 */
export function SessionEffects() {
  const token = useAuthStore((s) => s.token);
  const approved = useAuthStore((s) => s.profile?.approval_status === 'approved');
  const signedIn = Boolean(token);

  useNotificationChannels();
  usePushRegistration(signedIn);
  usePushHandling(signedIn && approved);
  useAppBadge(signedIn && approved);
  useDeliveryTracking(signedIn && approved);

  return signedIn && approved ? <IncomingOrderCard /> : null;
}

/** Both Android channels exist from the first launch, signed in or not. */
function useNotificationChannels() {
  useEffect(() => {
    ensureNotificationChannels();
  }, []);
}

/** App icon badge follows the unread inbox count; cleared when signed out. */
function useAppBadge(enabled: boolean) {
  const { data: unread } = useUnreadNotificationCount();
  const count = enabled ? (unread ?? 0) : 0;
  useEffect(() => {
    setAppBadge(count);
  }, [count]);
}

function usePushRegistration(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    registerDevicePush();
    return listenForPushTokenChanges();
  }, [signedIn]);
}

function usePushHandling(enabled: boolean) {
  const qc = useQueryClient();
  const router = useRouter();
  const showIncomingOffer = useDeliveryStore((s) => s.showIncomingOffer);

  // Push arrived while the app is open.
  useEffect(() => {
    if (!enabled) return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const data = pushData(notification);
      const orderId = Number(data.order_id) || null;
      // Chat messages never reach the inbox. That chat on screen: just refresh it (the
      // handler showed no banner). Elsewhere: refresh the job for its unread badge.
      if (data.type === 'chat.message') {
        if (orderId && !refreshOpenChat(orderId)) {
          qc.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
        }
        return;
      }
      // Anything that reaches the inbox moves the bell.
      qc.invalidateQueries({ queryKey: queryKeys.notifications.all });

      switch (data.type) {
        case 'offer.new':
        case 'offer.assigned': {
          qc.invalidateQueries({ queryKey: queryKeys.offers.all });
          const job = qc.getQueryData<ActiveJob>(queryKeys.activeJob);
          // Busy with a job: the list shows it; don't interrupt the delivery.
          if (orderId && !needsTracking(job)) {
            showIncomingOffer({ orderId, assigned: data.type === 'offer.assigned' });
          }
          break;
        }
        case 'offer.taken':
          if (orderId) {
            removeOfferFromCache(qc, orderId);
            qc.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
          }
          qc.invalidateQueries({ queryKey: queryKeys.offers.all });
          break;
        case 'job.cancelled':
          qc.invalidateQueries({ queryKey: queryKeys.activeJob });
          qc.invalidateQueries({ queryKey: queryKeys.offers.all });
          if (orderId) qc.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
          toast.warning(
            data.reason === 'unassigned'
              ? `Order #${orderId ?? ''} was reassigned by dispatch.`
              : data.reason === 'timeout'
                ? `Order #${orderId ?? ''} went to other riders: it was not accepted in time.`
                : `Order #${orderId ?? ''} was cancelled.`,
          );
          break;
        case 'job.updated':
          // ready: bag at the counter · handed_over: now picked_up · delivered: dispatch closed it.
          qc.invalidateQueries({ queryKey: queryKeys.activeJob });
          if (orderId) qc.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
          toast.success(
            data.reason === 'ready'
              ? 'The bag is ready at the kitchen counter.'
              : data.reason === 'delivered'
                ? `Dispatch marked order #${orderId ?? ''} as delivered. You are free for new orders.`
                : 'Kitchen confirmed handover',
          );
          break;
        case 'document.expiring':
        case 'document.expired':
        case 'document.renewal_approved':
        case 'document.renewal_rejected':
          // Expiry and an approved renewal change whether the rider may go online.
          qc.invalidateQueries({ queryKey: queryKeys.rider.documents() });
          qc.invalidateQueries({ queryKey: queryKeys.rider.me() });
          break;
        case 'run.assigned':
        case 'run.ready':
        case 'run.updated':
          qc.invalidateQueries({ queryKey: queryKeys.deliveries.all });
          qc.invalidateQueries({ queryKey: queryKeys.activeJob });
          if (data.type === 'run.ready') toast.success('Your route is packed and labelled. Time to load the car.');
          else if (data.type === 'run.updated') toast.info(RUN_UPDATE_MESSAGE[data.reason ?? ''] ?? 'Your route changed.');
          break;
      }
    });
    return () => sub.remove();
  }, [enabled, qc, showIncomingOffer]);

  // Taps, including the one that launched the app from a killed state.
  useEffect(() => {
    if (!enabled) return;
    const open = (response: Notifications.NotificationResponse) => {
      // The push carries its inbox row id: opening it counts as reading it.
      const inboxId = (response.notification.request.content.data as { notification_id?: unknown } | undefined)?.notification_id;
      if (typeof inboxId === 'string' && inboxId) notificationService.markRead(inboxId).catch(() => {});
      const data = pushData(response.notification);
      // That chat is already on screen: refresh it rather than stacking a second copy.
      if (data.type === 'chat.message' && refreshOpenChat(Number(data.order_id) || null)) return;
      const href = routeForNotification(data);
      qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
      if (href) router.push(href as never);
    };

    let cancelled = false;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!cancelled && response) {
          open(response);
          Notifications.clearLastNotificationResponseAsync().catch(() => {});
        }
      })
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      open(response);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled, router, qc]);
}

/** `run.updated` reasons (docs/delivery-api.md). */
const RUN_UPDATE_MESSAGE: Record<string, string> = {
  stops_changed: 'Dispatch changed the stops on your route.',
  unassigned: 'Dispatch gave your route to another driver.',
  cancelled: 'Your route was cancelled.',
  override: 'Dispatch allowed you to start without every box.',
};

type TrackingMode = 'off' | 'background' | 'foreground';

/**
 * - Job in hand (bike: from `accepted`): background task (or, without
 *   background permission or without expo-task-manager in the binary, a
 *   foreground watcher while the app is open) at the delivery phase's
 *   cadence. GPS is reconfigured only when the phase or target changes
 *   (`planKey`), never on a refetch that changes nothing.
 * - Online, no job, app open: one point every ~2.5 min or after ≥ 300 m.
 * - Offline / signed out / app in the background without a job: nothing.
 */
function useDeliveryTracking(enabled: boolean) {
  const router = useRouter();
  const isOnline = useAuthStore((s) => Boolean(s.profile?.is_active));
  const { data: job } = useActiveJob({ poll: enabled && isOnline });
  const plan = enabled && isOnline ? trackingPlan(job) : null;
  const planKey = trackingPlanKey(plan);
  const tracking = plan !== null;
  // The latest plan for the effects below, which re-run only when planKey changes.
  // Declared first, so it runs before them in the same commit.
  const planRef = useRef(plan);
  useEffect(() => {
    planRef.current = plan;
  });

  const backgroundChoice = useDeliveryStore((s) => s.backgroundLocation);
  const promptShown = useDeliveryStore((s) => s.backgroundPromptShown);
  const markPromptShown = useDeliveryStore((s) => s.markBackgroundPromptShown);
  const setBackgroundChoice = useDeliveryStore((s) => s.setBackgroundLocation);
  // Permission granted / GPS turned on from the banner: re-check at once.
  const locationEpoch = useDeliveryStore((s) => s.locationEpoch);
  const [mode, setMode] = useState<TrackingMode>('off');

  // Back in the foreground: re-run the start (permission or GPS may have
  // changed in Settings, the task may have been killed) and send what was
  // buffered while offline or asleep.
  const [resumeKey, setResumeKey] = useState(0);
  useEffect(() => {
    if (!tracking) return;
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') return;
      setResumeKey((k) => k + 1);
      flushPending();
    });
    const stop = onReconnected(() => void flushPending());
    return () => {
      sub.remove();
      stop();
    };
  }, [tracking]);

  // Choose (and start, or move to the new phase) the tracking mode.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const current = planRef.current;
      if (!current) {
        await stopBackgroundLocation();
        if (!cancelled) setMode('off');
        return;
      }
      // Without expo-task-manager in the binary there is no background task,
      // so asking for background permission would gain nothing.
      const taskAvailable = isBackgroundTaskAvailable();
      if (taskAvailable && (await hasBackgroundPermission())) {
        if (backgroundChoice !== 'granted') setBackgroundChoice('granted');
        const started = await startBackgroundLocation(current);
        if (!cancelled) setMode(started ? 'background' : 'foreground');
        sendFixNow(); // throttled: one position as soon as tracking (re)starts
        return;
      }
      if (taskAvailable && !promptShown && backgroundChoice === 'unknown') {
        // Explain first; the screen asks and records the choice, which re-runs this.
        markPromptShown();
        router.push('/location-permission');
        return;
      }
      if (!cancelled) setMode('foreground');
      sendFixNow();
    })();
    return () => {
      cancelled = true;
    };
  }, [planKey, resumeKey, locationEpoch, backgroundChoice, promptShown, markPromptShown, setBackgroundChoice, router]);

  // Foreground-only fallback while the app is open: same phases, cadence and heartbeat.
  useEffect(() => {
    const current = planRef.current;
    if (mode !== 'foreground' || !current) return;
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!perm?.granted || stopped) return;
      const options = await startForegroundTracking(current);
      sub = await Location.watchPositionAsync(
        { accuracy: options.accuracy, timeInterval: options.timeInterval, distanceInterval: 0 },
        (loc) => {
          // Also flushes points buffered while offline once a send is due.
          recordFixes([toPoint(loc)]);
        },
      ).catch(() => null);
      if (stopped) sub?.remove();
    })();
    return () => {
      stopped = true;
      sub?.remove();
    };
  }, [mode, planKey, resumeKey, locationEpoch]);

  useIdleBeacon(enabled && isOnline && !tracking);
}

/**
 * Online without a job: the dispatch map and "nearest rider" only need a
 * rough, recent position. App in the foreground only; a point every
 * ~2.5 min, or as soon as the rider has moved ≥ 300 m.
 */
function useIdleBeacon(active: boolean) {
  const appActive = useAppActive();
  const sending = useRef(false);
  const lastSent = useRef<{ at: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!active || !appActive) return;
    let mounted = true;
    let sub: Location.LocationSubscription | null = null;

    const send = async (loc: Location.LocationObject) => {
      if (sending.current || !mounted) return;
      sending.current = true;
      try {
        await riderShiftService.sendLocation([toPoint(loc)]);
        lastSent.current = { at: Date.now(), lat: loc.coords.latitude, lng: loc.coords.longitude };
      } catch {
        // quiet beacon fail
      } finally {
        sending.current = false;
      }
    };

    const tick = async () => {
      const last = lastSent.current;
      if (last && Date.now() - last.at < IDLE_BEACON_MS - 5_000) return;
      try {
        const loc =
          (await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (loc) await send(loc);
      } catch {
        // no fix right now
      }
    };

    (async () => {
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      const granted = perm?.granted || (await Location.requestForegroundPermissionsAsync().catch(() => null))?.granted;
      if (!granted || !mounted) return;
      tick();
      // Moved far: report early. The OS filters by distance, so this costs nothing standing still.
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: IDLE_MOVE_M, timeInterval: 30_000 },
        (loc) => {
          const last = lastSent.current;
          if (!last || metersBetween(last, { lat: loc.coords.latitude, lng: loc.coords.longitude }) >= IDLE_MOVE_M) {
            send(loc);
          }
        },
      ).catch(() => null);
      if (!mounted) sub?.remove();
    })();

    const interval = setInterval(tick, IDLE_BEACON_MS);
    return () => {
      mounted = false;
      clearInterval(interval);
      sub?.remove();
    };
  }, [active, appActive]);
}
