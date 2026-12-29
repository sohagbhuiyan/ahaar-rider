import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { LocationCard } from '@/components/delivery/LocationCard';
import { DistrictScreen } from '@/components/delivery/DistrictScreen';
import { RequireSession } from '@/components/session/RequireSession';
import { Badge, Card } from '@/components/ui';
import type { DistrictMeal, DistrictStop, RouteDistrict } from '@/lib/api/types';
import { isStopFinal, STOP_STATUS_LABEL } from '@/lib/delivery';
import { boxesLabel, countsLabel, districtName, findLocation, nextDistrict, nextLocation } from '@/lib/districts';
import { cn, formatMoney } from '@/lib/utils';

/** One place to stop at: the way there, then every order and box to hand over. */
export default function LocationRoute() {
  const { key, district, slot } = useLocalSearchParams<{ key: string; district: string; slot: string }>();
  return (
    <RequireSession>
      <DistrictScreen
        slot={slot}
        districtKey={district}
        header={(found) => ({
          eyebrow: `${districtName(found.district)} · Location ${findLocation(found.district, key)?.position ?? '-'} of ${found.district.locations.length}`,
          title: findLocation(found.district, key)?.address.line1 ?? 'Delivery location',
        })}
      >
        {(found) => <Boxes meal={found.meal} district={found.district} locationKey={key} slot={slot} />}
      </DistrictScreen>
    </RequireSession>
  );
}

function Boxes({ meal, district, locationKey, slot }: { meal: DistrictMeal; district: RouteDistrict; locationKey: string; slot: string }) {
  const router = useRouter();
  const location = findLocation(district, locationKey);
  if (!location) {
    return (
      <Card>
        <Text className="text-sm text-text-secondary">These boxes are no longer on your route. Go back to the district.</Text>
      </Card>
    );
  }
  const done = location.remaining === 0;
  const next = done ? nextLocation(district) : null;
  const nextOne = done && !next ? nextDistrict(meal, district) : null;

  return (
    <>
      {next ? (
        <LocationCard
          location={next}
          title={`Done here. Next: location ${next.position}`}
          onOpen={() => router.replace({ pathname: '/location/[key]', params: { key: next.key, district: district.key, slot } })}
        />
      ) : nextOne ? (
        <Card
          onPress={() => router.replace({ pathname: '/district/[key]', params: { key: nextOne.key, slot } })}
          className="gap-1 border-brand-500"
        >
          <Text className="text-xs font-bold uppercase tracking-wider text-brand-700">District done. Next district</Text>
          <Text className="text-base font-black text-text-primary">{districtName(nextOne)}</Text>
          <Text className="text-xs text-text-secondary">{boxesLabel(nextOne.remaining)} left</Text>
          <Text className="mt-1 text-xs font-bold text-brand-600">Open district →</Text>
        </Card>
      ) : done ? (
        <Card>
          <Text className="text-sm font-black text-text-primary">🎉 Nothing left to deliver for this meal.</Text>
        </Card>
      ) : null}
      <LocationCard location={location} title={countsLabel(location)} />

      <Text className="mt-1 text-base font-extrabold text-text-primary">Orders and boxes</Text>
      {location.stops.map((stop) => (
        <BoxCard key={stop.delivery_id} stop={stop} />
      ))}
    </>
  );
}

function BoxCard({ stop }: { stop: DistrictStop }) {
  const router = useRouter();
  const failed = stop.status === 'failed_attempt' || stop.status === 'returned';
  const done = isStopFinal(stop.status);

  return (
    <Card onPress={() => router.push(`/delivery/${stop.delivery_id}`)} className={cn('gap-2', done && 'opacity-80')}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-xs font-bold text-brand-700">
            {stop.order_number ? `ORDER ${stop.order_number} · ` : ''}STOP #{stop.stop_sequence}
          </Text>
          <Text className="text-base font-extrabold text-text-primary">{stop.customer_name ?? 'Customer'}</Text>
          {stop.address.line2 ? <Text className="text-xs font-semibold text-text-secondary">Flat / unit: {stop.address.line2}</Text> : null}
          {stop.plan_name ? <Text className="text-xs text-text-muted">{stop.plan_name}</Text> : null}
        </View>
        <Badge
          label={STOP_STATUS_LABEL[stop.status].toUpperCase()}
          variant={stop.status === 'delivered' ? 'success' : failed ? 'danger' : 'muted'}
        />
      </View>

      <View className="gap-0.5 rounded-xl bg-surface-muted p-3">
        <Text className="text-sm font-black text-text-primary">🍱 1 × {stop.box_name ?? 'Meal box'}</Text>
        {stop.items
          .filter((i) => !i.is_extra)
          .map((i) => (
            <Text key={i.id} className="text-xs text-text-secondary">
              {i.quantity} × {i.name}
            </Text>
          ))}
      </View>

      {stop.extras?.map((e) => (
        <Text key={e.order_id} className="text-xs font-bold text-brand-700">
          ➕ Extra order {e.order_number}: {e.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
        </Text>
      ))}
      {stop.address.instructions ? <Text className="text-xs text-text-secondary">📝 {stop.address.instructions}</Text> : null}
      {stop.cash_to_collect ? <Text className="text-xs font-black text-warning">💵 Collect {formatMoney(stop.cash_to_collect)} cash</Text> : null}
      {failed && stop.failed_reason ? <Text className="text-xs text-danger">{stop.failed_reason}</Text> : null}
      <Text className="text-xs font-bold text-brand-600">{done ? 'View box →' : 'Open box to scan and deliver →'}</Text>
    </Card>
  );
}
