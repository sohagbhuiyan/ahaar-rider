// Unit tests for the SAR currency display in src/lib/utils.ts.
// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { displayCurrency, formatMoney } from '../src/lib/utils.ts';

test('SAR is the default and fallback', () => {
  assert.equal(displayCurrency('SAR'), 'SAR');
  assert.equal(displayCurrency(undefined), 'SAR');
  assert.equal(displayCurrency(null), 'SAR');
  assert.equal(displayCurrency('  '), 'SAR');
});

test('legacy EUR rows display as SAR', () => {
  assert.equal(displayCurrency('EUR'), 'SAR');
  assert.equal(displayCurrency('eur'), 'SAR');
});

test('formatMoney', () => {
  assert.equal(formatMoney(12.5), 'SAR 12.50');
  assert.equal(formatMoney('7', 'EUR'), 'SAR 7.00');
  assert.equal(formatMoney(null, null), 'SAR 0.00');
  assert.equal(formatMoney('abc', 'SAR'), 'SAR 0.00');
});
