/**
 * Document renewal after activation (backend: RiderOnboarding::submitRenewal).
 *
 * An active rider uploads the renewed copy of a document at any time. It waits
 * beside the approved one for an admin; the rider stays online on the current
 * copy until the renewal is approved or the current one expires. Reminders
 * come 30, 7 and 1 days before expiry (`document.expiring` pushes).
 *
 * Pure functions only (no React Native imports): covered by scripts/documentRenewal.test.mjs.
 */
import type { ChecklistItem } from './api/types';

export type RenewalState =
  /** Nothing to do: valid for more than 30 days and no renewal on the way. */
  | 'ok'
  /** Expires within 30 days: renew now. */
  | 'expiring'
  /** Expired: the rider is offline until a renewal is approved. */
  | 'expired'
  /** A renewed copy is waiting for an admin. */
  | 'pending'
  /** The last renewed copy was refused: upload again. */
  | 'rejected';

export function renewalState(item: Pick<ChecklistItem, 'is_expired' | 'expires_soon' | 'renewal'>): RenewalState {
  if (item.renewal?.status === 'submitted') return 'pending';
  if (item.renewal?.status === 'rejected') return 'rejected';
  if (item.is_expired) return 'expired';
  if (item.expires_soon) return 'expiring';
  return 'ok';
}

/** "Expires today", "Expires tomorrow", "Expires in 12 days", "Expired". Null without a date. */
export function expiryLabel(item: Pick<ChecklistItem, 'is_expired' | 'days_until_expiry'>): string | null {
  if (item.is_expired) return 'Expired';
  const days = item.days_until_expiry;
  if (days === null || days === undefined) return null;
  if (days <= 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  return `Expires in ${days} days`;
}

/** The documents that need the rider's attention, most urgent first. */
export function renewalsNeeded<T extends Pick<ChecklistItem, 'is_expired' | 'expires_soon' | 'renewal' | 'days_until_expiry'>>(
  items: T[],
): T[] {
  const rank: Record<RenewalState, number> = { expired: 0, rejected: 1, expiring: 2, pending: 3, ok: 4 };
  return items
    .filter((i) => {
      const s = renewalState(i);
      return s === 'expired' || s === 'expiring' || s === 'rejected';
    })
    .sort(
      (a, b) =>
        rank[renewalState(a)] - rank[renewalState(b)] ||
        (a.days_until_expiry ?? Number.MAX_SAFE_INTEGER) - (b.days_until_expiry ?? Number.MAX_SAFE_INTEGER),
    );
}

/**
 * Client check of a renewal before upload (the server checks again):
 * a real date after today, and, while the current copy is still valid,
 * later than its expiry.
 */
export function validateRenewalExpiry(
  value: string,
  current: Pick<ChecklistItem, 'expiry_date' | 'is_expired'>,
  today: Date = new Date(),
): string | null {
  const v = value.trim();
  if (!v) return 'Expiry date is required';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Use the format YYYY-MM-DD';
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return 'Enter a real date';

  const endOfToday = new Date(today);
  endOfToday.setHours(23, 59, 59, 999);
  if (date <= endOfToday) return 'The renewed document must be valid after today';

  if (!current.is_expired && current.expiry_date && v <= current.expiry_date) {
    return `The renewed document must expire after the current one (${current.expiry_date})`;
  }
  return null;
}
