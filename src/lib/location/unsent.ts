import type { LocationPoint } from '@/lib/api/types';

/** Server batch limit. */
export const MAX_POINTS = 60;

/**
 * The server treats a point older than an hour as "now", which would put the
 * rider where they were long ago. Kept points are dropped well before that.
 */
export const MAX_AGE_MS = 45 * 60_000;

/** The newest points, without the ones that are too old to say anything. */
export function stillUseful(points: LocationPoint[], now: number = Date.now()): LocationPoint[] {
  return points
    .filter((p) => {
      const at = Date.parse(p.recorded_at ?? '');
      return Number.isFinite(at) && now - at < MAX_AGE_MS;
    })
    .slice(-MAX_POINTS);
}

/** What is left after a batch arrived: points recorded while it was on its way stay. */
export function withoutSent(buffer: LocationPoint[], sent: LocationPoint[]): LocationPoint[] {
  const gone = new Set(sent);
  return buffer.filter((p) => !gone.has(p));
}

/** Points stored by an earlier run of the app; anything unreadable counts as none. */
export function parseStored(raw: string | null, now: number = Date.now()): LocationPoint[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return stillUseful(
      list.filter((p): p is LocationPoint => typeof p?.lat === 'number' && typeof p?.lng === 'number'),
      now,
    );
  } catch {
    return [];
  }
}
