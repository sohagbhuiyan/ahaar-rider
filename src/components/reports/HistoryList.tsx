import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Badge, Card, EmptyState, ErrorState, LoadingSpinner, Sheet, type BadgeVariant } from '@/components/ui';
import { useDeliveryHistory } from '@/lib/api/hooks/useRiderReports';
import type { DeliveryKind, DeliveryRecord, DeliveryState } from '@/lib/api/types';
import { actionErrorMessage } from '@/lib/delivery';
import { dayLabel, durationLabel, whenLabel } from '@/lib/reports';
import { colors } from '@/lib/theme';
import { cn, formatMoney } from '@/lib/utils';

const STATE_FILTERS: { value: DeliveryState | null; label: string }[] = [
  { value: null, label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'pending', label: 'Pending' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'failed', label: 'Failed' },
];
const KIND_FILTERS: { value: DeliveryKind | null; label: string }[] = [
  { value: null, label: 'Both' },
  { value: 'instant', label: 'Instant orders' },
  { value: 'plan', label: 'Plan meals' },
];
const STATE_BADGE: Record<DeliveryRecord['state'], { label: string; variant: BadgeVariant }> = {
  completed: { label: 'Delivered', variant: 'success' },
  pending: { label: 'Pending', variant: 'muted' },
  failed: { label: 'Failed', variant: 'danger' },
};

/** One month of deliveries, newest first, with everything the rider may need to look up. */
export function HistoryList({ month, header }: { month: string; header: React.ReactElement }) {
  const [state, setState] = useState<DeliveryState | null>(null);
  const [kind, setKind] = useState<DeliveryKind | null>(null);
  const [open, setOpen] = useState<DeliveryRecord | null>(null);
  const history = useDeliveryHistory(month, state, kind);
  const records = history.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <FlatList
        data={records}
        keyExtractor={(r) => `${r.kind}-${r.id}`}
        contentContainerStyle={{ padding: 20, paddingBottom: 110, gap: 10 }}
        refreshControl={
          <RefreshControl refreshing={history.isRefetching && !history.isFetchingNextPage} onRefresh={history.refetch} tintColor={colors.brand[500]} />
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (history.hasNextPage && !history.isFetchingNextPage) void history.fetchNextPage();
        }}
        ListHeaderComponent={
          <View className="gap-3 pb-1">
            {header}
            <Filters name="state" options={STATE_FILTERS} value={state} onChange={setState} />
            <Filters name="kind" options={KIND_FILTERS} value={kind} onChange={setKind} />
          </View>
        }
        renderItem={({ item }) => <Record record={item} onPress={() => setOpen(item)} />}
        ListEmptyComponent={
          history.isPending ? (
            <LoadingSpinner label="Loading deliveries…" />
          ) : history.isError ? (
            <ErrorState message={actionErrorMessage(history.error)} onRetry={() => history.refetch()} />
          ) : (
            <Card>
              <EmptyState title="No deliveries here" description="Pick another month or filter." />
            </Card>
          )
        }
        ListFooterComponent={history.isFetchingNextPage ? <ActivityIndicator color={colors.brand[500]} /> : null}
      />
      <RecordSheet record={open} onClose={() => setOpen(null)} />
    </>
  );
}

function Filters<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { value: T | null; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.label}
            testID={`${name}-${o.value ?? 'all'}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn('min-h-11 justify-center rounded-full border px-4', on ? 'border-brand-700 bg-brand-700' : 'border-border bg-surface')}
          >
            <Text className={cn('text-sm font-semibold', on ? 'text-white' : 'text-text-secondary')}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** "35 min late" for a delivered one, "35 min overdue" for one still open. */
function lateLabel(r: DeliveryRecord): string | null {
  if (!r.is_delayed) return null;
  return `${durationLabel(r.late_minutes)} ${r.state === 'pending' ? 'overdue' : 'late'}`;
}

const titleOf = (r: DeliveryRecord) => `${r.kind === 'instant' ? 'Order' : (r.meal ?? 'Plan meal')} ${r.reference ?? `#${r.id}`}`;

function Record({ record: r, onPress }: { record: DeliveryRecord; onPress: () => void }) {
  const late = lateLabel(r);
  return (
    <Card testID={`record-${r.kind}-${r.id}`} className="p-3.5" onPress={onPress}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-sm font-bold text-text-primary">{titleOf(r)}</Text>
          <Text className="mt-0.5 text-xs text-text-secondary">{[dayLabel(r.date), r.area].filter(Boolean).join(' · ')}</Text>
        </View>
        <View className="items-end gap-1">
          <Badge {...STATE_BADGE[r.state]} />
          {late ? <Text className="text-xs font-bold text-warning">{late}</Text> : null}
        </View>
      </View>
    </Card>
  );
}

function RecordSheet({ record: r, onClose }: { record: DeliveryRecord | null; onClose: () => void }) {
  const lines: [string, string | null | undefined][] = r
    ? [
        ['Type', r.kind === 'instant' ? 'Instant order' : 'Plan meal'],
        ['Area', r.area],
        ['From', r.branch],
        ['Route', r.route],
        ['Due by', whenLabel(r.due_at)],
        [r.state === 'failed' ? 'Failed at' : 'Delivered at', whenLabel(r.ended_at)],
        ['Late', lateLabel(r)],
        ['Reason', r.failed_reason],
        ['Order total', r.total_amount != null && r.kind === 'instant' ? formatMoney(r.total_amount, r.currency) : null],
        ['Cash collected', r.cash_collected ? formatMoney(r.cash_collected, r.currency) : null],
      ]
    : [];

  return (
    <Sheet open={r !== null} onClose={onClose} title={r ? titleOf(r) : undefined} description={r ? dayLabel(r.date) : undefined}>
      {r ? (
        <View testID="record-details" className="pb-4">
          <Badge {...STATE_BADGE[r.state]} />
          {lines.map(([label, value]) =>
            value ? (
              <View key={label} className="mt-3 flex-row justify-between gap-4">
                <Text className="text-sm text-text-secondary">{label}</Text>
                <Text className="flex-1 text-right text-sm font-semibold text-text-primary">{value}</Text>
              </View>
            ) : null,
          )}
          {r.box || r.items.length > 0 ? (
            <View className="mt-4 border-t border-border pt-3">
              <Text className="text-sm font-bold text-text-primary">{r.box ?? 'Items'}</Text>
              {r.items.map((item, i) => (
                <Text key={i} className="mt-1 text-sm text-text-secondary">
                  {item.quantity} × {item.name}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}
