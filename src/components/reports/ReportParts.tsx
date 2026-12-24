import { Pressable, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import type { DeliveryCounts, DeliverySummary } from '@/lib/api/types';
import { cn, formatMoney } from '@/lib/utils';

/** One choice out of a few, all visible. */
export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <View className="flex-row rounded-xl bg-surface-muted p-1" accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={`segment-${o.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn('min-h-11 flex-1 items-center justify-center rounded-lg px-2', on && 'bg-surface shadow-sm')}
          >
            <Text className={cn('text-sm font-bold', on ? 'text-brand-700' : 'text-text-secondary')}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Back and forward through days or months, never past today. */
export function Stepper({
  label,
  unit,
  canGoNext,
  onPrevious,
  onNext,
}: {
  label: string;
  unit: 'day' | 'month';
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const arrow = 'h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70';
  return (
    <View className="flex-row items-center justify-between">
      <Pressable testID="period-previous" accessibilityRole="button" accessibilityLabel={`Previous ${unit}`} onPress={onPrevious} className={arrow}>
        <Text className="text-lg font-bold text-text-primary">‹</Text>
      </Pressable>
      <Text testID="period-label" className="text-base font-bold text-text-primary">
        {label}
      </Text>
      <Pressable
        testID="period-next"
        accessibilityRole="button"
        accessibilityLabel={`Next ${unit}`}
        accessibilityState={{ disabled: !canGoNext }}
        disabled={!canGoNext}
        onPress={onNext}
        className={cn(arrow, !canGoNext && 'opacity-30')}
      >
        <Text className="text-lg font-bold text-text-primary">›</Text>
      </Pressable>
    </View>
  );
}

const STATES = [
  { key: 'completed', label: 'Completed', tone: 'text-success' },
  { key: 'pending', label: 'Pending', tone: 'text-text-primary' },
  { key: 'delayed', label: 'Delayed', tone: 'text-warning' },
  { key: 'failed', label: 'Failed', tone: 'text-danger' },
] as const;

/** The totals of one day or month, then the same split by kind of delivery. */
export function Summary({ totals, currency }: { totals: DeliverySummary; currency: string }) {
  return (
    <View className="gap-3">
      <Card className="border-transparent bg-brand-700 p-5">
        <Text testID="report-completed" className="text-4xl font-black text-white">
          {totals.completed}
          <Text className="text-lg font-bold text-white"> of {totals.total} delivered</Text>
        </Text>
        <Text className="mt-1 text-sm text-white">
          {totals.on_time_rate === null ? 'No finished deliveries yet' : `${totals.on_time_rate}% on time`}
        </Text>
      </Card>

      <View className="flex-row gap-2">
        {STATES.map((s) => (
          <Card key={s.key} className="flex-1 items-center px-1 py-3">
            <Text testID={`report-${s.key}`} className={cn('text-xl font-black', totals[s.key] > 0 ? s.tone : 'text-text-muted')}>
              {totals[s.key]}
            </Text>
            <Text className="mt-0.5 text-xs text-text-secondary" numberOfLines={1} adjustsFontSizeToFit>
              {s.label}
            </Text>
          </Card>
        ))}
      </View>
      {totals.delayed > 0 ? (
        <Text className="text-xs text-text-secondary">
          Delayed: {totals.delivered_late} arrived late, {totals.overdue} still not delivered after their time.
        </Text>
      ) : null}

      <KindLine title="Instant orders" counts={totals.instant} />
      <KindLine title="Plan meals" counts={totals.plan} />

      {totals.cash_collected > 0 ? (
        <Card className="flex-row items-center justify-between p-4">
          <Text className="text-sm font-bold text-text-primary">Cash collected</Text>
          <Text className="text-base font-black text-text-primary">{formatMoney(totals.cash_collected, currency)}</Text>
        </Card>
      ) : null}
    </View>
  );
}

function KindLine({ title, counts }: { title: string; counts: DeliveryCounts }) {
  return (
    <Card className="p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-bold text-text-primary">{title}</Text>
        <Text className="text-sm font-black text-text-primary">
          {counts.completed} / {counts.total}
        </Text>
      </View>
      <Text className="mt-1 text-xs text-text-secondary">{countsLine(counts)}</Text>
    </Card>
  );
}

/** "2 pending · 1 delayed", leaving out what is zero. */
export function countsLine(counts: DeliveryCounts): string {
  if (counts.total === 0) return 'None';
  const parts = [
    counts.pending > 0 && `${counts.pending} pending`,
    counts.delayed > 0 && `${counts.delayed} delayed`,
    counts.failed > 0 && `${counts.failed} failed`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'All delivered on time';
}
