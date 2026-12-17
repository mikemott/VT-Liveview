/**
 * VTrans plow trucks from the Plow Finder map (plowtrucks.vtrans.vermont.gov).
 *
 * The map reads a static file, assets/vehicleJSON.json, rewritten about once a
 * minute from the trucks' automatic vehicle location (AVL) units. It lists the
 * trucks that have reported recently, each with its fixes newest first:
 *
 *   [{ "id": "bE0", "name": "17917", "heading": "277",
 *      "coords": [["44.1547279", "-72.4309082", "12/17/2026 5:09:11 PM"], …] }]
 *
 * Times are Vermont wall-clock time. Not every truck has a transmitter, and
 * town and contractor plows aren't in it. No key needed.
 */
import { cachedLoader, easternWallTimeToIso } from './c2c.js';

export const PLOW_URL = 'https://plowtrucks.vtrans.vermont.gov/assets/vehicleJSON.json';
/** The file changes about once a minute */
const TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;
/** The trail VTrans draws: where the truck has been over the last hour */
const TRAIL_MS = 60 * 60 * 1000;

export interface PlowTruck {
  id: string;
  /** VTrans truck number, e.g. "17917" */
  name: string;
  /** Compass degrees, 0 = north, or null */
  heading: number | null;
  lat: number;
  lng: number;
  /** ISO time of the newest fix (UTC) */
  reportedAt: string;
  /** [lng, lat] over the hour before the newest fix, oldest first, ending at the truck */
  trail: [number, number][];
}

/** "12/17/2026 5:09:11 PM" (Vermont time) → ISO string, or null */
export function parseFixTime(value: unknown): string | null {
  const m =
    typeof value === 'string'
      ? /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) ([AP]M)$/i.exec(value.trim())
      : null;
  if (!m) return null;
  const [, mo, d, y, h, mi, s, ampm] = m;
  let hour = Number(h) % 12;
  if (ampm!.toUpperCase() === 'PM') hour += 12;
  return easternWallTimeToIso(+y!, +mo!, +d!, hour, +mi!, +s!);
}

interface Fix {
  lat: number;
  lng: number;
  at: string;
}

function parseFix(raw: unknown): Fix | null {
  if (!Array.isArray(raw)) return null;
  const lat = Number(raw[0]);
  const lng = Number(raw[1]);
  const at = parseFixTime(raw[2]);
  // Vermont and a little around it: a truck can cross into NH or NY
  if (!at || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < 42.5 || lat > 45.3 || lng < -74 || lng > -71.3) return null;
  return { lat, lng, at };
}

export function parseVehicles(body: unknown): PlowTruck[] {
  if (!Array.isArray(body)) throw new Error('Plow data is not a list');
  const trucks: PlowTruck[] = [];
  for (const v of body as Record<string, unknown>[]) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string') continue;
    const fixes = (Array.isArray(v.coords) ? v.coords : [])
      .map(parseFix)
      .filter((f): f is Fix => f !== null)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const newest = fixes[0];
    if (!newest) continue;
    const since = Date.parse(newest.at) - TRAIL_MS;
    const trail = fixes
      .filter((f) => Date.parse(f.at) >= since)
      .reverse()
      .map((f): [number, number] => [f.lng, f.lat]);
    const heading = Number(v.heading);
    trucks.push({
      id: v.id,
      name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : v.id,
      heading:
        v.heading !== undefined && Number.isFinite(heading) ? ((heading % 360) + 360) % 360 : null,
      lat: newest.lat,
      lng: newest.lng,
      reportedAt: newest.at,
      trail,
    });
  }
  return trucks;
}

export function createPlowTruckService(userAgent: string) {
  const trucks = cachedLoader(TTL_MS, async () => {
    const res = await fetch(PLOW_URL, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`VTrans Plow Finder returned HTTP ${res.status}`);
    return parseVehicles(await res.json());
  });
  return {
    getTrucks: () => trucks.get(),
    /** For tests. */
    reset: () => trucks.reset(),
  };
}
