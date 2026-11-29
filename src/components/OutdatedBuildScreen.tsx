import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/lib/theme';

/**
 * Shown instead of the app when the installed binary lacks native modules the
 * JS needs (see lib/nativeCompat). It depends only on modules every build
 * has, and uses plain styles because global.css isn't loaded on this path.
 */
export function OutdatedBuildScreen({ missing }: { missing: readonly string[] }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container} style={styles.root}>
      <Text accessibilityRole="header" style={styles.title}>
        This build of AHAAR Rider is out of date
      </Text>
      <Text style={styles.body}>
        The app code needs native features that this installed build does not include. Install
        the latest build to continue.
      </Text>
      <View style={styles.box}>
        <Text style={styles.label}>Missing from this build</Text>
        {missing.map((pkg) => (
          <Text key={pkg} style={styles.mono}>
            • {pkg}
          </Text>
        ))}
      </View>
      {__DEV__ ? (
        <Text style={styles.hint}>
          Developers: rebuild the dev client from the current code, e.g.{'\n'}
          <Text style={styles.mono}>npx eas-cli@latest build --profile development --platform android</Text>
          {'\n'}or <Text style={styles.mono}>npx expo run:android</Text>, then install it.
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.muted },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 64, gap: 16 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text.primary },
  body: { fontSize: 16, lineHeight: 22, color: colors.text.secondary },
  box: {
    backgroundColor: colors.surface.DEFAULT,
    borderRadius: 16,
    padding: 16,
    gap: 4,
  },
  label: { fontSize: 13, fontWeight: '600', color: colors.text.secondary, marginBottom: 4 },
  mono: { fontFamily: 'monospace', fontSize: 14, color: colors.text.primary },
  hint: { fontSize: 14, lineHeight: 21, color: colors.text.secondary },
});
