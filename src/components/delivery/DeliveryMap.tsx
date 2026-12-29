import Constants from 'expo-constants';
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type MapView from 'react-native-maps';
import type { WebView } from 'react-native-webview';

import type { RiderRoute } from '@/lib/api/types';
import { inlineJson, leafletHtml, tappedPin, type WebMapState } from '@/lib/maps/leaflet';
import { binaryHasGoogleMapsKey, loadMaps, loadWebView, usesNativeMap, webViewLinked } from '@/lib/maps/native';
import { etaText, isStraightLine, routeLine, type LatLng } from '@/lib/maps/route';
import { colors } from '@/lib/theme';
import { cn } from '@/lib/utils';

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  description?: string;
  /** Short text inside the pin (stop number, "K" for kitchen...). */
  label: string;
  tone?: 'brand' | 'info' | 'success' | 'muted' | 'danger';
  highlighted?: boolean;
}

const TONE: Record<NonNullable<MapPin['tone']>, string> = {
  brand: colors.brand[500],
  info: colors.status.info,
  success: colors.status.success,
  muted: colors.text.muted,
  danger: colors.status.danger,
};

const FIT_PADDING = { top: 48, right: 48, bottom: 48, left: 48 };

if (
  __DEV__ &&
  Platform.OS === 'android' &&
  !binaryHasGoogleMapsKey() &&
  Constants.expoConfig?.extra?.googleMapsAndroid
) {
  console.warn(
    '[DeliveryMap] GOOGLE_MAPS_ANDROID_API_KEY is set for Metro, but this dev client was built ' +
      'without it, so the map uses OpenStreetMap. Rebuild the dev client to bake the key in.',
  );
}

/**
 * The map can be drawn at all: natively (Google on Android with a key baked
 * into the build, Apple on iOS), or with OpenStreetMap in a WebView. Only a
 * binary with neither falls back to details without a map.
 */
export function mapsAvailable(): boolean {
  return usesNativeMap() || webViewLinked();
}

interface Props {
  pins: MapPin[];
  className?: string;
  height?: number;
  /** The road from the rider to `routeTo`, from the server; ETA chip on top. */
  route?: RiderRoute | null;
  /** Where the route ends (the pin it leads to). Used for the straight line when there is no road. */
  routeTo?: { lat: number; lng: number } | null;
  /** The suggested way past the stops still to do, in order. */
  plan?: LatLng[];
  onPinPress?: (id: string) => void;
}

const NO_PLAN: LatLng[] = [];

/**
 * Kitchen, stops and the road to the current target, with an ETA.
 *
 * Same split as the customer app's TrackingMap: a native map only when the
 * installed binary can draw one (see `lib/maps/native`), Leaflet +
 * OpenStreetMap in a WebView otherwise — so a build without a Google Maps key
 * still shows a real map instead of crashing or showing nothing.
 */
export function DeliveryMap({ pins, className, height = 220, route, routeTo, plan = NO_PLAN, onPinPress }: Props) {
  const valid = useMemo(
    () => pins.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)),
    [pins],
  );
  const fitKey = valid.map((p) => `${p.id}:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');
  const line = useMemo(() => routeLine(route, routeTo ?? null), [route, routeTo]);
  const dashed = isStraightLine(route);
  const eta = etaText(route);

  if (!mapsAvailable() || valid.length === 0) return null;

  return (
    <View
      testID="delivery-map"
      className={cn('overflow-hidden rounded-2xl border border-border bg-surface-muted', className)}
      style={{ height }}
    >
      <MapBoundary>
        {usesNativeMap() ? (
          <NativeDeliveryMap pins={valid} fitKey={`${fitKey}@${height}`} line={line} dashed={dashed} plan={plan} onPinPress={onPinPress} />
        ) : (
          <WebDeliveryMap
            pins={valid}
            fitKey={fitKey}
            line={line}
            dashed={dashed}
            me={route?.from ?? null}
            plan={plan}
            onPinPress={onPinPress}
          />
        )}
      </MapBoundary>

      {eta ? (
        <View
          testID="delivery-map-eta"
          accessibilityRole="text"
          accessibilityLabel={`ETA ${eta}`}
          className="absolute end-3 top-3 rounded-full bg-surface px-3 py-1"
          style={styles.shadow}
        >
          <Text className="text-[12px] font-black text-text-primary">{eta}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ── Native ───────────────────────────────────────────────────────────────────

function NativeDeliveryMap({
  pins,
  fitKey,
  line,
  dashed,
  plan,
  onPinPress,
}: {
  pins: MapPin[];
  fitKey: string;
  line: LatLng[];
  dashed: boolean;
  plan: LatLng[];
  onPinPress?: (id: string) => void;
}) {
  const { default: NativeMapView, Marker, Polyline, PROVIDER_GOOGLE } = loadMaps();
  const ref = useRef<MapView>(null);

  useEffect(() => {
    if (pins.length < 2) return;
    const t = setTimeout(() => {
      ref.current?.fitToCoordinates(
        pins.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: FIT_PADDING, animated: true },
      );
    }, 300);
    return () => clearTimeout(t);
    // Refit only when the set of pins changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  const first = pins[0];

  return (
    <NativeMapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
      showsUserLocation
      showsMyLocationButton={false}
      toolbarEnabled={false}
      initialRegion={{ latitude: first.lat, longitude: first.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
    >
      {plan.length >= 2 ? (
        <Polyline coordinates={plan} strokeColor="#334155" strokeWidth={3} lineDashPattern={[2, 7]} />
      ) : null}
      {line.length >= 2 ? (
        <Polyline
          testID="delivery-map-route"
          coordinates={line}
          strokeColor={colors.brand[500]}
          strokeWidth={4}
          lineDashPattern={dashed ? [8, 6] : undefined}
        />
      ) : null}
      {pins.map((pin) => (
        <Marker
          key={pin.id}
          coordinate={{ latitude: pin.lat, longitude: pin.lng }}
          title={pin.title}
          description={pin.description}
          onPress={onPinPress ? () => onPinPress(pin.id) : undefined}
          zIndex={pin.highlighted ? 10 : 1}
        >
          <View
            style={{
              minWidth: pin.highlighted ? 34 : 28,
              height: pin.highlighted ? 34 : 28,
              paddingHorizontal: 6,
              borderRadius: 17,
              backgroundColor: TONE[pin.tone ?? 'brand'],
              borderWidth: pin.highlighted ? 3 : 2,
              borderColor: '#ffffff',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: pin.highlighted ? 13 : 11 }}>
              {pin.label}
            </Text>
          </View>
        </Marker>
      ))}
    </NativeMapView>
  );
}

// ── OpenStreetMap fallback ───────────────────────────────────────────────────

function webState(
  pins: MapPin[],
  fitKey: string,
  line: LatLng[],
  dashed: boolean,
  me: { lat: number; lng: number } | null,
  plan: LatLng[],
): WebMapState {
  return {
    pins: pins.map((p) => ({
      id: p.id,
      lat: p.lat,
      lng: p.lng,
      label: p.label,
      title: p.title,
      color: TONE[p.tone ?? 'brand'],
      highlighted: p.highlighted,
    })),
    me: me ? [me.lat, me.lng] : null,
    line: line.map((p) => [p.latitude, p.longitude]),
    dashed,
    plan: plan.map((p) => [p.latitude, p.longitude]),
    fitKey,
  };
}

function WebDeliveryMap({
  pins,
  fitKey,
  line,
  dashed,
  me,
  plan,
  onPinPress,
}: {
  pins: MapPin[];
  fitKey: string;
  line: LatLng[];
  dashed: boolean;
  me: { lat: number; lng: number } | null;
  plan: LatLng[];
  onPinPress?: (id: string) => void;
}) {
  const WebViewLib = loadWebView();
  const web = useRef<WebView>(null);
  const [failed, setFailed] = useState(false);
  const meLat = me?.lat ?? null;
  const meLng = me?.lng ?? null;
  const state = useMemo(
    () => webState(pins, fitKey, line, dashed, meLat !== null && meLng !== null ? { lat: meLat, lng: meLng } : null, plan),
    [pins, fitKey, line, dashed, meLat, meLng, plan],
  );
  // Built once: a new string would reload the page and lose the rider's pan/zoom.
  const [html] = useState(() => leafletHtml(state, colors.brand[500]));
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    web.current?.injectJavaScript(`window.ahaarUpdate && window.ahaarUpdate(${inlineJson(state)}); true;`);
  }, [state]);

  if (failed || !WebViewLib) return <MapUnavailable />;
  const { WebView: NativeWebView } = WebViewLib;

  return (
    <NativeWebView
      ref={web}
      testID="delivery-map-osm"
      style={StyleSheet.absoluteFill}
      originWhitelist={['*']}
      source={{ html, baseUrl: 'https://ahaar.store' }}
      onMessage={(event) => {
        const pin = tappedPin(event.nativeEvent.data);
        if (pin) onPinPress?.(pin);
        else if (event.nativeEvent.data.includes('"error"')) setFailed(true);
      }}
      onError={() => setFailed(true)}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      nestedScrollEnabled
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
    />
  );
}

function MapUnavailable() {
  return (
    <View style={StyleSheet.absoluteFill} className="items-center justify-center bg-surface-muted px-6">
      <Text className="text-center text-xs text-text-muted">
        Map can&apos;t load right now. Navigate still opens Google Maps.
      </Text>
    </View>
  );
}

/** A map that throws while rendering shows a note instead of taking the screen down. */
class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <MapUnavailable /> : this.props.children;
  }
}

const styles = StyleSheet.create({
  shadow: {
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
