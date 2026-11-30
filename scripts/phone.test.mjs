// Unit tests for src/lib/phone.ts — the shared phone contract test vectors.
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PHONE_COUNTRIES,
  formatPhoneDisplay,
  normalizePhone,
  splitPhone,
} from '../src/lib/phone.ts';

const vectors = [
  ['0512345678', '966', '+966512345678'],
  ['512345678', '966', '+966512345678'],
  ['966512345678', '966', '+966512345678'],
  ['+966 51 234 5678', '880', '+966512345678'],
  ['00966512345678', undefined, '+966512345678'],
  ['01712345678', '880', '+8801712345678'],
  ['1712345678', '880', '+8801712345678'],
  ['01712345678', undefined, '+8801712345678'],
  ['0512345678', undefined, '+966512345678'],
  ['8801712345678', undefined, '+8801712345678'],
  ['+971 50 123 4567', undefined, '+971501234567'],
  ['0501234567', '971', '+971501234567'],
  ['12345', '966', null],
  ['05123456789', '966', null],
  ['+44 7400 123456', undefined, '+447400123456'],
  ['+86 138 0013 8000', undefined, '+8613800138000'],
  ['abc', undefined, null],
  ['', undefined, null],
];

for (const [input, dial, expected] of vectors) {
  test(`normalizePhone(${JSON.stringify(input)}, ${dial ?? '-'}) → ${expected}`, () => {
    assert.equal(normalizePhone(input, dial), expected);
  });
}

test('picker dial accepts +966 / 966 / 00966', () => {
  for (const dial of ['+966', '966', '00966']) {
    assert.equal(normalizePhone('0512345678', dial), '+966512345678');
  }
});

test('splitPhone', () => {
  assert.deepEqual(splitPhone('+8801712345678'), { iso: 'BD', dial: '880', national: '1712345678' });
  assert.deepEqual(splitPhone('0512345678'), { iso: 'SA', dial: '966', national: '512345678' });
  assert.deepEqual(splitPhone(''), { iso: 'SA', dial: '966', national: '' });
  assert.deepEqual(splitPhone('12-34'), { iso: 'SA', dial: '966', national: '1234' });
});

test('formatPhoneDisplay', () => {
  assert.equal(formatPhoneDisplay('+966512345678'), '+966 512345678');
  assert.equal(formatPhoneDisplay('0512345678'), '+966 512345678');
  assert.equal(formatPhoneDisplay('+8613800138000'), '+8613800138000');
  assert.equal(formatPhoneDisplay('n/a'), 'n/a');
  assert.equal(formatPhoneDisplay(null), '');
});

test('country table: order, default SA, every example is valid', () => {
  assert.deepEqual(
    PHONE_COUNTRIES.map((c) => c.iso),
    ['SA', 'BD', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'EG', 'YE', 'SD', 'PK', 'IN', 'NP', 'LK', 'PH', 'ID', 'GB', 'US'],
  );
  for (const c of PHONE_COUNTRIES) {
    assert.equal(normalizePhone(c.example, c.dial), `+${c.dial}${c.example}`, c.iso);
  }
});
