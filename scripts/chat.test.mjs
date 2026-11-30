// Unit tests for src/lib/chat.ts and src/lib/chatPresence.ts: the delivery chat thread model.
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bubbleTick,
  canSend,
  chatErrorEffect,
  chatReducer,
  composerBanner,
  composerInfo,
  firstName,
  initialChatModel,
  isExpired,
  keepsFailedBubble,
  lastMessageId,
  mergeMessages,
  newClientId,
  pendingBubble,
  pollIntervalMs,
  readChatSummary,
  shouldPoll,
} from '../src/lib/chat.ts';
import { isChatOpen, refreshOpenChat, registerOpenChat } from '../src/lib/chatPresence.ts';

function msg(id, over = {}) {
  return {
    id,
    mine: false,
    sender_role: 'customer',
    kind: 'text',
    text: `message ${id}`,
    template_code: null,
    client_id: null,
    created_at: '2026-12-01T18:00:00+03:00',
    ...over,
  };
}

function meta(over = {}) {
  return {
    state: 'open',
    can_send: true,
    closes_at: null,
    poll_seconds: 4,
    max_length: 500,
    my_role: 'rider',
    other_last_read_id: null,
    counterpart: { role: 'customer', name: 'Fatima' },
    templates: [{ code: 'outside', text: 'I am outside your address.' }],
    ...over,
  };
}

const ids = (list) => list.map((b) => b.id);
const NOW = '2026-12-01T18:05:00+03:00';

// --- merge / dedupe / ordering ---------------------------------------------------

test('mergeMessages appends new messages in id order', () => {
  const list = mergeMessages([], [msg(3), msg(1), msg(2)]);
  assert.deepEqual(ids(list), [1, 2, 3]);
  assert.ok(list.every((b) => b.status === 'sent'));
});

test('mergeMessages dedupes by id (a poll that overlaps the last one)', () => {
  const first = mergeMessages([], [msg(1), msg(2)]);
  const again = mergeMessages(first, [msg(2), msg(3)]);
  assert.deepEqual(ids(again), [1, 2, 3]);
  // The duplicate keeps its key: no remount.
  assert.equal(again[1].key, first[1].key);
});

test('mergeMessages returns the same list when nothing came in', () => {
  const list = mergeMessages([], [msg(1)]);
  assert.equal(mergeMessages(list, []), list);
});

test('mergeMessages never mutates its input', () => {
  const list = mergeMessages([], [msg(2)]);
  const copy = structuredClone(list);
  mergeMessages(list, [msg(1)]);
  assert.deepEqual(list, copy);
});

test('unconfirmed bubbles stay after every confirmed message, in the order written', () => {
  let list = mergeMessages([], [msg(1)]);
  list = [...list, pendingBubble({ body: 'a', client_id: 'A' }, 'a', NOW), pendingBubble({ body: 'b', client_id: 'B' }, 'b', NOW)];
  list = mergeMessages(list, [msg(2)]);
  assert.deepEqual(list.map((b) => b.id ?? b.client_id), [1, 2, 'A', 'B']);
});

test('lastMessageId is the highest confirmed id', () => {
  assert.equal(lastMessageId([]), 0);
  const list = [...mergeMessages([], [msg(4), msg(9)]), pendingBubble({ body: 'x', client_id: 'X' }, 'x', NOW)];
  assert.equal(lastMessageId(list), 9);
});

// --- optimistic send ----------------------------------------------------------------

test('pendingBubble is mine, sending, and keeps the payload for retry', () => {
  const text = pendingBubble({ body: 'hi', client_id: 'c1' }, 'hi', NOW);
  assert.equal(text.mine, true);
  assert.equal(text.status, 'sending');
  assert.equal(text.kind, 'text');
  assert.deepEqual(text.outbox, { body: 'hi', client_id: 'c1' });
  const quick = pendingBubble({ template_code: 'outside', client_id: 'c2' }, 'I am outside', NOW);
  assert.equal(quick.kind, 'template');
  assert.equal(quick.template_code, 'outside');
});

test('the server echo reconciles the optimistic bubble by client_id, keeping its key', () => {
  const pending = pendingBubble({ body: 'hi', client_id: 'c1' }, 'hi', NOW);
  const list = mergeMessages([pending], [msg(7, { mine: true, sender_role: 'rider', text: 'hi', client_id: 'c1' })]);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 7);
  assert.equal(list[0].status, 'sent');
  assert.equal(list[0].key, pending.key);
  assert.equal(list[0].outbox, undefined);
});

test('a poll that brings my message before the POST answers does not duplicate it', () => {
  let model = chatReducer(initialChatModel, { type: 'thread', messages: [msg(1)], meta: meta() });
  model = chatReducer(model, { type: 'queued', bubble: pendingBubble({ body: 'hi', client_id: 'c1' }, 'hi', NOW) });
  const echo = msg(2, { mine: true, sender_role: 'rider', text: 'hi', client_id: 'c1' });
  model = chatReducer(model, { type: 'thread', messages: [echo], meta: meta() });
  model = chatReducer(model, { type: 'sent', message: echo });
  assert.deepEqual(ids(model.bubbles), [1, 2]);
});

test('a failed send is marked, retried with the same client_id, then confirmed', () => {
  let model = chatReducer(initialChatModel, { type: 'thread', messages: [], meta: meta() });
  model = chatReducer(model, { type: 'queued', bubble: pendingBubble({ body: 'hi', client_id: 'c1' }, 'hi', NOW) });
  model = chatReducer(model, { type: 'send_failed', clientId: 'c1' });
  assert.equal(model.bubbles[0].status, 'failed');
  assert.equal(model.bubbles[0].outbox.client_id, 'c1');
  model = chatReducer(model, { type: 'retrying', clientId: 'c1' });
  assert.equal(model.bubbles[0].status, 'sending');
  model = chatReducer(model, { type: 'sent', message: msg(5, { mine: true, client_id: 'c1', text: 'hi' }) });
  assert.equal(model.bubbles.length, 1);
  assert.equal(model.bubbles[0].status, 'sent');
});

test('a refused send drops only its own bubble', () => {
  let model = chatReducer(initialChatModel, { type: 'thread', messages: [msg(1)], meta: meta() });
  model = chatReducer(model, { type: 'queued', bubble: pendingBubble({ body: 'a', client_id: 'A' }, 'a', NOW) });
  model = chatReducer(model, { type: 'queued', bubble: pendingBubble({ body: 'b', client_id: 'B' }, 'b', NOW) });
  model = chatReducer(model, { type: 'dropped', clientId: 'A' });
  assert.deepEqual(model.bubbles.map((b) => b.id ?? b.client_id), [1, 'B']);
});

// --- seen ticks -------------------------------------------------------------------------

test('bubbleTick: seen up to other_last_read_id, sent after it, none on theirs', () => {
  const [theirs, mineOld, mineNew] = mergeMessages([], [msg(1), msg(2, { mine: true }), msg(3, { mine: true })]);
  assert.equal(bubbleTick(theirs, 3), null);
  assert.equal(bubbleTick(mineOld, 2), 'seen');
  assert.equal(bubbleTick(mineNew, 2), 'sent');
  assert.equal(bubbleTick(mineOld, null), 'sent');
});

test('bubbleTick: sending and failed bubbles are never seen', () => {
  const pending = pendingBubble({ body: 'x', client_id: 'X' }, 'x', NOW);
  assert.equal(bubbleTick(pending, 999), 'sending');
  assert.equal(bubbleTick({ ...pending, status: 'failed' }, 999), 'failed');
});

// --- polling ------------------------------------------------------------------------------

const T = Date.parse('2026-12-01T18:00:00Z');
const poll = (over = {}) => shouldPoll({ focused: true, appActive: true, phase: 'open', closesAt: null, now: T, ...over });

test('shouldPoll: only while focused and in the foreground', () => {
  assert.equal(poll(), true);
  assert.equal(poll({ focused: false }), false);
  assert.equal(poll({ appActive: false }), false);
});

test('shouldPoll: open and read_only poll; everything else does not', () => {
  assert.equal(poll({ phase: 'read_only', closesAt: '2026-12-01T18:15:00Z' }), true);
  for (const phase of ['loading', 'error', 'gone', 'closed', 'unavailable']) {
    assert.equal(poll({ phase }), false, phase);
  }
});

test('shouldPoll: stops at closes_at', () => {
  assert.equal(poll({ phase: 'read_only', closesAt: '2026-12-01T18:00:01Z' }), true);
  assert.equal(poll({ phase: 'read_only', closesAt: '2026-12-01T18:00:00Z' }), false);
  assert.equal(poll({ phase: 'read_only', closesAt: '2026-12-01T17:59:00Z' }), false);
  assert.equal(isExpired('not a date', T), false);
  assert.equal(isExpired(null, T), false);
});

test('pollIntervalMs follows poll_seconds, clamped, defaulting to 4 s', () => {
  assert.equal(pollIntervalMs(4), 4000);
  assert.equal(pollIntervalMs(undefined), 4000);
  assert.equal(pollIntervalMs(0), 4000);
  assert.equal(pollIntervalMs(1), 2000);
  assert.equal(pollIntervalMs(600), 60000);
});

// --- errors → state ------------------------------------------------------------------------

test('chatErrorEffect maps every reason', () => {
  assert.deepEqual(chatErrorEffect('chat_read_only', 409, 'x'), { kind: 'read_only' });
  assert.deepEqual(chatErrorEffect('chat_closed', 410, 'x'), { kind: 'closed' });
  assert.deepEqual(chatErrorEffect('chat_unavailable', 409, 'x'), { kind: 'unavailable' });
  assert.equal(chatErrorEffect('not_participant', 403, 'x').kind, 'gone');
  assert.equal(chatErrorEffect('rate_limited', 429, 'x').kind, 'rate_limited');
  assert.deepEqual(chatErrorEffect('invalid_message', 422, 'Type a message first.'), { kind: 'invalid', message: 'Type a message first.' });
});

test('chatErrorEffect falls back on the status, then on transient', () => {
  assert.equal(chatErrorEffect(null, 410, 'x').kind, 'closed');
  assert.equal(chatErrorEffect(null, 403, 'x').kind, 'gone');
  assert.equal(chatErrorEffect(null, 429, 'x').kind, 'rate_limited');
  assert.deepEqual(chatErrorEffect(null, null, 'offline'), { kind: 'transient', message: 'offline' });
  assert.equal(chatErrorEffect(null, 500, 'x').kind, 'transient');
});

test('only transient send failures keep a retry bubble', () => {
  assert.equal(keepsFailedBubble({ kind: 'transient', message: '' }), true);
  for (const kind of ['read_only', 'closed', 'unavailable', 'gone', 'rate_limited', 'invalid']) {
    assert.equal(keepsFailedBubble({ kind, message: '' }), false, kind);
  }
});

test('reducer: read_only / closed errors flip the phase and turn sending off', () => {
  const open = chatReducer(initialChatModel, { type: 'thread', messages: [msg(1)], meta: meta() });
  assert.equal(canSend(open), true);
  const ro = chatReducer(open, { type: 'error', effect: { kind: 'read_only' } });
  assert.equal(ro.phase, 'read_only');
  assert.equal(ro.meta.can_send, false);
  assert.equal(canSend(ro), false);
  assert.equal(ro.bubbles.length, 1, 'the thread stays readable');
  assert.equal(chatReducer(open, { type: 'error', effect: { kind: 'closed' } }).phase, 'closed');
});

test('reducer: not_participant leaves with a message', () => {
  const open = chatReducer(initialChatModel, { type: 'thread', messages: [], meta: meta() });
  const gone = chatReducer(open, { type: 'error', effect: chatErrorEffect('not_participant', 403, '') });
  assert.equal(gone.phase, 'gone');
  assert.ok(gone.errorMessage);
});

test('reducer: a failed first load is an error; a missed poll later changes nothing', () => {
  const failed = chatReducer(initialChatModel, { type: 'error', effect: { kind: 'transient', message: 'offline' } });
  assert.equal(failed.phase, 'error');
  assert.equal(failed.errorMessage, 'offline');
  const open = chatReducer(initialChatModel, { type: 'thread', messages: [], meta: meta() });
  assert.equal(chatReducer(open, { type: 'error', effect: { kind: 'transient', message: 'x' } }), open);
  assert.equal(chatReducer(open, { type: 'error', effect: { kind: 'rate_limited', message: 'x' } }), open);
});

test('reducer: the thread phase follows meta.state, and expiry closes it', () => {
  const ro = chatReducer(initialChatModel, { type: 'thread', messages: [], meta: meta({ state: 'read_only', can_send: false }) });
  assert.equal(ro.phase, 'read_only');
  const closed = chatReducer(ro, { type: 'expired' });
  assert.equal(closed.phase, 'closed');
  assert.equal(closed.meta.state, 'closed');
  const gone = chatReducer(ro, { type: 'error', effect: { kind: 'gone', message: 'x' } });
  assert.equal(chatReducer(gone, { type: 'expired' }).phase, 'gone');
});

test('canSend needs an open phase and the server to agree', () => {
  const model = chatReducer(initialChatModel, { type: 'thread', messages: [], meta: meta({ can_send: false }) });
  assert.equal(canSend(model), false);
  assert.equal(canSend(initialChatModel), false);
});

// --- badge -----------------------------------------------------------------------------------

test('readChatSummary zeroes unread and follows the state; same object when unchanged', () => {
  const summary = { state: 'open', can_send: true, unread: 3, closes_at: null, poll_seconds: 4 };
  const read = readChatSummary(summary, meta());
  assert.equal(read.unread, 0);
  assert.equal(readChatSummary(read, meta()), read);
  const ro = readChatSummary(read, meta({ state: 'read_only', can_send: false, closes_at: '2026-12-01T18:15:00Z' }));
  assert.equal(ro.state, 'read_only');
  assert.equal(ro.can_send, false);
  assert.equal(readChatSummary(null, meta()), null);
});

// --- composer ----------------------------------------------------------------------------------

test('composerInfo: counter near the limit, nothing blank or over the limit is sendable', () => {
  assert.deepEqual(composerInfo('hello', 500), { remaining: 495, showCounter: false, sendable: true });
  assert.equal(composerInfo('x'.repeat(450), 500).showCounter, true);
  assert.equal(composerInfo('x'.repeat(449), 500).showCounter, false);
  assert.equal(composerInfo('x'.repeat(500), 500).sendable, true);
  assert.equal(composerInfo('x'.repeat(501), 500).sendable, false);
  assert.equal(composerInfo('   \n ', 500).sendable, false);
  assert.equal(composerInfo('hi', null).remaining, 498);
});

test('composerBanner explains a disabled composer', () => {
  assert.equal(composerBanner('open', null), null);
  assert.match(composerBanner('read_only', '18:15'), /until 18:15/);
  assert.match(composerBanner('read_only', null), /read the chat/);
  assert.match(composerBanner('closed', null), /closed/);
  assert.ok(composerBanner('unavailable', null));
});

// --- misc --------------------------------------------------------------------------------------

test('newClientId is a v4-shaped id within 64 chars, and unique', () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  let seed = 0;
  const fake = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  assert.match(newClientId(fake), re);
  const many = new Set(Array.from({ length: 200 }, () => newClientId()));
  assert.equal(many.size, 200);
  for (const id of many) assert.ok(id.length <= 64);
});

test('firstName', () => {
  assert.equal(firstName('Fatima Al-Harbi'), 'Fatima');
  assert.equal(firstName('  Tariq '), 'Tariq');
  assert.equal(firstName(''), null);
  assert.equal(firstName(null), null);
});

// --- presence (push routing) ---------------------------------------------------------------

test('chatPresence: only the chat on screen is refreshed by a push', () => {
  let refreshed = 0;
  const off = registerOpenChat(42, () => refreshed++);
  assert.equal(isChatOpen(42), true);
  assert.equal(isChatOpen(7), false);
  assert.equal(refreshOpenChat(7), false);
  assert.equal(refreshOpenChat(42), true);
  assert.equal(refreshed, 1);
  off();
  assert.equal(isChatOpen(42), false);
  assert.equal(refreshOpenChat(42), false);
});

test('chatPresence: a stale unregister does not close the newer chat', () => {
  const offA = registerOpenChat(1, () => {});
  const offB = registerOpenChat(2, () => {});
  offA();
  assert.equal(isChatOpen(2), true);
  offB();
  assert.equal(isChatOpen(2), false);
  assert.equal(isChatOpen(null), false);
});
