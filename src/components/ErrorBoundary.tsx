import * as SplashScreen from 'expo-splash-screen';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';

import { ErrorState } from '@/components/ui/States';
import { captureError } from '@/lib/monitoring';

/**
 * A screen that crashes while drawing gets a "Try again" instead of closing the
 * app in the middle of a delivery. Location sharing runs outside the screens and
 * goes on meanwhile.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    SplashScreen.hideAsync().catch(() => undefined);
    captureError(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ErrorState
          title="This screen stopped working"
          message="Your job is safe. Try again, or close the app and open it again."
          onRetry={() => this.setState({ failed: false })}
        />
      </View>
    );
  }
}
