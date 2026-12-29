import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countsLabel,
  distanceLabel,
  districtsLabel,
  donePercent,
  findDistrict,
  findLocation,
  nextDistrict,
  nextLocation,
  pinOf,
  placesLabel,
  plannedPath,
  progressLabel,
} from '../src/lib/districts.ts';

const counts = (boxes, delivered = 0, failed = 0, orders = boxes) => ({ boxes, orders, delivered, failed, remaining: boxes - delivered - failed });
const safa = { key: 'd1', name: 'As Safa', ...counts(35), locations: [{ key: 'l7', ...counts(3) }] };
const rawdah = { key: 'd2', name: 'Al Rawdah', ...counts(1), locations: [] };
const day = {
  ...counts(37, 0, 0, 36),
  meals: [
    { slot_id: 1, districts: [safa, rawdah] },
    { slot_id: 3, districts: [{ ...safa, ...counts(1) }] },
  ],
};

test('counts read naturally', () => {
  assert.equal(countsLabel(day), '37 boxes · 36 orders');
  assert.equal(countsLabel(counts(1)), '1 box · 1 order');
  assert.equal(placesLabel(safa), '1 location · 35 orders');
});

test('a district served at lunch and dinner is one district', () => {
  assert.equal(districtsLabel(day), '2 districts');
});

test('progress says what is left, and never calls a failed box delivered', () => {
  assert.equal(progressLabel(counts(3)), 'To deliver');
  assert.equal(progressLabel(counts(3, 1)), '2 left');
  assert.equal(progressLabel(counts(3, 3)), 'All delivered');
  assert.equal(progressLabel(counts(3, 2, 1)), 'Done · 1 not delivered');
  assert.equal(donePercent(counts(4, 1, 1)), 50);
  assert.equal(donePercent(counts(0)), 0);
});

test('a district is looked up within its meal', () => {
  assert.equal(findDistrict(day, '3', 'd1')?.district.boxes, 1);
  assert.equal(findDistrict(day, '3', 'd2'), null);
  assert.equal(findDistrict(undefined, '1', 'd1'), null);
  assert.equal(findLocation(safa, 'l7')?.boxes, 3);
  assert.equal(findLocation(safa, 'l8'), null);
});

test('the way ahead: next place, planned line and next district', () => {
  const place = (key, position, done, lat = 21.5) => ({ key, position, ...counts(1, done ? 1 : 0), address: { lat, lng: lat == null ? null : 39.1 } });
  const d = { key: 'd1', ...counts(4, 1), next_location_key: 'l2', locations: [place('l1', 1, true), place('l2', 2, false, 21.6), place('l3', 3, false, null), place('l4', 4, false, 21.7)] };
  assert.equal(nextLocation(d)?.key, 'l2');
  assert.deepEqual(plannedPath(d), [{ latitude: 21.6, longitude: 39.1 }, { latitude: 21.7, longitude: 39.1 }], 'no finished place, no place without a pin');
  assert.equal(pinOf(d.locations[2]), null);
  const done = { key: 'd0', ...counts(1, 1) };
  const other = { key: 'd2', ...counts(2) };
  const last = { key: 'd3', ...counts(2) };
  assert.equal(nextDistrict({ next_district_key: 'd3', districts: [done, other, last] }, done)?.key, 'd3');
  assert.equal(nextDistrict({ next_district_key: 'd0', districts: [done, other] }, done)?.key, 'd2');
  assert.equal(nextDistrict({ next_district_key: null, districts: [done] }, done), null);
  assert.equal(distanceLabel(4.24), 'about 4.2 km');
  assert.equal(distanceLabel(0.4), 'under 1 km');
  assert.equal(distanceLabel(0), null);
});
