/**
 * Bike orders at the customer's door: the wait countdown, the "customer unreachable"
 * checklist, the contact links and the prefilled message (backend CodHandoff).
 *
 * Pure module: type-only imports, no React Native, so it can be unit-tested with plain
 * node (`scripts/doorstep.test.mjs`). Phones come in already E.164 (`normalizePhone`
 * from `lib/phone`, the shared contract).
 */
import type { ContactChannel, FailReasonCode, Handoff, IssueReason } from './api/types';

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Milliseconds left until `readyAt` (never negative), or null when there is no deadline. */
export function waitRemainingMs(readyAt: string | null | undefined, nowMs: number): number | null {
  const t = toMs(readyAt);
  return t == null ? null : Math.max(0, t - nowMs);
}

/** `04:09`, `1:02:03` past an hour. Rounds up so `00:00` only shows once the wait is over. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Local `HH:MM` (24 h), or null for a missing / bad timestamp. */
export function formatClock(iso: string | null | undefined): string | null {
  const t = toMs(iso);
  if (t == null) return null;
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// "Customer unreachable" gate
// ---------------------------------------------------------------------------

export type ChecklistKey = 'arrive' | 'calls' | 'wait';

export interface ChecklistItem {
  key: ChecklistKey;
  label: string;
  done: boolean;
}

/**
 * What the rider has done / still has to do before reporting the customer unreachable.
 * The wait is re-judged against `nowMs`, so the countdown can tick to done between polls.
 */
export function unreachableChecklist(handoff: Handoff, nowMs: number): ChecklistItem[] {
  const arrived = Boolean(handoff.arrived_at);
  const items: ChecklistItem[] = [
    { key: 'arrive', label: arrived ? 'Arrived at the address' : 'Arrive: tap "I\'ve arrived"', done: arrived },
  ];

  if (handoff.min_calls > 0) {
    const left = Math.max(0, handoff.min_calls - handoff.calls);
    items.push({
      key: 'calls',
      label: left === 0 ? `Called ${handoff.calls} ${handoff.calls === 1 ? 'time' : 'times'}` : `Call ${left} more ${left === 1 ? 'time' : 'times'}`,
      done: left === 0,
    });
  }

  if (!arrived) {
    if (handoff.wait_minutes > 0) {
      items.push({ key: 'wait', label: `Wait ${handoff.wait_minutes} min at the door`, done: false });
    }
  } else {
    const left = waitRemainingMs(handoff.ready_at, nowMs) ?? 0;
    if (handoff.wait_minutes > 0 || left > 0) {
      items.push({ key: 'wait', label: left > 0 ? `Wait ${formatCountdown(left)}` : 'Waited at the door', done: left === 0 });
    }
  }

  return items;
}

/**
 * May "customer unreachable" be picked now? No handoff (before pickup) → yes: the server only
 * gates it after pickup. Otherwise the server's answer, or the local checklist once time has passed.
 */
export function canReportUnreachable(handoff: Handoff | null | undefined, nowMs: number): boolean {
  if (!handoff) return true;
  if (handoff.can_report_unreachable) return true;
  return unreachableChecklist(handoff, nowMs).every((i) => i.done);
}

export function callsMadeLabel(handoff: Handoff): string {
  return `Calls made: ${handoff.calls} / ${handoff.min_calls}`;
}

// ---------------------------------------------------------------------------
// Contacting the customer
// ---------------------------------------------------------------------------

/** The WhatsApp / SMS prefill. `cashText` is the formatted amount (`SAR 123.00`) on a cash order. */
export function contactMessage(orderId: number | string, cashText?: string | null): string {
  const base = `Hi, this is your Ahaar rider with order #${orderId}. I'm at your address.`;
  return cashText ? `${base} Total to pay in cash: ${cashText}.` : base;
}

/**
 * The link to open for a channel. `e164` is `+9665…`; WhatsApp wants the digits only.
 * SMS bodies use `?body=` on Android and `&body=` on iOS.
 */
export function contactUrl(channel: ContactChannel, e164: string, message?: string | null, platform: string = 'android'): string {
  const text = message ? encodeURIComponent(message) : '';
  if (channel === 'whatsapp') {
    const digits = e164.replace(/\D/g, '');
    return text ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/${digits}`;
  }
  if (channel === 'sms') {
    return text ? `sms:${e164}${platform === 'ios' ? '&' : '?'}body=${text}` : `sms:${e164}`;
  }
  return `tel:${e164}`;
}

// ---------------------------------------------------------------------------
// Report a problem
// ---------------------------------------------------------------------------

/** Used when the API is older than `issue_reasons` (labels match backend FailReason::LABELS). */
export const FALLBACK_ISSUE_REASONS: readonly IssueReason[] = [
  { code: 'customer_unreachable', label: 'Customer not reachable' },
  { code: 'wrong_address', label: 'Wrong or incomplete address' },
  { code: 'customer_refused', label: 'Customer refused the order' },
  { code: 'order_damaged', label: 'Order damaged or spilled' },
  { code: 'kitchen_not_ready', label: 'Kitchen order not ready / missing' },
  { code: 'vehicle_problem', label: 'Vehicle problem or accident' },
  { code: 'other', label: 'Other' },
];

const KNOWN_CODES = new Set<string>(FALLBACK_ISSUE_REASONS.map((r) => r.code));

/** The server's list when it sent a usable one (unknown codes dropped), else the local list. */
export function issueReasons(fromServer: readonly IssueReason[] | null | undefined): IssueReason[] {
  const valid = (Array.isArray(fromServer) ? fromServer : []).filter(
    (r) => r && typeof r.label === 'string' && r.label.trim() !== '' && KNOWN_CODES.has(r.code),
  );
  return valid.length > 0 ? valid : [...FALLBACK_ISSUE_REASONS];
}

export interface IssuePayload {
  reason_code: FailReasonCode;
  /** Free text: required for `other`, else "Label: details" when details were typed. */
  reason?: string;
}

/** Validate the sheet and build the request fields; `error` is what to show instead. */
export function issuePayload(
  reason: IssueReason | null | undefined,
  details: string,
): { ok: true; payload: IssuePayload } | { ok: false; error: string } {
  if (!reason) return { ok: false, error: 'Choose what went wrong.' };
  const text = details.trim();
  if (reason.code === 'other') {
    return text ? { ok: true, payload: { reason_code: 'other', reason: text.slice(0, 255) } } : { ok: false, error: 'Describe the problem.' };
  }
  return { ok: true, payload: text ? { reason_code: reason.code, reason: `${reason.label}: ${text}`.slice(0, 255) } : { reason_code: reason.code } };
}
