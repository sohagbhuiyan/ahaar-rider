import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DeliveryMap, type MapPin } from '@/components/delivery/DeliveryMap';
import { LocationCard } from '@/components/delivery/LocationCard';
import { DoneBar } from '@/components/delivery/DistrictList';
import { DistrictScreen } from '@/components/delivery/DistrictScreen';
import { RequireSession } from '@/components/session/RequireSession';
import { Badge, Card } from '@/components/ui';
import { useCarRunsToday } from '@/lib/api/hooks/useRiderDeliveries';
import type { DistrictMeal, RouteDistrict } from '@/lib/api/types';
import {
  boxesLabel,
  countsLabel,
  distanceLabel,
  districtName,
  donePercent,
  findLocation,
  nextDistrict,
  nextLocation,
  pinOf,
  placesLabel,
  plannedPath,
  progressLabel,
} from '@/lib/districts';
import { cn, formatMoney } from '@/lib/utils';

/** One district: its places on a map in the order to drive them, where to go now, and every box. */
export default function DistrictRoute() {
  const { key, slot } = useLocalSearchParams<{ key: string; slot: string }>();
  return (
    <RequireSession>
      <DistrictScreen
        slot={slot}
        districtKey={key}
        header={({ meal, district }) => ({
          eyebrow: [meal.slot_name, district.city].filter(Boolean).join(' · '),
          title: districtName(district),
        })}
      >
        {({ meal, district }) => <Locations key={district.key} meal={meal} district={district} slot={slot} />}
      </DistrictScreen>
    </RequireSession>
  );
}

function Locations({ meal, district, slot }: { meal: DistrictMeal; district: RouteDistrict; slot: string }) {
  const router = useRouter();
  const run = useCarRunsToday({ isOnline: true }).data;
  const [bigMap, setBigMap] = useState(false);
  // A tapped pin; without one, the place to go to now.
  const [tapped, setTapped] = useState<string | null>(null);
  const next = nextLocation(district);
  const shown = findLocation(district, tapped ?? undefined) ?? next;
  const plan = useMemo(() => plannedPath(district), [district]);
  const started = district.delivered + district.failed > 0;
  const nextOne = next ? null : nextDistrict(meal, district);
  // The road and its ETA are to the route's next stop: only drawn when that is here.
  const roadIsHere = Boolean(next?.stops.some((s) => s.delivery_id === run?.route_stop_id));
  const unpinned = district.locations.filter((l) => l.remaining > 0 && !pinOf(l)).length;
  const pins: MapPin[] = district.locations.flatMap((l) => {
    const pin = pinOf(l);
    return pin
      ? [
          {
            id: l.key,
            ...pin,
            title: `${l.position}. ${boxesLabel(l.boxes)}`,
            description: l.address.line1 ?? undefined,
            label: String(l.position),
            tone:
              l.key === next?.key
                ? ('brand' as const)
                : l.remaining > 0
                  ? ('info' as const)
                  : l.failed > 0
                    ? ('danger' as const)
                    : ('success' as const),
            highlighted: l.key === shown?.key,
          },
        ]
      : [];
  });

  return (
    <>
      <Card className="gap-2">
        <View className="flex-row items-end justify-between">
          <View className="flex-1">
            <Text className="text-2xl font-black text-text-primary">{boxesLabel(district.boxes)}</Text>
            <Text className="text-xs text-text-secondary">{placesLabel(district)}</Text>
          </View>
          {district.name_ar ? <Text className="text-base font-bold text-text-secondary">{district.name_ar}</Text> : null}
        </View>
        <DoneBar percent={donePercent(district)} />
        <Text className="text-xs font-semibold text-text-secondary">
          {district.delivered} delivered · {district.remaining} left
          {district.failed > 0 ? ` · ${district.failed} not delivered` : ''}
        </Text>
      </Card>

      {pins.length > 0 ? (
        <View className="gap-2">
          <DeliveryMap
            pins={pins}
            height={bigMap ? 520 : 280}
            plan={plan}
            route={roadIsHere ? run?.route : null}
            routeTo={next ? pinOf(next) : null}
            onPinPress={setTapped}
          />
          <View className="flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-xs text-text-secondary">
              {['Numbers show the suggested order. Tap one for details.', next ? distanceLabel(district.distance_km) : null]
                .filter(Boolean)
                .join(' Straight-line distance: ')}
            </Text>
            <Pressable onPress={() => setBigMap((v) => !v)} accessibilityRole="button" hitSlop={10}>
              <Text className="text-xs font-black text-brand-700">{bigMap ? 'Smaller map' : 'Bigger map'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {unpinned > 0 ? (
        <Text className="text-xs font-bold text-warning">
          {unpinned === 1 ? '1 location has' : `${unpinned} locations have`} no map pin. Use the written address or call the customer.
        </Text>
      ) : null}

      {shown ? (
        <LocationCard
          location={shown}
          title={shown.key !== next?.key ? `Location ${shown.position}` : started ? `Next: location ${shown.position}` : 'Best place to start'}
          onOpen={() => router.push({ pathname: '/location/[key]', params: { key: shown.key, district: district.key, slot } })}
        />
      ) : null}
      {nextOne ? (
        <Card
          onPress={() => router.replace({ pathname: '/district/[key]', params: { key: nextOne.key, slot } })}
          className="gap-1 border-brand-500"
        >
          <Text className="text-xs font-bold uppercase tracking-wider text-brand-700">This district is done. Next district</Text>
          <Text className="text-base font-black text-text-primary">{districtName(nextOne)}</Text>
          <Text className="text-xs text-text-secondary">
            {boxesLabel(nextOne.remaining)} left · {placesLabel(nextOne)}
          </Text>
          <Text className="mt-1 text-xs font-bold text-brand-600">Open district →</Text>
        </Card>
      ) : null}

      <Text className="mt-1 text-base font-extrabold text-text-primary">Delivery locations</Text>
      {district.locations.map((l) => {
        const cash = l.stops.reduce((sum, s) => sum + (s.cash_to_collect ?? 0), 0);
        return (
          <Card
            key={l.key}
            onPress={() => router.push({ pathname: '/location/[key]', params: { key: l.key, district: district.key, slot } })}
            className={cn('gap-2', l.remaining === 0 && 'opacity-80', l.key === next?.key && 'border-brand-500')}
          >
            <View className="flex-row items-start gap-3">
              <View
                className={cn(
                  'h-7 w-7 items-center justify-center rounded-full',
                  l.key === next?.key ? 'bg-brand-500' : l.remaining > 0 ? 'bg-info' : l.failed > 0 ? 'bg-danger' : 'bg-success',
                )}
              >
                <Text className="text-xs font-black text-white">{l.position}</Text>
              </View>
              <View className="flex-1">
                <Text className="text-base font-extrabold text-text-primary" numberOfLines={2}>
                  {l.address.line1 ?? districtName(district)}
                </Text>
                {l.address.building_number ? (
                  <Text className="text-xs text-text-secondary">Building {l.address.building_number}</Text>
                ) : null}
                <Text className="mt-1 text-sm font-bold text-brand-700">{countsLabel(l)}</Text>
              </View>
              <Badge label={progressLabel(l)} variant={l.remaining > 0 ? 'muted' : l.failed > 0 ? 'danger' : 'success'} />
            </View>
            {cash > 0 ? <Text className="text-xs font-black text-warning">💵 Collect {formatMoney(cash)} cash here</Text> : null}
          </Card>
        );
      })}
    </>
  );
}
