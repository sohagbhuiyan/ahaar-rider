import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, EmptyState, ErrorState, LoadingSpinner } from '@/components/ui';
import { useDistrictDay } from '@/lib/api/hooks/useRiderDeliveries';
import type { DistrictMeal, RouteDistrict } from '@/lib/api/types';
import { actionErrorMessage } from '@/lib/delivery';
import { findDistrict } from '@/lib/districts';
import { colors } from '@/lib/theme';

/** Shared frame of the district and location screens: header, refresh, and what to say when it is gone. */
export function DistrictScreen({
  slot,
  districtKey,
  header,
  children,
}: {
  slot: string | undefined;
  districtKey: string | undefined;
  header: (found: { meal: DistrictMeal; district: RouteDistrict }) => { eyebrow: string; title: string };
  children: (found: { meal: DistrictMeal; district: RouteDistrict }) => ReactNode;
}) {
  const router = useRouter();
  const day = useDistrictDay();
  const found = findDistrict(day.data, slot, districtKey);
  const head = found ? header(found) : { eyebrow: 'My deliveries', title: 'District' };

  return (
    <SafeAreaView className="flex-1 bg-surface-muted" edges={['top']}>
      <View className="flex-row items-center gap-3 border-b border-border bg-surface px-5 pb-3 pt-2">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/orders'))}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          className="h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-muted"
        >
          <Text className="text-base font-bold text-text-primary">←</Text>
        </Pressable>
        <View className="flex-1">
          <Text className="text-xs font-bold uppercase tracking-wider text-brand-700" numberOfLines={1}>
            {head.eyebrow}
          </Text>
          <Text className="text-lg font-black text-text-primary" numberOfLines={2}>
            {head.title}
          </Text>
        </View>
      </View>

      {day.isLoading ? (
        <LoadingSpinner label="Loading your deliveries…" className="flex-1" />
      ) : day.isError && !day.data ? (
        <ErrorState message={actionErrorMessage(day.error)} onRetry={() => day.refetch()} className="flex-1" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 60, gap: 12 }}
          refreshControl={<RefreshControl refreshing={day.isRefetching} onRefresh={day.refetch} tintColor={colors.brand[500]} />}
        >
          {found ? (
            children(found)
          ) : (
            <Card>
              <EmptyState
                title="Nothing here any more"
                description="Dispatch changed your route. Go back to see your districts."
                actionLabel="Refresh"
                onAction={() => day.refetch()}
              />
            </Card>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
