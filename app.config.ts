import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * `app.json` plus what can't be static: the Google Maps keys for
 * `react-native-maps`.
 *
 * The map is drawn by the native Google Maps SDK, which reads its key from the
 * native project at build time, so these are build-time variables, not
 * `EXPO_PUBLIC_*` ones, and changing them means a new build.
 *
 *   GOOGLE_MAPS_ANDROID_API_KEY  Maps SDK for Android, restricted to package
 *                                `store.ahaarrider` and the build's SHA-1.
 *   GOOGLE_MAPS_IOS_API_KEY      Optional; without it iOS draws Apple Maps.
 *
 * Set them as EAS environment variables for cloud builds
 * (`eas env:create --name GOOGLE_MAPS_ANDROID_API_KEY ...`), or in `.env.local`
 * for a local `expo prebuild`.
 */
const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim() || undefined;
const iosMapsKey = process.env.GOOGLE_MAPS_IOS_API_KEY?.trim() || undefined;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'ahaar-rider',
  slug: config.slug ?? 'ahaar-rider',
  extra: {
    ...config.extra,
    // True exactly when the react-native-maps plugin below writes the key
    // into AndroidManifest.xml. DeliveryMap reads this flag from the app
    // config embedded in the APK (not from Metro's copy), so an APK built
    // without the key never mounts a Google MapView.
    googleMapsAndroid: Boolean(androidMapsKey),
  },
  plugins: [
    ...(config.plugins ?? []),
    [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: androidMapsKey,
        iosGoogleMapsApiKey: iosMapsKey,
      },
    ],
  ],
});
