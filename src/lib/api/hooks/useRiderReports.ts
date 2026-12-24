import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useAuthStore } from '../../auth/authStore';
import { queryKeys } from '../queryKeys';
import { riderDeliveryService } from '../services/riderDeliveryService';
import type { DeliveryKind, DeliveryState } from '../types';

const STALE_MS = 30_000;
export const MONTHS_SHOWN = 6;

const useSignedIn = () => useAuthStore((s) => Boolean(s.token) && s.profile?.approval_status === 'approved');

export function useDayReport(date: string) {
  return useQuery({
    queryKey: queryKeys.rider.report('day', date),
    queryFn: () => riderDeliveryService.getReport(date, date),
    enabled: useSignedIn(),
    staleTime: STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useMonthReport(month: string) {
  return useQuery({
    queryKey: queryKeys.rider.report('month', month),
    queryFn: () => riderDeliveryService.getMonthReport(month),
    enabled: useSignedIn(),
    staleTime: STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useMonths() {
  return useQuery({
    queryKey: queryKeys.rider.report('months', MONTHS_SHOWN),
    queryFn: () => riderDeliveryService.getMonths(MONTHS_SHOWN),
    enabled: useSignedIn(),
    staleTime: STALE_MS,
  });
}

export function useDeliveryHistory(month: string, state: DeliveryState | null, kind: DeliveryKind | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.rider.report('history', month, state, kind),
    queryFn: ({ pageParam }) =>
      riderDeliveryService.getHistory(month, { state: state ?? undefined, kind: kind ?? undefined }, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    enabled: useSignedIn(),
    staleTime: STALE_MS,
  });
}
