/**
 * Point-to-point driving routes via the backend TomTom proxy (/api/route),
 * falling back to the same-origin Cloudflare Pages Function (/api/route) when
 * the Fly.io backend doesn't have TOMTOM_API_KEY configured.
 */

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export type RouteLatLng = [lat: number, lng: number];

export interface DriveRoute {
  /** Driving distance in miles */
  distanceMi: number;
  /** Traffic-aware drive time in seconds */
  durationSec: number;
  /** Traffic delay included in durationSec, in seconds */
  trafficDelaySec: number;
  /** [lat, lng] polyline points along the route */
  points: RouteLatLng[];
}

export interface DriveRouteResponse {
  configured: boolean;
  route: DriveRoute | null;
}

async function requestRoute(
  url: string,
  signal?: AbortSignal,
  requireJson = false,
): Promise<DriveRouteResponse> {
  const res = await fetch(url, { ...(signal ? { signal } : {}) });
  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  if (requireJson && !isJson) {
    return { configured: false, route: null };
  }
  if (res.status === 404) {
    return { configured: true, route: null };
  }
  if (!res.ok) {
    throw new Error(`Driving route unavailable (HTTP ${res.status})`);
  }
  if (!isJson) {
    return { configured: false, route: null };
  }
  return (await res.json()) as DriveRouteResponse;
}

export async function fetchDriveRoute(
  from: RouteLatLng,
  to: RouteLatLng,
  signal?: AbortSignal,
): Promise<DriveRouteResponse> {
  const query = `from=${from[0].toFixed(5)},${from[1].toFixed(5)}&to=${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  const primary = await requestRoute(`${BACKEND_URL}/api/route?${query}`, signal);
  if (primary.configured) return primary;

  // Backend doesn't have TOMTOM_API_KEY set: use the Cloudflare Pages Function at /api/route
  return requestRoute(`/api/route?${query}`, signal, true);
}
