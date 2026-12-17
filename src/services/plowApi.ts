/**
 * VTrans plow trucks (Plow Finder) via the backend.
 */

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export interface PlowTruck {
  id: string;
  /** VTrans truck number, e.g. "17917" */
  name: string;
  /** Compass degrees, 0 = north, or null */
  heading: number | null;
  lat: number;
  lng: number;
  /** ISO time of the newest position */
  reportedAt: string;
  /** [lng, lat] over the hour before the newest position, oldest first */
  trail: [number, number][];
}

export async function fetchPlowTrucks(): Promise<PlowTruck[]> {
  const res = await fetch(`${BACKEND_URL}/api/plow-trucks`);
  if (!res.ok) throw new Error(`Plow trucks unavailable (HTTP ${res.status})`);
  const body = (await res.json()) as { trucks?: PlowTruck[] };
  return body.trucks ?? [];
}
