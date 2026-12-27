/**
 * Crash reports (Sentry), like the customer app. Active only in a release build
 * with EXPO_PUBLIC_SENTRY_DSN set; everything here does nothing otherwise, and
 * the native package is not touched. A DSN can only send reports, not read
 * them, so it may be in the app.
 */
import type * as SentryTypes from '@sentry/react-native';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

function load(): typeof SentryTypes | null {
  if (!DSN || __DEV__) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- only when it is used
    return require('@sentry/react-native') as typeof SentryTypes;
  } catch {
    return null;
  }
}

const sentry = load();

sentry?.init({
  dsn: DSN,
  tracesSampleRate: 0,
  // Screens show customers' names, phones and addresses: never sent along.
  attachScreenshot: false,
  sendDefaultPii: false,
  // Breadcrumbs of requests and taps carry order ids and texts; the stack is enough.
  maxBreadcrumbs: 0,
});

export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (__DEV__) console.error('[captureError]', error, context);
  sentry?.captureException(error, context ? { extra: context } : undefined);
}
