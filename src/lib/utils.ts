import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The default and official currency for AHAAR Saudi Arabia delivery operations. */
export const CURRENCY_CODE = 'SAR';

/**
 * Resolve the currency to display. The backend reports SAR; a missing/blank code falls back to SAR,
 * and legacy rows that still say 'EUR' (written before the SAR switch) are shown as SAR too.
 */
export function displayCurrency(currency?: string | null): string {
  const code = currency?.trim().toUpperCase();
  return !code || code === 'EUR' ? CURRENCY_CODE : code;
}

/** Format money for display in the Rider App, e.g. `SAR 12.50` (see {@link displayCurrency}). */
export function formatMoney(
  amount: number | string | null | undefined,
  currency?: string | null
): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : (amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${displayCurrency(currency)} ${safe.toFixed(2)}`;
}
