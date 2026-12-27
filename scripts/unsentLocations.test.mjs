// Unit tests for src/lib/location/unsent.ts: positions kept while the phone has no internet.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_AGE_MS, MAX_POINTS, parseStored, stillUseful, withoutSent } from '../src/lib/location/unsent.ts';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const point = (secondsAgo, lat = 24.7) => ({ lat, lng: 46.6, recorded_at: new Date(NOW - secondsAgo * 1000).toISOString() });

test('old points are dropped, so the rider never appears where they were long ago', () => {
  const kept = stillUseful([point(MAX_AGE_MS / 1000 + 5), point(60), point(5)], NOW);
  assert.equal(kept.length, 2);
});

test('never more than the server takes, the newest first to stay', () => {
  const kept = stillUseful(Array.from({ length: 100 }, (_, i) => point(200 - i)), NOW);
  assert.equal(kept.length, MAX_POINTS);
  assert.equal(kept.at(-1).recorded_at, point(101).recorded_at);
});

test('a point recorded while a batch was on its way is not lost', () => {
  const [a, b, c] = [point(30), point(20), point(10)];
  assert.deepEqual(withoutSent([a, b, c], [a, b]), [c]);
  // The oldest fell off the full buffer meanwhile: the new one still stays.
  assert.deepEqual(withoutSent([b, c], [a, b]), [c]);
});

test('stored points come back after a restart; damaged storage is ignored', () => {
  assert.equal(parseStored(JSON.stringify([point(60)]), NOW).length, 1);
  for (const raw of [null, '', '{', '{"a":1}', '[1,null,{"lat":"x"}]']) assert.deepEqual(parseStored(raw, NOW), []);
});
