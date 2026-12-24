import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HistoryList } from '@/components/reports/HistoryList';
import { countsLine, Segments, Stepper, Summary } from '@/components/reports/ReportParts';
import { Card, ErrorState, LoadingSpinner } from '@/components/ui';
import { useDayReport, useMonthReport, useMonths } from '@/lib/api/hooks/useRiderReports';
import { actionErrorMessage } from '@/lib/delivery';
import { addDays, addMonths, businessToday, dayLabel, monthLabel } from '@/lib/reports';
import { colors } from '@/lib/theme';

type Tab = 'day' | 'month' | 'history';

/**
 * The rider's own deliveries, from GET /rider/reports: per day, per month and
 * one by one. The backend has no rider pay, so nothing here is an "earning".
 */
export default function StatsScreen() {
  const today = businessToday();
  const [tab, setTab] = useState<Tab>('day');
  // Null follows today, so a phone left open overnight moves on with the date.
  const [pickedDay, setDay] = useState<string | null>(null);
  const [pickedMonth, setMonth] = useState<string | null>(null);
  const day = pickedDay ?? today;
  const thisMonth = today.slice(0, 7);
  const month = pickedMonth ?? thisMonth;

  const monthStepper = (
    <Stepper
      unit="month"
      label={monthLabel(month)}
      canGoNext={month < thisMonth}
      onPrevious={() => setMonth(addMonths(month, -1))}
      onNext={() => setMonth(addMonths(month, 1))}
    />
  );

  return (
    <SafeAreaView className="flex-1 bg-surface-muted" edges={['top']}>
      <View className="gap-3 border-b border-border bg-surface px-5 pb-3 pt-3">
        <Text className="text-2xl font-black text-text-primary">Your deliveries</Text>
        <Segments
          value={tab}
          onChange={setTab}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'month', label: 'Month' },
            { value: 'history', label: 'History' },
          ]}
        />
      </View>

      {tab === 'day' ? (
        <DayView
          day={day}
          stepper={
            <Stepper
              unit="day"
              label={day === today ? `Today, ${dayLabel(day)}` : dayLabel(day)}
              canGoNext={day < today}
              onPrevious={() => setDay(addDays(day, -1))}
              onNext={() => setDay(addDays(day, 1))}
            />
          }
        />
      ) : tab === 'month' ? (
        <MonthView
          month={month}
          stepper={monthStepper}
          onOpenMonth={setMonth}
          onOpenDay={(date) => {
            setDay(date);
            setTab('day');
          }}
        />
      ) : (
        <HistoryList key={month} month={month} header={monthStepper} />
      )}
    </SafeAreaView>
  );
}

function DayView({ day, stepper }: { day: string; stepper: React.ReactNode }) {
  const report = useDayReport(day);
  return (
    <Scroll query={report}>
      {stepper}
      {report.data ? (
        <View className={report.isPlaceholderData ? 'opacity-50' : undefined}>
          <Summary totals={report.data.totals} currency={report.data.currency} />
        </View>
      ) : null}
    </Scroll>
  );
}

function MonthView({
  month,
  stepper,
  onOpenDay,
  onOpenMonth,
}: {
  month: string;
  stepper: React.ReactNode;
  onOpenDay: (date: string) => void;
  onOpenMonth: (month: string) => void;
}) {
  const report = useMonthReport(month);
  const months = useMonths();
  const days = (report.data?.daily ?? []).filter((d) => d.total > 0).reverse();
  const others = (months.data ?? []).filter((m) => m.month !== month && m.total > 0).reverse();

  return (
    <Scroll query={report}>
      {stepper}
      {report.data ? (
        <View className={report.isPlaceholderData ? 'gap-4 opacity-50' : 'gap-4'}>
          <Summary totals={report.data.totals} currency={report.data.currency} />
          {days.length > 0 ? (
            <View>
              <Text className="mb-2 text-sm font-bold text-text-primary">Day by day</Text>
              <Card className="px-4 py-1">
                {days.map((d, i) => (
                  <Line key={d.date} first={i === 0} testID={`day-${d.date}`} title={dayLabel(d.date)} counts={d} onPress={() => onOpenDay(d.date)} />
                ))}
              </Card>
            </View>
          ) : null}
        </View>
      ) : null}
      {others.length > 0 ? (
        <View>
          <Text className="mb-2 text-sm font-bold text-text-primary">Other months</Text>
          <Card className="px-4 py-1">
            {others.map((m, i) => (
              <Line key={m.month} first={i === 0} testID={`month-${m.month}`} title={monthLabel(m.month)} counts={m} onPress={() => onOpenMonth(m.month)} />
            ))}
          </Card>
        </View>
      ) : null}
    </Scroll>
  );
}

function Line({
  title,
  counts,
  first,
  testID,
  onPress,
}: {
  title: string;
  counts: Parameters<typeof countsLine>[0];
  first: boolean;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-11 flex-row items-center justify-between py-3 active:opacity-70 ${first ? '' : 'border-t border-border'}`}
    >
      <View className="flex-1">
        <Text className="text-sm font-bold text-text-primary">{title}</Text>
        <Text className="mt-0.5 text-xs text-text-secondary">{countsLine(counts)}</Text>
      </View>
      <Text className="text-sm font-black text-text-primary">
        {counts.completed} / {counts.total}
      </Text>
    </Pressable>
  );
}

function Scroll({
  query,
  children,
}: {
  query: { data?: unknown; isPending: boolean; isError: boolean; error: unknown; isRefetching: boolean; refetch: () => unknown };
  children: React.ReactNode;
}) {
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, paddingBottom: 110, gap: 16 }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.brand[500]} />}
    >
      {children}
      {query.data ? null : query.isError ? (
        <ErrorState message={actionErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingSpinner label="Loading…" />
      ) : null}
    </ScrollView>
  );
}
