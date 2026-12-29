/**
 * Point-to-point driving routes via the backend TomTom proxy (/api/route),
 * with the same-origin Cloudflare Pages Function as a backup when Fly.io
 * is unconfigured or temporarily unavailable.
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

async function requestRoute(url: string, signal?: AbortSignal): Promise<DriveRouteResponse> {
  const res = await fetch(url, { ...(signal ? { signal } : {}) });
  const contentType = res.headers.get('content-type') ?? '';

  if (!contentType.includes('application/json')) {
    throw new Error(`Unexpected routing response (HTTP ${res.status})`);
  }

  if (res.status === 404) {
    const body = (await res.json()) as { error?: string };
    if (body.error === 'No driving route found between these locations') {
      return { configured: true, route: null };
    }
  }
  if (!res.ok) {
    throw new Error(`Driving route unavailable (HTTP ${res.status})`);
  }

  const body = (await res.json()) as DriveRouteResponse;
  if (typeof body?.configured !== 'boolean' || !('route' in body)) {
    throw new Error('Unexpected routing response');
  }
  return body;
}

export async function fetchDriveRoute(
  from: RouteLatLng,
  to: RouteLatLng,
  signal?: AbortSignal,
): Promise<DriveRouteResponse> {
  const query = `from=${from[0].toFixed(5)},${from[1].toFixed(5)}&to=${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  try {
    const primary = await requestRoute(`${BACKEND_URL}/api/route?${query}`, signal);
    if (primary.configured) return primary;
  } catch (error) {
    // A cancelled request must not start a second upstream call.
    if (signal?.aborted) throw error;
  }

  signal?.throwIfAborted();
  // Keep the independent Pages Function available during a backend outage.
  return requestRoute(`/api/route?${query}`, signal);
}
