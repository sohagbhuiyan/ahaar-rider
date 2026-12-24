import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, addMonths, businessToday, dayLabel, durationLabel, monthLabel, whenLabel } from '../src/lib/reports.ts';

test('today is the Riyadh day', () => {
  assert.equal(businessToday(Date.parse('2026-12-31T21:30:00Z')), '2027-01-01');
  assert.equal(businessToday(Date.parse('2026-12-31T20:59:00Z')), '2026-12-31');
});

test('days and months step over year ends', () => {
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
});

test('labels', () => {
  assert.equal(dayLabel('2026-12-23'), 'Wed 23 Dec');
  assert.equal(monthLabel('2026-12'), 'December 2026');
  assert.equal(whenLabel('2026-12-23T22:05:00Z'), '24 Dec, 01:05');
  assert.equal(whenLabel(null), '');
  assert.deepEqual([45, 60, 95, 1440, 3000].map(durationLabel), ['45 min', '1 h', '1 h 35 min', '1 day', '2 days']);
});
