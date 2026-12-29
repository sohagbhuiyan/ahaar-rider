import { Text, View } from 'react-native';

import { Button, Card } from '@/components/ui';
import type { DistrictLocation } from '@/lib/api/types';
import { openDirections } from '@/lib/delivery';
import { countsLabel, pinOf } from '@/lib/districts';

/** One place: its address and turn-by-turn directions to the customer's saved pin. */
export function LocationCard({ location, title, onOpen }: { location: DistrictLocation; title: string; onOpen?: () => void }) {
  const a = location.address;
  const pin = pinOf(location);
  const written = [a.line1, a.area, a.city].filter(Boolean).join(', ');

  return (
    <Card className={onOpen ? 'gap-3 border-brand-500' : 'gap-3'}>
      <View>
        <Text className="text-base font-black text-brand-700">{title}</Text>
        <Text className="mt-1 text-sm font-semibold text-text-primary">📍 {[a.building_number, written].filter(Boolean).join(', ') || 'Address not shown'}</Text>
        {a.short_address ? <Text className="text-xs font-semibold text-text-secondary">National address: {a.short_address}</Text> : null}
        {onOpen ? <Text className="mt-1 text-xs font-bold text-text-secondary">{countsLabel(location)}</Text> : null}
        {!pin && written && location.remaining > 0 ? (
          <Text className="mt-1 text-xs font-bold text-warning">No map pin saved: directions use the written address.</Text>
        ) : null}
      </View>
      {location.remaining > 0 && (pin || written) ? (
        <Button label="🧭 Navigate" onPress={() => openDirections({ ...pin, query: written })} />
      ) : null}
      {onOpen ? <Button label="Open orders and boxes" variant="outline" onPress={onOpen} /> : null}
    </Card>
  );
}
