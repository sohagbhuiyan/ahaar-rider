import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/**
 * Native modules in a dev client vs. the JS bundle.
 *
 * In a dev client the JS comes from Metro (current code) but the native side
 * is whatever APK is installed. When a package with native code was added
 * after that APK was built, importing it throws `Cannot find native module`
 * at module scope, which kills the app before any screen renders.
 *
 * Two kinds of package:
 *
 * - REQUIRED: the app can't work without them and they're imported at module
 *   scope all over the tree (auth token storage, GPS, push offers). The root
 *   layout checks this list first and shows a "rebuild" screen instead.
 * - Optional: everything else is loaded through `loadOptionalNative` at its
 *   one import site and degrades when missing:
 *     expo-task-manager  → foreground-only tracking (lib/location/backgroundLocation)
 *     expo-audio         → new-order ring is vibration only (lib/incomingAlert)
 *     expo-camera        → box labels are typed instead of scanned (BoxScanner)
 *     expo-image-picker  → document upload / proof photo say "update the app"
 *     expo-device        → push registration assumes a real device
 *     expo-haptics       → already optional upstream (calls reject, callers catch)
 *     react-native-maps  → DeliveryMap reads from the embedded app config
 *                          whether the binary can draw a map
 *
 * When adding a dependency with native code, decide which kind it is. The
 * name is the string the package passes to `requireNativeModule` (see its
 * `build/Expo*.js`).
 */
const REQUIRED: Record<string, string> = {
  'expo-secure-store': 'ExpoSecureStore',
  'expo-location': 'ExpoLocation',
  'expo-notifications': 'ExpoPushTokenManager',
};

/** True when the installed binary has this native module (never throws). */
export function hasNativeModule(moduleName: string): boolean {
  if (Platform.OS === 'web') return false;
  try {
    return requireOptionalNativeModule(moduleName) != null;
  } catch {
    return false;
  }
}

/**
 * Load an optional package only when its native module is in the binary.
 * `load` must be a literal `require('pkg')` (Metro needs the static string),
 * and is wrapped in try/catch so a half-present module still can't throw out.
 */
export function loadOptionalNative<T>(moduleName: string, load: () => T): T | null {
  if (!hasNativeModule(moduleName)) return null;
  try {
    return load();
  } catch {
    return null;
  }
}

function findMissing(): string[] {
  if (Platform.OS === 'web') return [];
  return Object.entries(REQUIRED)
    .filter(([, moduleName]) => !hasNativeModule(moduleName))
    .map(([pkg]) => pkg);
}

/** Required packages whose native code isn't in the installed binary (empty when it's up to date). */
export const MISSING_NATIVE_PACKAGES: readonly string[] = findMissing();
