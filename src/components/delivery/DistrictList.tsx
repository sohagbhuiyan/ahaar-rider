import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { Badge, Card } from '@/components/ui';
import type { DistrictDay } from '@/lib/api/types';
import { boxesLabel, countsLabel, districtName, districtsLabel, donePercent, placesLabel, progressLabel } from '@/lib/districts';
import { cn } from '@/lib/utils';

export function DoneBar({ percent }: { percent: number }) {
  return (
    <View className="h-1.5 w-full overflow-hidden rounded-full border border-border bg-surface-muted">
      <View className={cn('h-full rounded-full', percent >= 100 ? 'bg-success' : 'bg-brand-500')} style={{ width: `${percent}%` }} />
    </View>
  );
}

/** Everything the driver carries today, then each meal's districts with their boxes. */
export function DistrictList({ day }: { day: DistrictDay }) {
  const router = useRouter();

  return (
    <View className="gap-4">
      <Card className="gap-2">
        <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">Assigned to you today</Text>
        <Text className="text-xl font-black text-text-primary">{countsLabel(day)}</Text>
        <Text className="text-xs text-text-secondary">
          {districtsLabel(day)} · {day.delivered} delivered · {day.remaining} left
          {day.failed > 0 ? ` · ${day.failed} not delivered` : ''}
        </Text>
        <DoneBar percent={donePercent(day)} />
      </Card>

      {day.meals.map((meal) => (
        <View key={meal.slot_id ?? 'meal'} className="gap-3">
          <View>
            <Text className="text-base font-extrabold text-text-primary">
              {meal.slot_name ?? 'Meal'} · {boxesLabel(meal.boxes)}
            </Text>
            <Text className="text-xs text-text-secondary">
              {[meal.slot_window, meal.runs.length > 1 ? `${meal.runs.length} routes, one after the other` : meal.runs[0]?.run_code]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          {meal.districts.map((d, i) => (
            <Card
              key={d.key}
              onPress={() => router.push({ pathname: '/district/[key]', params: { key: d.key, slot: String(meal.slot_id) } })}
              accessibilityLabel={`${districtName(d)}, ${boxesLabel(d.boxes)}, ${placesLabel(d)}`}
              className={cn('gap-2', d.remaining === 0 && 'border-success/30 opacity-80', d.key === meal.next_district_key && 'border-brand-500')}
            >
              <View className="flex-row items-center gap-3">
                <Text className="w-6 text-base font-black text-text-muted">{i + 1}.</Text>
                <View className="flex-1">
                  <Text className="text-base font-extrabold text-text-primary" numberOfLines={1}>
                    {districtName(d)}
                  </Text>
                  <Text className="mt-0.5 text-xs text-text-secondary">{placesLabel(d)}</Text>
                  {d.key === meal.next_district_key ? (
                    <Text className="mt-0.5 text-xs font-black text-brand-700">
                      ▶ {meal.starts_from === 'kitchen' ? 'Start here' : 'Go here next'}
                    </Text>
                  ) : null}
                </View>
                <View className="items-end gap-1">
                  <Text className="text-lg font-black text-brand-700">{boxesLabel(d.boxes)}</Text>
                  <Badge label={progressLabel(d)} variant={d.remaining > 0 ? 'muted' : d.failed > 0 ? 'warning' : 'success'} />
                </View>
              </View>
              <DoneBar percent={donePercent(d)} />
            </Card>
          ))}
        </View>
      ))}
    </View>
  );
}
