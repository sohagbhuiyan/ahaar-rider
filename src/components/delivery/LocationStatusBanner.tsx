import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { useActiveJob } from '@/lib/api/hooks/useRiderDeliveries';
import { needsTracking } from '@/lib/delivery';
import { hasBackgroundPermission, isBackgroundTaskAvailable } from '@/lib/location/backgroundLocation';
import { useDeliveryStore } from '@/lib/store';
import { cn } from '@/lib/utils';

const RECHECK_MS = 10_000;

interface Health {
  /** Location services (GPS) switched on for the phone. */
  services: boolean;
  foreground: 'granted' | 'ask' | 'blocked';
  /** "Allow all the time" (true when it can't matter: no background task in this build). */
  background: boolean;
}

async function readHealth(): Promise<Health> {
  const services = await Location.hasServicesEnabledAsync().catch(() => true);
  const fg = await Location.getForegroundPermissionsAsync().catch(() => null);
  const foreground = fg?.granted ? 'granted' : fg?.canAskAgain === false ? 'blocked' : 'ask';
  const background = foreground !== 'granted' || !isBackgroundTaskAvailable() ? true : await hasBackgroundPermission();
  return { services, foreground, background };
}

/** Android's location toggle page; app settings when that intent isn't there. */
async function openLocationSettings() {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    } catch {
      // fall through
    }
  }
  Linking.openSettings().catch(() => {});
}

/**
 * While a job is in hand, says loudly when the customer can't see the rider:
 * GPS off, or location permission denied, each with the one action that fixes
 * it. Renders nothing when all is well or no job is being tracked. Re-checks
 * on app resume (back from Settings) and every few seconds.
 */
export function LocationStatusBanner({ className }: { className?: string }) {
  const router = useRouter();
  const { data: job } = useActiveJob();
  const active = needsTracking(job);
  const bumpLocationEpoch = useDeliveryStore((s) => s.bumpLocationEpoch);
  const backgroundChoice = useDeliveryStore((s) => s.backgroundLocation);
  const [health, setHealth] = useState<Health | null>(null);
  const [busy, setBusy] = useState(false);

  const last = useRef<Health | null>(null);

  const recheck = useCallback(async () => {
    const next = await readHealth();
    const prev = last.current;
    last.current = next;
    // Something got fixed: let tracking restart now rather than on the next resume.
    if (prev && ((!prev.services && next.services) || (prev.foreground !== 'granted' && next.foreground === 'granted'))) {
      bumpLocationEpoch();
    }
    setHealth(next);
  }, [bumpLocationEpoch]);

  useEffect(() => {
    if (!active || Platform.OS === 'web') return;
    const first = setTimeout(recheck, 0);
    const interval = setInterval(recheck, RECHECK_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      sub.remove();
    };
  }, [active, recheck]);

  if (!active || !health) return null;

  const run = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch {
      // the next recheck shows what is still wrong
    } finally {
      setBusy(false);
      recheck();
    }
  };

  if (!health.services) {
    return (
      <Banner
        tone="danger"
        className={className}
        title="Location is turned off"
        body="The customer and dispatch can't see where you are. Turn on location (GPS) on your phone."
        action={{
          label: 'Turn on location',
          busy,
          onPress: run(async () => {
            if (Platform.OS === 'android') {
              // Google Play services' in-app "Turn on location" dialog; Settings if it isn't there.
              try {
                await Location.enableNetworkProviderAsync();
                return;
              } catch {
                // dismissed or unsupported
              }
            }
            await openLocationSettings();
          }),
        }}
      />
    );
  }

  if (health.foreground !== 'granted') {
    const canAsk = health.foreground === 'ask';
    return (
      <Banner
        tone="danger"
        className={className}
        title="Location access is off for AHAAR Rider"
        body="The customer can't follow this delivery. Allow location so your position is shared while you deliver."
        action={{
          label: canAsk ? 'Allow location' : 'Open Settings',
          busy,
          onPress: run(async () => {
            if (canAsk) await Location.requestForegroundPermissionsAsync();
            else await Linking.openSettings();
          }),
        }}
      />
    );
  }

  if (!health.background) {
    return (
      <Banner
        tone="warning"
        className={className}
        title="Sharing pauses when the app is closed"
        body={
          Platform.OS === 'android'
            ? 'Set location to “Allow all the time” so the customer can follow you with the phone in your pocket.'
            : 'Set location to “Always” so the customer can follow you with the phone in your pocket.'
        }
        action={{
          label: backgroundChoice === 'denied' ? 'Open Settings' : 'Allow all the time',
          busy,
          onPress: run(async () => {
            if (backgroundChoice === 'denied') await Linking.openSettings();
            else router.push('/location-permission');
          }),
        }}
      />
    );
  }

  return null;
}

function Banner({
  tone,
  title,
  body,
  action,
  className,
}: {
  tone: 'danger' | 'warning';
  title: string;
  body: string;
  action: { label: string; busy: boolean; onPress: () => void };
  className?: string;
}) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className={cn(
        'rounded-2xl border p-4 gap-3',
        tone === 'danger' ? 'bg-danger-soft border-danger/30' : 'bg-warning-soft border-warning/30',
        className,
      )}
    >
      <View className="flex-row gap-3">
        <Text className="text-xl">{tone === 'danger' ? '📍' : '⏸️'}</Text>
        <View className="flex-1">
          <Text className={cn('text-sm font-bold', tone === 'danger' ? 'text-danger' : 'text-warning')}>{title}</Text>
          <Text className="mt-0.5 text-xs text-text-secondary">{body}</Text>
        </View>
      </View>
      <Button
        label={action.label}
        size="md"
        variant={tone === 'danger' ? 'danger' : 'secondary'}
        isLoading={action.busy}
        onPress={action.onPress}
      />
    </View>
  );
}
