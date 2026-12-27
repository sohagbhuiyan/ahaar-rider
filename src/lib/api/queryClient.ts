import { QueryClient } from '@tanstack/react-query';

import { onReconnected } from '@/lib/connection';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30, // 30 seconds default freshness
      gcTime: 1000 * 60 * 10, // 10 minutes cache garbage collection
      retry: (failureCount, error: any) => {
        // Auth, permission, conflict (already_taken...) and validation errors won't change on retry.
        const status = error?.response?.status;
        if (status === 401 || status === 403 || status === 404 || status === 409 || status === 422 || status === 429) {
          return false;
        }
        return failureCount < 2;
      },
      // Not at the same moment on every phone: a busy server gets room to recover.
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15_000) * (0.75 + Math.random() * 0.5),
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: false,
    },
  },
});

// Back online: what is on screen catches up at once, not at its next poll.
onReconnected(() => {
  void queryClient.invalidateQueries();
});
