/**
 * The road on the rider's map and its ETA. Pure (no React Native), so the
 * node tests import it directly.
 *
 * The server sends `route` on a job (to the kitchen until pickup, then to the
 * customer) and on a car route on the road (to the next stop), computed from
 * the rider's last reported position with the server's Google key. Without a
 * key the server estimates the time and sends no polyline: the map then draws
 * a dashed straight line, as the customer app does.
 */
import type { RiderRoute } from '../api/types.ts';

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Google's Encoded Polyline Algorithm Format; malformed input yields what decoded so far. */
export function decodePolyline(encoded: string | null | undefined, precision = 5): LatLng[] {
  if (!encoded) return [];
  const factor = 10 ** precision;
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) return null;
      byte = encoded.charCodeAt(index++) - 63;
      if (byte < 0 || byte > 63) return null;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    points.push({ latitude: lat / factor, longitude: lng / factor });
  }
  return points;
}

/**
 * The line to draw: the decoded road, else a straight rider → target line,
 * else nothing (no route, or no idea where the rider is).
 */
export function routeLine(route: RiderRoute | null | undefined, target: { lat: number; lng: number } | null): LatLng[] {
  if (!route) return [];
  const decoded = decodePolyline(route.polyline);
  if (decoded.length >= 2) return decoded;
  if (!route.from || !target) return [];
  return [
    { latitude: route.from.lat, longitude: route.from.lng },
    { latitude: target.lat, longitude: target.lng },
  ];
}

/** True when the line is a guess (no road from the server): drawn dashed. */
export function isStraightLine(route: RiderRoute | null | undefined): boolean {
  return !route?.polyline;
}

/** Minutes until arrival: from `eta` when it parses, else `duration_s`. */
export function etaMinutes(route: RiderRoute | null | undefined, now: number = Date.now()): number | null {
  if (!route) return null;
  if (route.eta) {
    const at = Date.parse(route.eta);
    if (Number.isFinite(at)) return Math.max(0, Math.ceil((at - now) / 60_000));
  }
  if (typeof route.duration_s === 'number' && route.duration_s >= 0) return Math.ceil(route.duration_s / 60);
  return null;
}

/** "12 min · 4.3 km to the kitchen" / "Arriving now · 300 m". Null without a route. */
export function etaText(route: RiderRoute | null | undefined, now: number = Date.now()): string | null {
  const minutes = etaMinutes(route, now);
  if (minutes === null || !route) return null;
  const time = minutes <= 1 ? 'Arriving now' : `${minutes} min`;
  const meters = route.distance_m;
  const distance =
    typeof meters === 'number' && meters > 0
      ? meters < 1000
        ? `${Math.round(meters / 50) * 50 || 50} m`
        : `${(meters / 1000).toFixed(1)} km`
      : null;
  const towards = route.towards === 'pickup' ? 'to the kitchen' : null;
  return [time, distance && towards ? `${distance} ${towards}` : (distance ?? towards)].filter(Boolean).join(' · ');
}
