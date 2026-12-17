/**
 * VTrans highway message signs via the backend.
 */

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export interface HighwaySign {
  id: string;
  /** e.g. "I-91 NB MM 0 - Guilford" */
  name: string;
  lat: number;
  lng: number;
  roadway: string | null;
  direction: string | null;
  /** What the sign shows, page by page, line by line */
  pages: string[][];
  /** ISO time the current message was posted, or null */
  postedAt: string | null;
}

export async function fetchHighwaySigns(): Promise<HighwaySign[]> {
  const res = await fetch(`${BACKEND_URL}/api/highway-signs`);
  if (!res.ok) throw new Error(`Highway messages unavailable (HTTP ${res.status})`);
  const body = (await res.json()) as { signs?: HighwaySign[] };
  return body.signs ?? [];
}
