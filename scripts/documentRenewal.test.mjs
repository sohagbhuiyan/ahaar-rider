// Unit tests for src/lib/documentRenewal.ts: renewing documents after activation.
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { expiryLabel, renewalState, renewalsNeeded, validateRenewalExpiry } from '../src/lib/documentRenewal.ts';

function doc(over = {}) {
  return {
    document_type: 'iqama',
    expiry_date: '2027-06-01',
    is_expired: false,
    expires_soon: false,
    days_until_expiry: 180,
    renewal: null,
    ...over,
  };
}

const renewal = (status, over = {}) => ({
  status,
  document_number: 'NEW',
  expiry_date: '2029-01-01',
  file_url: null,
  file_is_pdf: false,
  rejection_reason: null,
  submitted_at: null,
  ...over,
});

test('a waiting or refused renewal outranks the expiry state', () => {
  assert.equal(renewalState(doc()), 'ok');
  assert.equal(renewalState(doc({ expires_soon: true, days_until_expiry: 6 })), 'expiring');
  assert.equal(renewalState(doc({ is_expired: true })), 'expired');
  assert.equal(renewalState(doc({ is_expired: true, renewal: renewal('submitted') })), 'pending');
  assert.equal(renewalState(doc({ expires_soon: true, renewal: renewal('rejected') })), 'rejected');
});

test('expiry labels count whole days', () => {
  assert.equal(expiryLabel(doc({ days_until_expiry: 0 })), 'Expires today');
  assert.equal(expiryLabel(doc({ days_until_expiry: 1 })), 'Expires tomorrow');
  assert.equal(expiryLabel(doc({ days_until_expiry: 7 })), 'Expires in 7 days');
  assert.equal(expiryLabel(doc({ is_expired: true, days_until_expiry: -2 })), 'Expired');
  assert.equal(expiryLabel(doc({ days_until_expiry: null })), null);
});

test('lists what needs renewing, most urgent first, skipping ones already in review', () => {
  const items = [
    doc({ document_type: 'a', expires_soon: true, days_until_expiry: 20 }),
    doc({ document_type: 'b' }),
    doc({ document_type: 'c', expires_soon: true, days_until_expiry: 3 }),
    doc({ document_type: 'd', is_expired: true, days_until_expiry: -1 }),
    doc({ document_type: 'e', expires_soon: true, renewal: renewal('submitted') }),
    doc({ document_type: 'f', renewal: renewal('rejected') }),
  ];
  assert.deepEqual(
    renewalsNeeded(items).map((d) => d.document_type),
    ['d', 'f', 'c', 'a'],
  );
});

test('a renewal must be valid after today and outlast a still-valid current copy', () => {
  const today = new Date(2026, 11, 3);
  const current = doc({ expiry_date: '2027-01-15' });

  assert.equal(validateRenewalExpiry('', current, today), 'Expiry date is required');
  assert.equal(validateRenewalExpiry('2027-02-30', current, today), 'Enter a real date');
  assert.equal(validateRenewalExpiry('2026-12-03', current, today), 'The renewed document must be valid after today');
  assert.match(validateRenewalExpiry('2027-01-15', current, today), /after the current one \(2027-01-15\)/);
  assert.equal(validateRenewalExpiry('2029-01-15', current, today), null);

  // An expired document only needs a future date.
  const expired = doc({ expiry_date: '2026-11-30', is_expired: true });
  assert.equal(validateRenewalExpiry('2026-12-04', expired, today), null);
});
