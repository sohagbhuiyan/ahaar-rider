import type { BoxCounts, DistrictDay, DistrictLocation, DistrictMeal, RouteDistrict } from './api/types';

/** Words and lookups for the driver's day: meal → district → location → boxes. */

const many = (n: number, one: string, other = `${one}s`) => `${n} ${n === 1 ? one : other}`;

export const boxesLabel = (n: number) => many(n, 'box', 'boxes');

/** "35 boxes · 33 orders" */
export function countsLabel(c: BoxCounts): string {
  return `${boxesLabel(c.boxes)} · ${many(c.orders, 'order')}`;
}

/** "10 locations · 35 orders" under a district's box count. */
export function placesLabel(d: RouteDistrict): string {
  return `${many(d.locations.length, 'location')} · ${many(d.orders, 'order')}`;
}

/** "4 districts", each counted once however many meals go there. */
export function districtsLabel(day: DistrictDay): string {
  return many(new Set(day.meals.flatMap((m) => m.districts.map((d) => d.key))).size, 'district');
}

/** What is left here, or how it ended. */
export function progressLabel(c: BoxCounts): string {
  if (c.remaining === 0) return c.failed > 0 ? `Done · ${c.failed} not delivered` : 'All delivered';
  return c.delivered + c.failed > 0 ? `${c.remaining} left` : 'To deliver';
}

/** Share of boxes that need nothing more, 0-100. */
export function donePercent(c: BoxCounts): number {
  return c.boxes > 0 ? ((c.boxes - c.remaining) / c.boxes) * 100 : 0;
}

/** "about 4.2 km", "under 1 km"; null when there is nothing left to drive. */
export function distanceLabel(km: number | null | undefined): string | null {
  if (!km) return null;
  return km < 1 ? 'under 1 km' : `about ${km.toFixed(1)} km`;
}

/** The next place to go in a district, by the suggested order. */
export function nextLocation(district: RouteDistrict | undefined): DistrictLocation | null {
  return findLocation(district, district?.next_location_key ?? undefined);
}

/**
 * Where to go once `district` is finished: the server's next district, else
 * the first of the meal with anything left.
 */
export function nextDistrict(meal: DistrictMeal, district: RouteDistrict): RouteDistrict | null {
  const open = meal.districts.filter((d) => d.remaining > 0 && d.key !== district.key);
  return open.find((d) => d.key === meal.next_district_key) ?? open[0] ?? null;
}

export function pinOf(l: DistrictLocation): { lat: number; lng: number } | null {
  const { lat, lng } = l.address;
  return lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng) };
}

/** The places still to visit, in order: the line drawn on the map. */
export function plannedPath(district: RouteDistrict): { latitude: number; longitude: number }[] {
  return district.locations.flatMap((l) => {
    const pin = l.remaining > 0 ? pinOf(l) : null;
    return pin ? [{ latitude: pin.lat, longitude: pin.lng }] : [];
  });
}

export function districtName(d: { name: string | null }): string {
  return d.name ?? 'District not known';
}

export function findDistrict(
  day: DistrictDay | null | undefined,
  slotId: string | number | undefined,
  key: string | undefined,
): { meal: DistrictMeal; district: RouteDistrict } | null {
  const meal = day?.meals.find((m) => String(m.slot_id) === String(slotId));
  const district = meal?.districts.find((d) => d.key === key);
  return meal && district ? { meal, district } : null;
}

export function findLocation(district: RouteDistrict | undefined, key: string | undefined): DistrictLocation | null {
  return district?.locations.find((l) => l.key === key) ?? null;
}
