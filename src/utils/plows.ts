/**
 * Plow truck helpers (PlowLayer, PlowDetail).
 */
import type { PlowTruck } from '../services/plowApi';

/** A truck that hasn't reported for this long is drawn faded: parked, or out of signal */
export const PLOW_QUIET_MINUTES = 20;
/** After this long it's left off the map: the shift is over */
export const PLOW_GONE_MINUTES = 3 * 60;

const POINTS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
];

/** 277 → "west" */
export function headingName(degrees: number | null): string | null {
  if (degrees === null || !Number.isFinite(degrees)) return null;
  return POINTS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8] ?? null;
}

/** Whole minutes since the truck last reported */
export function minutesSinceReport(
  truck: Pick<PlowTruck, 'reportedAt'>,
  now: Date = new Date(),
): number {
  const t = Date.parse(truck.reportedAt);
  if (Number.isNaN(t)) return Infinity;
  return Math.max(0, Math.floor((now.getTime() - t) / 60_000));
}

/** Miles along the trail (the last hour), by great-circle distance */
export function trailMiles(trail: readonly [number, number][]): number {
  let miles = 0;
  for (let i = 1; i < trail.length; i++) {
    const [lng1, lat1] = trail[i - 1]!;
    const [lng2, lat2] = trail[i]!;
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad;
    const dLng = (lng2 - lng1) * rad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
    miles += 3958.8 * 2 * Math.asin(Math.sqrt(a));
  }
  return miles;
}
