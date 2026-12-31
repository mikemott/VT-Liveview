/**
 * Shared helpers for the NE Compass C2C XML portal (VTrans data):
 * fetching, light regex-based XML field extraction, and a single-flight cache.
 */

const C2C_BASE = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
const FETCH_TIMEOUT_MS = 45_000;
/** After a failed refresh, serve the stale value this long before retrying. */
const RETRY_AFTER_ERROR_MS = 30_000;

export const decodeXml = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Text of the first <name>…</name> in a block, trimmed and unescaped. */
export function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(block);
  return m?.[1] !== undefined ? decodeXml(m[1].trim()) : null;
}

/** C2C coordinates are integer microdegrees, e.g. 44975151 → 44.975151 */
export function micro(value: string | null): number | null {
  if (value === null || !/^-?\d+$/.test(value)) return null;
  return Number(value) / 1e6;
}

/** Network is selected by trusted service configuration, never by a caller URL. */
export type CompassNetwork = 'Vermont' | 'NewHampshire';

/** Broad sanity bounds, not a state boundary; the selected network supplies state membership. */
export function compassBounds(network: CompassNetwork): readonly [number, number, number, number] {
  switch (network) {
    case 'Vermont':
      return [42, 46, -74, -71];
    case 'NewHampshire':
      return [42, 46, -73, -70];
    default:
      throw new Error('Unsupported Compass network');
  }
}

export function inCompassBounds(
  lat: number | null,
  lng: number | null,
  network: CompassNetwork,
): boolean {
  const [south, north, west, east] = compassBounds(network);
  return lat !== null && lng !== null && lat >= south && lat <= north && lng >= west && lng <= east;
}

export async function fetchC2C(
  dataType: string,
  userAgent: string,
  network: CompassNetwork = 'Vermont',
): Promise<string> {
  compassBounds(network); // Runtime validation, including for untyped callers.
  const res = await fetch(`${C2C_BASE}?networks=${network}&dataTypes=${dataType}`, {
    headers: { 'User-Agent': userAgent },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`C2C ${dataType} returned HTTP ${res.status}`);
  return res.text();
}

interface Cached<T> {
  value: T;
  fetchedAt: number;
}

/**
 * Single-flight + TTL cache around an async loader. On a failed refresh the
 * last good value is served, and the next attempt waits RETRY_AFTER_ERROR_MS.
 */
export function cachedLoader<T>(ttlMs: number, load: () => Promise<T>, allowStaleOnError = true) {
  let cached: Cached<T> | null = null;
  let inFlight: Promise<T> | null = null;
  return {
    async get(): Promise<T> {
      if (cached && Date.now() - cached.fetchedAt < ttlMs) return cached.value;
      if (!inFlight) {
        inFlight = load()
          .then((value) => {
            cached = { value, fetchedAt: Date.now() };
            return value;
          })
          .finally(() => {
            inFlight = null;
          });
      }
      try {
        return await inFlight;
      } catch (error) {
        if (cached && allowStaleOnError) {
          cached = {
            value: cached.value,
            fetchedAt: Date.now() - ttlMs + RETRY_AFTER_ERROR_MS,
          };
          return cached.value;
        }
        throw error;
      }
    },
    reset(): void {
      cached = null;
      inFlight = null;
    },
  };
}

/**
 * Offset of America/New_York from UTC (minutes, e.g. -240 in EDT) at an instant.
 * Uses Intl so DST transitions are handled without a timezone library.
 */
function easternOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** A Vermont wall-clock time (month 1–12) → ISO string (UTC), or null. */
export function easternWallTimeToIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): string | null {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  if (Number.isNaN(wallAsUtc)) return null;
  // Two passes so times right after a DST change pick the right offset
  let utc = wallAsUtc - easternOffsetMinutes(new Date(wallAsUtc)) * 60_000;
  utc = wallAsUtc - easternOffsetMinutes(new Date(utc)) * 60_000;
  return new Date(utc).toISOString();
}
