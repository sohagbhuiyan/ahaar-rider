/**
 * Customer ↔ rider delivery chat: the thread model behind `useOrderChat`
 * (ahaar-backend docs/chat-api.md).
 *
 * Pure module: type-only imports, no React Native, so it can be unit-tested with plain
 * node (`scripts/chat.test.mjs`). The hook owns the transport (polling today, a realtime
 * channel later); everything that decides what the thread looks like lives here.
 */
import type {
  ChatMessage,
  ChatMeta,
  ChatReason,
  ChatSendPayload,
  ChatState,
  ChatSummary,
} from './api/types';

// ---------------------------------------------------------------------------
// Bubbles
// ---------------------------------------------------------------------------

export type SendStatus = 'sending' | 'sent' | 'failed';

/** One row in the thread: a server message, or one of mine still on its way. */
export interface ChatBubble {
  /** Stable list key: kept when an optimistic bubble is confirmed, so it never remounts. */
  key: string;
  /** Server id; `null` until the send is confirmed. */
  id: number | null;
  client_id: string | null;
  mine: boolean;
  kind: ChatMessage['kind'];
  text: string;
  template_code: string | null;
  created_at: string | null;
  status: SendStatus;
  /** What to send again on retry (same `client_id`): only on my unconfirmed bubbles. */
  outbox?: ChatSendPayload;
}

function keyFor(message: { id: number | null; client_id: string | null }): string {
  return message.client_id ? `c:${message.client_id}` : `m:${message.id}`;
}

function fromServer(message: ChatMessage, key?: string): ChatBubble {
  return {
    key: key ?? keyFor(message),
    id: message.id,
    client_id: message.client_id,
    mine: message.mine,
    kind: message.kind,
    text: message.text,
    template_code: message.template_code,
    created_at: message.created_at,
    status: 'sent',
  };
}

/** Confirmed messages by id; my unconfirmed ones after them, in the order they were written. */
function byThreadOrder(a: ChatBubble, b: ChatBubble): number {
  if (a.id == null && b.id == null) return 0;
  if (a.id == null) return 1;
  if (b.id == null) return -1;
  return a.id - b.id;
}

/**
 * Merge server messages into the thread: dedupe by `id`, reconcile an optimistic bubble
 * by its `client_id` (it keeps its key), keep the thread in id order. Never mutates.
 */
export function mergeMessages(current: readonly ChatBubble[], incoming: readonly ChatMessage[]): ChatBubble[] {
  if (incoming.length === 0) return current as ChatBubble[];
  const next = [...current];
  for (const message of incoming) {
    const byId = next.findIndex((b) => b.id === message.id);
    if (byId !== -1) {
      next[byId] = fromServer(message, next[byId].key);
      continue;
    }
    const byClient = message.client_id
      ? next.findIndex((b) => b.id == null && b.client_id === message.client_id)
      : -1;
    if (byClient !== -1) next[byClient] = fromServer(message, next[byClient].key);
    else next.push(fromServer(message));
  }
  return next.sort(byThreadOrder);
}

/** An optimistic bubble for a message I just wrote. */
export function pendingBubble(
  payload: ChatSendPayload,
  text: string,
  createdAt: string,
): ChatBubble {
  return {
    key: keyFor({ id: null, client_id: payload.client_id }),
    id: null,
    client_id: payload.client_id,
    mine: true,
    kind: 'template_code' in payload ? 'template' : 'text',
    text,
    template_code: 'template_code' in payload ? payload.template_code : null,
    created_at: createdAt,
    status: 'sending',
    outbox: payload,
  };
}

function setStatus(list: readonly ChatBubble[], clientId: string, status: SendStatus): ChatBubble[] {
  return list.map((b) => (b.id == null && b.client_id === clientId ? { ...b, status } : b));
}

/** The highest confirmed id in the thread (0 when there is none). */
export function lastMessageId(list: readonly ChatBubble[]): number {
  return list.reduce((max, b) => (b.id != null && b.id > max ? b.id : max), 0);
}

export type BubbleTick = 'sending' | 'failed' | 'sent' | 'seen';

/** The tick under one of my bubbles; `null` on theirs. */
export function bubbleTick(bubble: ChatBubble, otherLastReadId: number | null | undefined): BubbleTick | null {
  if (!bubble.mine) return null;
  if (bubble.status !== 'sent' || bubble.id == null) return bubble.status === 'failed' ? 'failed' : 'sending';
  return otherLastReadId != null && bubble.id <= otherLastReadId ? 'seen' : 'sent';
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** What a failed chat request means for the screen. */
export type ChatErrorEffect =
  | { kind: 'read_only' }
  | { kind: 'closed' }
  | { kind: 'unavailable' }
  /** Not this rider's chat any more (reassigned): leave the screen. */
  | { kind: 'gone'; message: string }
  /** Too fast: keep the text, say so. */
  | { kind: 'rate_limited'; message: string }
  /** Empty / too long / unknown quick reply: keep the text, show the server's message. */
  | { kind: 'invalid'; message: string }
  /** Offline, timeout, 5xx: try again later (a send becomes "not sent" with retry). */
  | { kind: 'transient'; message: string };

export function chatErrorEffect(
  reason: ChatReason | string | null | undefined,
  status: number | null | undefined,
  message: string,
): ChatErrorEffect {
  switch (reason) {
    case 'chat_read_only':
      return { kind: 'read_only' };
    case 'chat_closed':
      return { kind: 'closed' };
    case 'chat_unavailable':
      return { kind: 'unavailable' };
    case 'not_participant':
      return { kind: 'gone', message: 'This order is no longer assigned to you, so its chat has closed.' };
    case 'rate_limited':
      return { kind: 'rate_limited', message: 'You are sending messages too quickly. Wait a moment and try again.' };
    case 'invalid_message':
      return { kind: 'invalid', message };
  }
  // No reason (older API, proxy): fall back on the status.
  if (status === 410) return { kind: 'closed' };
  if (status === 403) return { kind: 'gone', message: 'This order is no longer assigned to you, so its chat has closed.' };
  if (status === 429) return { kind: 'rate_limited', message: 'You are sending messages too quickly. Wait a moment and try again.' };
  if (status === 422) return { kind: 'invalid', message };
  return { kind: 'transient', message };
}

/** A failed send keeps its bubble (with retry) only when trying again can help. */
export function keepsFailedBubble(effect: ChatErrorEffect): boolean {
  return effect.kind === 'transient';
}

// ---------------------------------------------------------------------------
// Thread state (the hook's reducer)
// ---------------------------------------------------------------------------

/** `error`: the first load failed (nothing to show yet). `gone`: reassigned, leave. */
export type ChatPhase = 'loading' | 'error' | 'gone' | ChatState;

export interface ChatModel {
  phase: ChatPhase;
  bubbles: ChatBubble[];
  meta: ChatMeta | null;
  /** Why the first load failed, or why the chat was left. */
  errorMessage: string | null;
}

export const initialChatModel: ChatModel = { phase: 'loading', bubbles: [], meta: null, errorMessage: null };

export type ChatAction =
  | { type: 'thread'; messages: ChatMessage[]; meta: ChatMeta }
  | { type: 'queued'; bubble: ChatBubble }
  | { type: 'sent'; message: ChatMessage }
  | { type: 'send_failed'; clientId: string }
  | { type: 'retrying'; clientId: string }
  /** The server refused it for good (rate limit, invalid, chat no longer open): the text goes back to the composer. */
  | { type: 'dropped'; clientId: string }
  | { type: 'error'; effect: ChatErrorEffect }
  /** `closes_at` has passed. */
  | { type: 'expired' };

function withState(meta: ChatMeta | null, state: ChatState): ChatMeta | null {
  return meta ? { ...meta, state, can_send: state === 'open' } : meta;
}

export function chatReducer(model: ChatModel, action: ChatAction): ChatModel {
  switch (action.type) {
    case 'thread':
      return {
        ...model,
        phase: action.meta.state,
        meta: action.meta,
        bubbles: mergeMessages(model.bubbles, action.messages),
        errorMessage: null,
      };
    case 'queued':
      return { ...model, bubbles: [...model.bubbles, action.bubble].sort(byThreadOrder) };
    case 'sent':
      return { ...model, bubbles: mergeMessages(model.bubbles, [action.message]) };
    case 'send_failed':
      return { ...model, bubbles: setStatus(model.bubbles, action.clientId, 'failed') };
    case 'retrying':
      return { ...model, bubbles: setStatus(model.bubbles, action.clientId, 'sending') };
    case 'dropped':
      return { ...model, bubbles: model.bubbles.filter((b) => !(b.id == null && b.client_id === action.clientId)) };
    case 'expired':
      return model.phase === 'gone' ? model : { ...model, phase: 'closed', meta: withState(model.meta, 'closed') };
    case 'error': {
      const { effect } = action;
      switch (effect.kind) {
        case 'read_only':
        case 'closed':
        case 'unavailable':
          return { ...model, phase: effect.kind, meta: withState(model.meta, effect.kind) };
        case 'gone':
          return { ...model, phase: 'gone', errorMessage: effect.message };
        default:
          // A missed poll changes nothing once the thread is on screen.
          return model.phase === 'loading' ? { ...model, phase: 'error', errorMessage: effect.message } : model;
      }
    }
  }
}

/** Only an open chat takes new messages (and the server must agree). */
export function canSend(model: ChatModel): boolean {
  return model.phase === 'open' && model.meta?.can_send !== false;
}

// ---------------------------------------------------------------------------
// Transport timing
// ---------------------------------------------------------------------------

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

/** `closes_at` has passed: the server answers 410 from now on. */
export function isExpired(closesAt: string | null | undefined, now: number): boolean {
  const t = toMs(closesAt);
  return t != null && now >= t;
}

export interface PollInput {
  focused: boolean;
  appActive: boolean;
  phase: ChatPhase;
  closesAt: string | null | undefined;
  now: number;
}

/** Poll only while the chat is on screen, the app is in front, and the thread can still change. */
export function shouldPoll({ focused, appActive, phase, closesAt, now }: PollInput): boolean {
  if (!focused || !appActive) return false;
  if (phase !== 'open' && phase !== 'read_only') return false;
  return !isExpired(closesAt, now);
}

const DEFAULT_POLL_SECONDS = 4;

/** `meta.poll_seconds`, clamped to 2-60 s. */
export function pollIntervalMs(pollSeconds: number | null | undefined): number {
  const s = typeof pollSeconds === 'number' && Number.isFinite(pollSeconds) && pollSeconds > 0 ? pollSeconds : DEFAULT_POLL_SECONDS;
  return Math.min(60, Math.max(2, s)) * 1000;
}

// ---------------------------------------------------------------------------
// The job's badge
// ---------------------------------------------------------------------------

/**
 * The job's `chat` badge after a read (GET marks everything returned as read). Returns the
 * same object when nothing changed, so the cache doesn't re-render for nothing.
 */
export function readChatSummary(summary: ChatSummary | null | undefined, meta: ChatMeta): ChatSummary | null | undefined {
  if (!summary) return summary;
  if (
    summary.unread === 0 &&
    summary.state === meta.state &&
    summary.can_send === meta.can_send &&
    summary.closes_at === meta.closes_at
  ) {
    return summary;
  }
  return { ...summary, unread: 0, state: meta.state, can_send: meta.can_send, closes_at: meta.closes_at };
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

export const DEFAULT_MAX_LENGTH = 500;
/** Show the counter once this few characters are left. */
const COUNTER_FROM_REMAINING = 50;

export interface ComposerInfo {
  remaining: number;
  showCounter: boolean;
  /** Something to send, within the limit. */
  sendable: boolean;
}

export function composerInfo(text: string, maxLength: number | null | undefined = DEFAULT_MAX_LENGTH): ComposerInfo {
  const max = maxLength && maxLength > 0 ? maxLength : DEFAULT_MAX_LENGTH;
  const remaining = max - text.length;
  return {
    remaining,
    showCounter: remaining <= COUNTER_FROM_REMAINING,
    sendable: text.trim().length > 0 && remaining >= 0,
  };
}

/** Why the composer is off, or `null` when it is on. `closesAt` is already formatted (e.g. "18:45"). */
export function composerBanner(phase: ChatPhase, closesAt: string | null): string | null {
  switch (phase) {
    case 'read_only':
      return closesAt
        ? `This delivery is finished. You can read the chat until ${closesAt}, but not reply.`
        : 'This delivery is finished. You can read the chat, but not reply.';
    case 'closed':
      return 'This chat has closed.';
    case 'unavailable':
      return 'Chat is not available for this order.';
    case 'gone':
      return 'This order is no longer assigned to you.';
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

/** A v4-style id for `client_id` (≤ 64 chars). Uses `crypto.randomUUID` when the runtime has it. */
export function newClientId(random: () => number = Math.random): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (random === Math.random && typeof c?.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(random() * 16);
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** "Fatima Al-Harbi" → "Fatima". */
export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first ? first : null;
}
