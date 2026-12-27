import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConnectionStore } from '@/lib/connection';

/** A strip over every screen while the server can't be reached. */
export function OfflineNotice() {
  const offline = useConnectionStore((s) => s.offline);
  const { top } = useSafeAreaInsets();
  if (!offline) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="absolute left-0 right-0 top-0 z-50 bg-text-primary px-4 pb-2"
      style={{ paddingTop: top + 6 }}
    >
      <Text className="text-center text-xs font-semibold text-white">
        No internet. Your location is saved and sent when you are back online.
      </Text>
    </View>
  );
}
