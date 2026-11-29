import type { ComponentType } from 'react';

import { OutdatedBuildScreen } from '@/components/OutdatedBuildScreen';
import { MISSING_NATIVE_PACKAGES } from '@/lib/nativeCompat';

/**
 * Root layout: a native-compat gate in front of the real app (RootApp).
 *
 * RootApp's import tree loads the REQUIRED native packages (expo-secure-store,
 * expo-location, expo-notifications; see lib/nativeCompat) at module scope,
 * and each throws `Cannot find native module` when the installed dev client
 * was built before the package was added. A static import would run before
 * any check, so RootApp is required only once the check passes. Optional
 * packages (expo-task-manager, expo-audio, expo-camera, ...) never block:
 * they are loaded guarded at their import sites and degrade instead. RootApp
 * is still required at module scope, so the background location task (when
 * the binary has expo-task-manager) is defined before anything renders (it
 * can run headless).
 */
const RootApp: ComponentType | null =
  MISSING_NATIVE_PACKAGES.length === 0
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- deferred on purpose, see above
      (require('@/components/RootApp') as typeof import('@/components/RootApp')).RootApp
    : null;

export default function RootLayout() {
  if (!RootApp) return <OutdatedBuildScreen missing={MISSING_NATIVE_PACKAGES} />;
  return <RootApp />;
}
