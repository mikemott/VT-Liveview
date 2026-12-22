/**
 * Point-to-point driving routes via the backend TomTom proxy (/api/route).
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

export async function fetchDriveRoute(
  from: RouteLatLng,
  to: RouteLatLng,
  signal?: AbortSignal,
): Promise<DriveRouteResponse> {
  const fromParam = `${from[0].toFixed(5)},${from[1].toFixed(5)}`;
  const toParam = `${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  const res = await fetch(`${BACKEND_URL}/api/route?from=${fromParam}&to=${toParam}`, {
    ...(signal ? { signal } : {}),
  });
  if (res.status === 404) {
    return { configured: true, route: null };
  }
  if (!res.ok) {
    throw new Error(`Driving route unavailable (HTTP ${res.status})`);
  }
  return (await res.json()) as DriveRouteResponse;
}
