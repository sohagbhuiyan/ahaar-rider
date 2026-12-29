// The app's root, loaded by src/app/_layout.tsx only after it has checked that
// the installed binary has every native module this tree imports.
//
// Side-effect imports first: the location task must be defined at module
// scope before anything renders (it can run headless), the notification
// handler must be set before a push arrives, and the session module registers
// the axios 401 handler.
import '@/lib/location/backgroundLocation';
import '@/lib/notifications';
import '@/lib/session';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OfflineNotice } from '@/components/OfflineNotice';
import { RiderSplash } from '@/components/RiderSplash';
import { SessionEffects } from '@/components/session/SessionEffects';
import { queryClient } from '@/lib/api/queryClient';
import { useAuthStore } from '@/lib/auth/authStore';
import { colors } from '@/lib/theme';
import '../global.css';

// `RiderSplash` takes over from the native splash on its first frame and hides it.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function RootApp() {
  const restoreToken = useAuthStore((s) => s.restoreToken);
  // Signed-in screens exist only with a session. While the stored token is
  // still being read they stay allowed (a notification tap at launch must not
  // bounce); once signed out they leave the stack, so Back can't reach them.
  const signedIn = useAuthStore((s) => s.isInitializing || Boolean(s.token));

  // Read the stored token once, before any screen decides where to go.
  useEffect(() => {
    restoreToken();
  }, [restoreToken]);

  // TanStack Query's refetchOnWindowFocus, for app foreground on native.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <BottomSheetModalProvider>
            <StatusBar style="dark" />
            <ErrorBoundary>
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'slide_from_right',
                contentStyle: { backgroundColor: colors.surface.muted },
              }}
            >
              <Stack.Screen name="index" />
              {/* Signed-out on purpose: the rider gets a session only once the code is right. */}
              <Stack.Screen name="verify-email" />
              <Stack.Protected guard={signedIn}>
                <Stack.Screen name="application-status" />
                <Stack.Screen name="document-upload" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="order/[id]/index" />
                <Stack.Screen name="order/[id]/chat" />
                <Stack.Screen name="district/[key]" />
                <Stack.Screen name="location/[key]" />
                <Stack.Screen name="delivery/[id]" />
                <Stack.Screen name="notifications" />
                <Stack.Screen
                  name="location-permission"
                  options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
                />
              </Stack.Protected>
            </Stack>
            </ErrorBoundary>
            <OfflineNotice />

            <SessionEffects />

            <Toaster
              position="top-center"
              offset={60}
              toastOptions={{
                style: { backgroundColor: colors.surface.DEFAULT },
                titleStyle: { color: colors.text.primary, fontWeight: 'bold' },
                descriptionStyle: { color: colors.text.secondary },
              }}
            />

            <RiderSplash />
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
