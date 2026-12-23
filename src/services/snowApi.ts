/**
 * Snow at a point (backend /api/snow): modelled snow on the ground (NOHRSC)
 * and snowfall reports measured nearby (NWS Burlington and Albany).
 */
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export interface SnowDepth {
  /** Inches, or null where the analysis has none */
  depthIn: number | null;
  /** When the analysis is valid (ISO) */
  validTime: string | null;
}

export interface SnowReport {
  /** "1 NW Westford", or "" when the report gives only coordinates */
  place: string;
  county: string;
  state: string;
  lat: number;
  lng: number;
  /** Inches */
  amount: number;
  /** Storm total so far, or a 24-hour total */
  kind: 'storm' | '24h';
  source: string;
  observedAt: string;
}

export async function fetchSnowDepth(lat: number, lng: number): Promise<SnowDepth> {
  const res = await fetch(
    `${BACKEND_URL}/api/snow/depth?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`,
  );
  if (!res.ok) throw new Error(`Snow depth unavailable (HTTP ${res.status})`);
  return (await res.json()) as SnowDepth;
}

export async function fetchSnowReports(): Promise<SnowReport[]> {
  const res = await fetch(`${BACKEND_URL}/api/snow/reports`);
  if (!res.ok) throw new Error(`Snowfall reports unavailable (HTTP ${res.status})`);
  const body = (await res.json()) as { reports?: SnowReport[] };
  return body.reports ?? [];
}
