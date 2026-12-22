/**
 * Point-to-point driving routes from TomTom Routing API v1 ("Check a drive").
 *
 * Returns a traffic-aware driving route (distance, duration, traffic delay,
 * and simplified polyline) between two points in the Vermont map area.
 *
 * Routes are cached per rounded endpoint pair (~110 m precision) in a bounded
 * LRU map with a 5-minute TTL, in-flight deduplication, and stale-on-error
 * fallback so repeat checks share cached traffic-aware routes and stay well
 * within TomTom's daily quota.
 */

export const TOMTOM_ROUTING_BASE = 'https://api.tomtom.com/routing/1/calculateRoute';

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const REQUEST_TIMEOUT_MS = 10_000;
const METERS_PER_MILE = 1609.344;
/** Douglas-Peucker tolerance in degrees (~45 m): keeps highway curves crisp with compact JSON */
const SIMPLIFY_EPSILON_DEG = 0.0004;
const SIMPLIFY_THRESHOLD = 150;

export type LatLng = [lat: number, lng: number];

export interface DriveRoute {
  /** Driving distance in miles (rounded to 1 decimal) */
  distanceMi: number;
  /** Traffic-aware driving time in seconds */
  durationSec: number;
  /** Traffic delay included in durationSec, in seconds */
  trafficDelaySec: number;
  /** [lat, lng] polyline points along the route */
  points: LatLng[];
}

interface RawTomTomResponse {
  routes?: {
    summary?: {
      lengthInMeters?: number;
      travelTimeInSeconds?: number;
      trafficDelayInSeconds?: number;
    };
    legs?: {
      points?: {
        latitude?: number;
        longitude?: number;
      }[];
    }[];
  }[];
}

export class RoutingNotConfiguredError extends Error {
  constructor() {
    super('TOMTOM_API_KEY is not set');
  }
}

/** Perpendicular distance in degrees from point `p` to segment `a–b`. */
function perpendicularDistance(p: LatLng, a: LatLng, b: LatLng): number {
  const dx = b[1] - a[1];
  const dy = b[0] - a[0];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[1] - a[1], p[0] - a[0]);
  const t = Math.max(0, Math.min(1, ((p[1] - a[1]) * dx + (p[0] - a[0]) * dy) / len2));
  return Math.hypot(p[1] - (a[1] + t * dx), p[0] - (a[0] + t * dy));
}

/** Iterative Douglas-Peucker polyline simplification preserving start and end points. */
export function simplifyPolyline(points: readonly LatLng[], epsilon: number): LatLng[] {
  if (points.length <= 2 || epsilon <= 0) return [...points];

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    const a = points[start]!;
    const b = points[end]!;
    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(points[i]!, a, b);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > epsilon && index !== -1) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const out: LatLng[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push(points[i]!);
  }
  return out;
}

/** Parse a TomTom Routing API v1 JSON response into a compact DriveRoute, or null if unusable. */
export function parseTomTomRoute(body: unknown): DriveRoute | null {
  if (!body || typeof body !== 'object') return null;
  const routes = (body as RawTomTomResponse).routes;
  if (!Array.isArray(routes) || routes.length === 0) return null;

  const first = routes[0];
  const summary = first?.summary;
  const legs = first?.legs;
  if (!summary || !Array.isArray(legs) || legs.length === 0) return null;

  const lengthM = summary.lengthInMeters;
  const travelSec = summary.travelTimeInSeconds;
  if (
    typeof lengthM !== 'number' ||
    !Number.isFinite(lengthM) ||
    lengthM < 0 ||
    typeof travelSec !== 'number' ||
    !Number.isFinite(travelSec) ||
    travelSec < 0
  ) {
    return null;
  }

  const delayRaw = summary.trafficDelayInSeconds;
  const trafficDelaySec =
    typeof delayRaw === 'number' && Number.isFinite(delayRaw) && delayRaw > 0
      ? Math.round(delayRaw)
      : 0;

  const rawPoints: LatLng[] = [];
  for (const leg of legs) {
    if (!Array.isArray(leg?.points)) continue;
    for (const pt of leg.points) {
      if (
        typeof pt?.latitude === 'number' &&
        typeof pt?.longitude === 'number' &&
        Number.isFinite(pt.latitude) &&
        Number.isFinite(pt.longitude)
      ) {
        const prev = rawPoints[rawPoints.length - 1];
        if (!prev || prev[0] !== pt.latitude || prev[1] !== pt.longitude) {
          rawPoints.push([pt.latitude, pt.longitude]);
        }
      }
    }
  }

  if (rawPoints.length < 2) return null;

  const points =
    rawPoints.length > SIMPLIFY_THRESHOLD
      ? simplifyPolyline(rawPoints, SIMPLIFY_EPSILON_DEG)
      : rawPoints;

  return {
    distanceMi: Math.round((lengthM / METERS_PER_MILE) * 10) / 10,
    durationSec: Math.round(travelSec),
    trafficDelaySec,
    points,
  };
}

/** Round to 3 decimals (~110 m) for cache key sharing. */
function cacheKey(from: LatLng, to: LatLng): string {
  return `${from[0].toFixed(3)},${from[1].toFixed(3)}:${to[0].toFixed(3)},${to[1].toFixed(3)}`;
}

export function createRoutingService(
  apiKey: string | undefined,
  now: () => number = Date.now,
  maxEntries: number = CACHE_MAX_ENTRIES,
) {
  const cache = new Map<string, { value: DriveRoute | null; at: number }>();
  const inFlight = new Map<string, Promise<DriveRoute | null>>();

  async function fetchFromTomTom(from: LatLng, to: LatLng): Promise<DriveRoute | null> {
    if (!apiKey) throw new RoutingNotConfiguredError();
    const locations = `${from[0].toFixed(5)},${from[1].toFixed(5)}:${to[0].toFixed(5)},${to[1].toFixed(5)}`;
    const url = new URL(`${TOMTOM_ROUTING_BASE}/${locations}/json`);
    url.searchParams.set('key', apiKey);
    url.searchParams.set('traffic', 'true');
    url.searchParams.set('travelMode', 'car');
    url.searchParams.set('routeType', 'fastest');

    const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    // TomTom returns 400 when no drivable route exists between two valid coordinates
    if (res.status === 400) return null;
    if (!res.ok) throw new Error(`TomTom routing: HTTP ${res.status}`);
    const body: unknown = await res.json();
    return parseTomTomRoute(body);
  }

  async function getRoute(from: LatLng, to: LatLng): Promise<DriveRoute | null> {
    if (!apiKey) throw new RoutingNotConfiguredError();
    const key = cacheKey(from, to);
    const hit = cache.get(key);
    if (hit && now() - hit.at < CACHE_TTL_MS) {
      // Refresh LRU position
      cache.delete(key);
      cache.set(key, hit);
      return hit.value;
    }

    let pending = inFlight.get(key);
    if (!pending) {
      pending = fetchFromTomTom(from, to)
        .then((value) => {
          cache.delete(key);
          cache.set(key, { value, at: now() });
          while (cache.size > maxEntries) {
            const oldest = cache.keys().next().value;
            if (oldest === undefined) break;
            cache.delete(oldest);
          }
          return value;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }

    try {
      return await pending;
    } catch (error) {
      if (hit) return hit.value; // stale-on-error fallback
      throw error;
    }
  }

  return {
    configured: Boolean(apiKey),
    getRoute,
    reset: () => {
      cache.clear();
      inFlight.clear();
    },
  };
}
