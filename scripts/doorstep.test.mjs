// Unit tests for src/lib/doorstep.ts: the bike doorstep (arrive, call, wait, report unreachable).
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  FALLBACK_ISSUE_REASONS,
  callsMadeLabel,
  canReportUnreachable,
  contactMessage,
  contactUrl,
  formatClock,
  formatCountdown,
  issuePayload,
  issueReasons,
  unreachableChecklist,
  waitRemainingMs,
} from '../src/lib/doorstep.ts';
import { normalizePhone } from '../src/lib/phone.ts';

const ARRIVED = '2026-11-30T12:00:00Z';
const READY = '2026-11-30T12:10:00Z';
const at = (iso) => new Date(iso).getTime();

function handoff(over = {}) {
  return {
    arrived_at: ARRIVED,
    calls: 0,
    min_calls: 2,
    wait_minutes: 10,
    ready_at: READY,
    can_report_unreachable: false,
    missing: ['calls', 'wait'],
    ...over,
  };
}

// --- time -------------------------------------------------------------------

test('waitRemainingMs counts down and never goes negative', () => {
  assert.equal(waitRemainingMs(READY, at('2026-11-30T12:05:30Z')), 270_000);
  assert.equal(waitRemainingMs(READY, at('2026-11-30T12:10:00Z')), 0);
  assert.equal(waitRemainingMs(READY, at('2026-11-30T12:30:00Z')), 0);
  assert.equal(waitRemainingMs(null, 0), null);
  assert.equal(waitRemainingMs('not a date', 0), null);
});

test('formatCountdown', () => {
  assert.equal(formatCountdown(270_000), '04:30');
  assert.equal(formatCountdown(600_000), '10:00');
  assert.equal(formatCountdown(1), '00:01'); // rounds up: 00:00 only once the wait is over
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-5), '00:00');
  assert.equal(formatCountdown(3_723_000), '1:02:03');
});

test('formatClock is local HH:MM', () => {
  const d = new Date(2026, 10, 30, 9, 5); // local time
  assert.equal(formatClock(d.toISOString()), '09:05');
  assert.equal(formatClock(new Date(2026, 10, 30, 21, 47).toISOString()), '21:47');
  assert.equal(formatClock(null), null);
  assert.equal(formatClock('nope'), null);
});

// --- unreachable gate ---------------------------------------------------------

test('checklist before arriving', () => {
  const items = unreachableChecklist(handoff({ arrived_at: null, ready_at: null, missing: ['arrive', 'calls', 'wait'] }), 0);
  assert.deepEqual(
    items.map((i) => [i.key, i.done, i.label]),
    [
      ['arrive', false, 'Arrive: tap "I\'ve arrived"'],
      ['calls', false, 'Call 2 more times'],
      ['wait', false, 'Wait 10 min at the door'],
    ],
  );
});

test('checklist at the door: calls left and a live wait', () => {
  const items = unreachableChecklist(handoff({ calls: 1 }), at('2026-11-30T12:05:30Z'));
  assert.deepEqual(
    items.map((i) => [i.key, i.done, i.label]),
    [
      ['arrive', true, 'Arrived at the address'],
      ['calls', false, 'Call 1 more time'],
      ['wait', false, 'Wait 04:30'],
    ],
  );
});

test('checklist all done', () => {
  const items = unreachableChecklist(handoff({ calls: 3 }), at('2026-11-30T12:10:00Z'));
  assert.ok(items.every((i) => i.done));
  assert.equal(items[1].label, 'Called 3 times');
  assert.equal(items[2].label, 'Waited at the door');
});

test('no call or wait rule configured: only arrival matters', () => {
  const h = handoff({ min_calls: 0, wait_minutes: 0, ready_at: ARRIVED });
  assert.deepEqual(unreachableChecklist(h, at(ARRIVED)).map((i) => i.key), ['arrive']);
  assert.equal(canReportUnreachable(h, at(ARRIVED)), true);
  assert.equal(canReportUnreachable({ ...h, arrived_at: null, ready_at: null }, at(ARRIVED)), false);
});

test('canReportUnreachable', () => {
  assert.equal(canReportUnreachable(null, 0), true, 'before pickup the server does not gate it');
  assert.equal(canReportUnreachable(undefined, 0), true);
  assert.equal(canReportUnreachable(handoff({ can_report_unreachable: true, calls: 0 }), 0), true, 'server says yes');
  assert.equal(canReportUnreachable(handoff({ calls: 2 }), at('2026-11-30T12:09:59Z')), false, 'still waiting');
  assert.equal(canReportUnreachable(handoff({ calls: 2 }), at('2026-11-30T12:10:00Z')), true, 'wait passed since the poll');
  assert.equal(canReportUnreachable(handoff({ calls: 1 }), at('2026-11-30T13:00:00Z')), false, 'not enough calls');
});

test('callsMadeLabel', () => {
  assert.equal(callsMadeLabel(handoff({ calls: 1 })), 'Calls made: 1 / 2');
});

// --- contact -------------------------------------------------------------------

test('contactMessage with and without cash', () => {
  assert.equal(contactMessage(512), "Hi, this is your Ahaar rider with order #512. I'm at your address.");
  assert.equal(
    contactMessage(512, 'SAR 123.00'),
    "Hi, this is your Ahaar rider with order #512. I'm at your address. Total to pay in cash: SAR 123.00.",
  );
  assert.equal(contactMessage(512, null), contactMessage(512));
});

test('contactUrl per channel', () => {
  const phone = normalizePhone('+966 51 234 5678');
  const msg = contactMessage(7, 'SAR 9.50');
  const enc = encodeURIComponent(msg);
  assert.equal(contactUrl('call', phone), 'tel:+966512345678');
  assert.equal(contactUrl('call', phone, msg), 'tel:+966512345678', 'calls carry no text');
  assert.equal(contactUrl('whatsapp', phone, msg), `https://wa.me/966512345678?text=${enc}`);
  assert.equal(contactUrl('whatsapp', phone), 'https://wa.me/966512345678');
  assert.equal(contactUrl('sms', phone, msg, 'android'), `sms:+966512345678?body=${enc}`);
  assert.equal(contactUrl('sms', phone, msg, 'ios'), `sms:+966512345678&body=${enc}`);
  assert.equal(contactUrl('sms', phone), 'sms:+966512345678');
  assert.ok(!enc.includes(' ') && !enc.includes('#'), 'message is URL-encoded');
});

// --- report a problem ------------------------------------------------------------

test('issueReasons uses the server list, else the local one', () => {
  const server = [
    { code: 'customer_refused', label: 'Refused' },
    { code: 'other', label: 'Other' },
  ];
  assert.deepEqual(issueReasons(server), server);
  assert.deepEqual(issueReasons(undefined), [...FALLBACK_ISSUE_REASONS]);
  assert.deepEqual(issueReasons([]), [...FALLBACK_ISSUE_REASONS]);
  assert.deepEqual(issueReasons([{ code: 'made_up', label: 'X' }, { code: 'other', label: '' }]), [...FALLBACK_ISSUE_REASONS]);
  assert.deepEqual(issueReasons([{ code: 'made_up', label: 'X' }, ...server]), server, 'unknown codes dropped');
});

test('fallback list covers every backend code once', () => {
  const codes = FALLBACK_ISSUE_REASONS.map((r) => r.code).sort();
  assert.deepEqual(codes, [
    'customer_refused',
    'customer_unreachable',
    'kitchen_not_ready',
    'order_damaged',
    'other',
    'vehicle_problem',
    'wrong_address',
  ]);
});

test('issuePayload', () => {
  const refused = { code: 'customer_refused', label: 'Customer refused the order' };
  const other = { code: 'other', label: 'Other' };
  assert.deepEqual(issuePayload(null, ''), { ok: false, error: 'Choose what went wrong.' });
  assert.deepEqual(issuePayload(refused, '  '), { ok: true, payload: { reason_code: 'customer_refused' } });
  assert.deepEqual(issuePayload(refused, ' said no '), {
    ok: true,
    payload: { reason_code: 'customer_refused', reason: 'Customer refused the order: said no' },
  });
  assert.deepEqual(issuePayload(other, ' '), { ok: false, error: 'Describe the problem.' });
  assert.deepEqual(issuePayload(other, ' gate locked '), { ok: true, payload: { reason_code: 'other', reason: 'gate locked' } });
  const long = issuePayload(refused, 'x'.repeat(400));
  assert.equal(long.ok && long.payload.reason.length, 255);
});
