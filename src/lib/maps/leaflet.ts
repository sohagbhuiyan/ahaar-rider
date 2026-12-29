/**
 * The OpenStreetMap fallback page for `DeliveryMap`: Leaflet with
 * OpenStreetMap's own tiles, the same tiles and Leaflet version as the customer
 * app's TrackingMap / PickerMap. Pure (string in, string out) so the node
 * tests check it without a WebView.
 *
 * Built once per map; later changes arrive through `window.ahaarUpdate(state)`
 * so the page (and the rider's pan/zoom) survives each refetch.
 */

export interface WebPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  title: string;
  color: string;
  highlighted?: boolean;
}

export interface WebMapState {
  pins: WebPin[];
  /** The rider's last reported position (blue dot), when known. */
  me: [number, number] | null;
  line: [number, number][];
  /** The suggested way past the stops still to do, in order: thin and dashed under the road. */
  plan?: [number, number][];
  dashed: boolean;
  /** Bumped by the caller when the set of pins changes: the page re-frames once. */
  fitKey: string;
}

export const LEAFLET_VERSION = '1.9.4';
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** The pin a message from the page says was tapped, else null. */
export function tappedPin(message: string): string | null {
  try {
    const data = JSON.parse(message) as { type?: string; id?: unknown };
    return data.type === 'pin' && typeof data.id === 'string' ? data.id : null;
  } catch {
    return null;
  }
}

/** JSON safe to inline in a <script>: no `</script>` or line separators can end it early. */
export function inlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function leafletHtml(initial: WebMapState, lineColor: string): string {
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css" />
<style>
html,body,#map{height:100%;margin:0;padding:0;background:#eceef1}
.leaflet-control-attribution{font-size:9px}
.pin{min-width:28px;height:28px;padding:0 6px;box-sizing:border-box;border-radius:14px;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font:800 11px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.pin.hi{height:34px;min-width:34px;border-radius:17px;border-width:3px;font-size:13px}
.me{width:16px;height:16px;border-radius:8px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2)}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js"></script>
<script>
(function () {
  function post(m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  if (!window.L) { post({ type: 'error' }); return; }
  var map = L.map('map', { zoomControl: false });
  L.tileLayer('${TILE_URL}', {
    maxNativeZoom: 19, maxZoom: 20, attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  var pins = [], me = null, line = null, plan = null, lastFit = '', fitted = false;
  function frame(s) {
    var pts = s.pins.map(function (p) { return [p.lat, p.lng]; });
    if (s.me) pts.push(s.me);
    if (!pts.length) return;
    if (pts.length === 1) map.setView(pts[0], 15); else map.fitBounds(pts, { padding: [40, 40], maxZoom: 17 });
  }
  window.ahaarUpdate = function (s) {
    pins.forEach(function (m) { map.removeLayer(m); }); pins = [];
    s.pins.forEach(function (p) {
      var icon = L.divIcon({ className: '', html: '<div class="pin' + (p.highlighted ? ' hi' : '') + '" style="background:' + esc(p.color) + '">' + esc(p.label) + '</div>', iconSize: null });
      pins.push(L.marker([p.lat, p.lng], { icon: icon, title: p.title, zIndexOffset: p.highlighted ? 1000 : 0 }).on('click', function () { post({ type: 'pin', id: p.id }); }).addTo(map));
    });
    if (me) { map.removeLayer(me); me = null; }
    if (s.me) me = L.marker(s.me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 2000 }).addTo(map);
    if (plan) { map.removeLayer(plan); plan = null; }
    if (s.plan && s.plan.length >= 2) plan = L.polyline(s.plan, { color: '#334155', weight: 3, opacity: 0.75, dashArray: '2 7', interactive: false }).addTo(map);
    if (line) { map.removeLayer(line); line = null; }
    if (s.line.length >= 2) line = L.polyline(s.line, { color: '${lineColor}', weight: 4, dashArray: s.dashed ? '8 6' : null }).addTo(map);
    // Re-frame only when the stops change, never on an ordinary refetch.
    if (!fitted || s.fitKey !== lastFit) { fitted = true; lastFit = s.fitKey; frame(s); }
    last = s;
  };
  var last = null;
  window.addEventListener('resize', function () { map.invalidateSize(); if (last) frame(last); });
  window.ahaarUpdate(${inlineJson(initial)});
})();
</script>
</body>
</html>`;
}
