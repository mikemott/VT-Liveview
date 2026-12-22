/**
 * Vermont power outages from the backend (/api/power-outages):
 * vtoutages.org statewide (all 17 utilities) enriched with GMP GeoJSON incidents.
 */
import type { MultiPolygon, Polygon } from 'geojson';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';

export type OutageGeometry = Polygon | MultiPolygon;

export interface UtilityOutageSummary {
  code: string;
  name: string;
  customersOut: number;
  events: number;
  asOfDate: string | null;
  url: string | null;
  trending: {
    h1: number | null;
    h3: number | null;
    h6: number | null;
    h24: number | null;
  };
}

export interface TownUtilityOutage {
  code: string;
  name: string;
  description: string;
  customersOut: number;
  url: string | null;
}

export interface TownOutage {
  code: string;
  name: string;
  customersOut: number;
  totalCustomers: number | null;
  affectedPercent: number | null;
  utilities: TownUtilityOutage[];
}

export interface GmpIncident {
  id: string;
  town: string;
  county: string | null;
  street: string | null;
  customersAffected: number;
  lat: number;
  lng: number;
  etor: string | null;
  ageMinutes: number | null;
  status: string | null;
  trouble: string | null;
  boundary: OutageGeometry | null;
}

export interface GmpPlannedOutage {
  id: string;
  location: string;
  description: string | null;
  additionalInfo: string | null;
  reason: string | null;
  occursAt: string | null;
  endsAt: string | null;
  duration: string | null;
  status: string | null;
  customersByTown: Record<string, number>;
}

export interface PowerOutagesSnapshot {
  summary: {
    totalCustomersOut: number;
    affectedTowns: number;
    activeEvents: number;
    gmpEnriched: boolean;
    gmpOutlook: string | null;
    updatedAt: string;
  };
  utilities: UtilityOutageSummary[];
  towns: TownOutage[];
  gmpIncidents: GmpIncident[];
  gmpPlanned: GmpPlannedOutage[];
}

export async function fetchPowerOutages(): Promise<PowerOutagesSnapshot> {
  const res = await fetch(`${BACKEND_URL}/api/power-outages`);
  if (!res.ok) throw new Error(`Power outages unavailable (HTTP ${res.status})`);
  return (await res.json()) as PowerOutagesSnapshot;
}

/** Detail panel view for an affected town */
export interface OutageTownView {
  /** Matches urlState sel=outage:<id> */
  id: string;
  name: string;
  county: string | null;
  lat: number;
  lng: number;
  town: TownOutage;
  snapshot: PowerOutagesSnapshot;
}

/** Detail panel view for a specific GMP incident */
export interface OutageIncidentView {
  /** Matches urlState sel=outage-inc:<id> */
  id: string;
  name: string;
  lat: number;
  lng: number;
  incident: GmpIncident;
  snapshot: PowerOutagesSnapshot;
}
