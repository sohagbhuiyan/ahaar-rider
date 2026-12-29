// Unit tests for src/lib/maps/route.ts + leaflet.ts: the road, ETA and OpenStreetMap fallback page.
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inlineJson, leafletHtml, tappedPin, TILE_URL } from '../src/lib/maps/leaflet.ts';
import { decodePolyline, etaMinutes, etaText, isStraightLine, routeLine } from '../src/lib/maps/route.ts';

// Google's documented example: (38.5,-120.2) → (40.7,-120.95) → (43.252,-126.453).
const SAMPLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

const route = (over = {}) => ({
  towards: 'destination',
  from: { lat: 24.7, lng: 46.68 },
  polyline: null,
  distance_m: 4300,
  duration_s: 600,
  eta: null,
  ...over,
});

test('decodes the Google polyline example, and survives garbage', () => {
  assert.deepEqual(decodePolyline(SAMPLE), [
    { latitude: 38.5, longitude: -120.2 },
    { latitude: 40.7, longitude: -120.95 },
    { latitude: 43.252, longitude: -126.453 },
  ]);
  assert.deepEqual(decodePolyline(null), []);
  assert.equal(decodePolyline(SAMPLE.slice(0, 12)).length, 1, 'a cut string keeps what decoded');
});

test('draws the road when the server has one, else a dashed straight line from the rider', () => {
  const road = route({ polyline: SAMPLE });
  assert.equal(routeLine(road, { lat: 1, lng: 2 }).length, 3);
  assert.equal(isStraightLine(road), false);

  const guess = route();
  assert.deepEqual(routeLine(guess, { lat: 24.71, lng: 46.69 }), [
    { latitude: 24.7, longitude: 46.68 },
    { latitude: 24.71, longitude: 46.69 },
  ]);
  assert.equal(isStraightLine(guess), true);

  assert.deepEqual(routeLine(route({ from: null }), { lat: 1, lng: 2 }), [], 'no idea where the rider is');
  assert.deepEqual(routeLine(null, { lat: 1, lng: 2 }), []);
});

test('ETA counts down from the server time, else uses the duration', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  assert.equal(etaMinutes(route({ eta: '2026-12-01T10:07:30Z' }), now), 8);
  assert.equal(etaMinutes(route({ eta: '2026-12-01T09:50:00Z' }), now), 0, 'late is 0, not negative');
  assert.equal(etaMinutes(route({ eta: 'nonsense', duration_s: 125 }), now), 3);
  assert.equal(etaMinutes(null, now), null);
});

test('ETA chip text', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  assert.equal(etaText(route({ eta: '2026-12-01T10:12:00Z' }), now), '12 min · 4.3 km');
  assert.equal(
    etaText(route({ towards: 'pickup', eta: '2026-12-01T10:05:00Z', distance_m: 1500 }), now),
    '5 min · 1.5 km to the kitchen',
  );
  assert.equal(etaText(route({ eta: '2026-12-01T10:00:20Z', distance_m: 280 }), now), 'Arriving now · 300 m');
  assert.equal(etaText(route({ eta: '2026-12-01T10:03:00Z', distance_m: 0 }), now), '3 min');
  assert.equal(etaText(null, now), null);
});

test('OpenStreetMap page: Leaflet + OpenStreetMap tiles, line style and state inlined safely', () => {
  const html = leafletHtml(
    {
      pins: [{ id: 'stop-1', lat: 24.7, lng: 46.6, label: '1', title: '1. </script><b>x', color: '#f00' }],
      me: [24.71, 46.61],
      line: [[24.71, 46.61], [24.7, 46.6]],
      dashed: true,
      fitKey: 'k',
    },
    '#EA580C',
  );
  assert.ok(html.includes('unpkg.com/leaflet@1.9.4/dist/leaflet.js'));
  assert.ok(html.includes(TILE_URL));
  assert.ok(html.includes("color: '#EA580C'"));
  assert.ok(html.includes("dashArray: s.dashed ? '8 6' : null"));
  // A customer name can't close the script tag.
  assert.equal(html.split('</script>').length, 3, 'only the two real closing tags');
  assert.ok(html.includes('\\u003c/script>'));
  assert.equal(inlineJson('a\u2028b'), '"a\\u2028b"');
});

test('the map page draws the suggested way and reports the tapped pin', () => {
  const html = leafletHtml({ pins: [], me: null, line: [], dashed: false, plan: [[21.5, 39.1], [21.6, 39.2]], fitKey: 'a' }, '#EA580C');
  assert.match(html, /"plan":\[\[21\.5,39\.1\],\[21\.6,39\.2\]\]/);
  assert.equal(tappedPin('{"type":"pin","id":"l7"}'), 'l7');
  assert.equal(tappedPin('{"type":"error"}'), null);
  assert.equal(tappedPin('nonsense'), null);
});
