/**
 * Pure TomTom Routing API v1 response parser and coordinate validator.
 * Shared by the Cloudflare Pages Function (functions/api/route.ts) so Check a drive
 * works directly on Cloudflare's edge using the project's existing VITE_TOMTOM_API_KEY.
 */
import type { DriveRoute, RouteLatLng } from '../services/routeApi';

export const TOMTOM_ROUTING_BASE = 'https://api.tomtom.com/routing/1/calculateRoute';

const METERS_PER_MILE = 1609.344;
const SIMPLIFY_EPSILON_DEG = 0.0004;
const SIMPLIFY_THRESHOLD = 150;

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

/** Parse "lat,lng" within the Vermont map bounds. */
export function parseRouteCoord(raw: string | null): RouteLatLng | null {
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (!(lat >= 40.5 && lat <= 47.5 && lng >= -77.5 && lng <= -68.5)) return null;
  return [lat, lng];
}

function perpendicularDistance(p: RouteLatLng, a: RouteLatLng, b: RouteLatLng): number {
  const dx = b[1] - a[1];
  const dy = b[0] - a[0];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[1] - a[1], p[0] - a[0]);
  const t = Math.max(0, Math.min(1, ((p[1] - a[1]) * dx + (p[0] - a[0]) * dy) / len2));
  return Math.hypot(p[1] - (a[1] + t * dx), p[0] - (a[0] + t * dy));
}

function simplifyPolyline(points: readonly RouteLatLng[], epsilon: number): RouteLatLng[] {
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

  const out: RouteLatLng[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push(points[i]!);
  }
  return out;
}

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

  const rawPoints: RouteLatLng[] = [];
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
