/**
 * Power outage helpers: severity tiers, auto-show thresholds, town matching
 * between vtoutages.org / GMP and VCGI geometries, and utility territory lookup.
 */
import type { CSSProperties } from 'react';
import type { MultiPolygon, Polygon } from 'geojson';
import { VT_COUNTIES, VT_TOWNS } from '../data/vtTowns';
import { VT_UTILITY_TERRITORIES, type ElectricUtilityTerritory } from '../data/vtUtilities';
import type {
  GmpIncident,
  GmpPlannedOutage,
  PowerOutagesSnapshot,
  TownOutage,
} from '../services/powerOutageApi';
import { pointInGeometry } from './geo';

/** Significant-event thresholds for notifications and layer suggestions. */
export const AUTO_SHOW_STATEWIDE_CUSTOMERS = 250;
export const AUTO_SHOW_TOWN_CUSTOMERS = 100;

/** A utility's asOfDate older than 24 hours is likely a manual/quiet reporter */
export const UTILITY_STALE_MS = 24 * 60 * 60 * 1000;

export interface OutageLevel {
  tier: 0 | 1 | 2 | 3 | 4;
  name: string;
  color: string;
  ink: string;
  inkDark: string;
  fillOpacity: number;
}

export const OUTAGE_LEVELS: Record<0 | 1 | 2 | 3 | 4, OutageLevel> = {
  0: {
    tier: 0,
    name: 'No outages',
    color: '#64748b',
    ink: '#334155',
    inkDark: '#cbd5e1',
    fillOpacity: 0,
  },
  1: {
    tier: 1,
    name: 'Localized',
    color: '#d97706',
    ink: '#92400e',
    inkDark: '#fbbf24',
    fillOpacity: 0.22,
  },
  2: {
    tier: 2,
    name: 'Moderate',
    color: '#ea580c',
    ink: '#9a3412',
    inkDark: '#fb923c',
    fillOpacity: 0.3,
  },
  3: {
    tier: 3,
    name: 'Significant',
    color: '#dc2626',
    ink: '#991b1b',
    inkDark: '#f87171',
    fillOpacity: 0.38,
  },
  4: {
    tier: 4,
    name: 'Major',
    color: '#991b1b',
    ink: '#7f1d1d',
    inkDark: '#fca5a5',
    fillOpacity: 0.46,
  },
};

export function outageLevel(customersOut: number): OutageLevel {
  if (customersOut <= 0) return OUTAGE_LEVELS[0];
  if (customersOut < 25) return OUTAGE_LEVELS[1];
  if (customersOut < 100) return OUTAGE_LEVELS[2];
  if (customersOut < 500) return OUTAGE_LEVELS[3];
  return OUTAGE_LEVELS[4];
}

/** Severity 0–4 matching utils/notable.ts conventions (2+ surfaces in "Right now") */
export function outageCustomerSeverity(customersOut: number): number {
  if (customersOut <= 0) return 0;
  if (customersOut < 100) return 1;
  if (customersOut < 500) return 2;
  if (customersOut < 2500) return 3;
  return 4;
}

export function outageToneVars(customersOut: number): CSSProperties {
  const level = outageLevel(customersOut);
  return {
    '--tone-color': level.color,
    '--tone-ink': level.ink,
    '--tone-ink-dark': level.inkDark,
  } as CSSProperties;
}

export function shouldAutoShowOutages(snapshot: PowerOutagesSnapshot | null): boolean {
  if (!snapshot) return false;
  if (snapshot.summary.totalCustomersOut >= AUTO_SHOW_STATEWIDE_CUSTOMERS) return true;
  return snapshot.towns.some((t) => t.customersOut >= AUTO_SHOW_TOWN_CUSTOMERS);
}

/** A visible map rectangle; no device location is needed. */
export interface OutageViewport {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Prefer the largest affected town in view; fall back to the statewide leader. */
export function preferredOutageTown(
  towns: readonly TownOutage[],
  viewport?: OutageViewport | null,
): TownOutage | undefined {
  let largest: TownOutage | undefined;
  let local: TownOutage | undefined;
  for (const town of towns) {
    if (town.customersOut <= 0) continue;
    if (!largest || town.customersOut > largest.customersOut) largest = town;
    if (!viewport) continue;
    const center = findTownCenter(town.name);
    if (
      center &&
      center.lng >= viewport.west &&
      center.lng <= viewport.east &&
      center.lat >= viewport.south &&
      center.lat <= viewport.north &&
      (!local || town.customersOut > local.customersOut)
    )
      local = town;
  }
  return local ?? largest;
}

/** Normalize town names across vtoutages.org ("St. Albans Town", "Rutland") and VCGI ("Saint Albans Town", "Rutland Town") */
export function normalizeTownName(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/\bst\.\s+/g, 'saint ')
    .replace(/\s+/g, ' ');
  if (clean === 'rutland') return 'rutland town';
  if (clean === 'saint albans') return 'saint albans town';
  return clean;
}

export interface MatchedTown {
  name: string;
  county: string;
  lat: number;
  lng: number;
}

const TOWN_INDEX: ReadonlyMap<string, MatchedTown> = new Map(
  VT_TOWNS.map(([name, countyIdx, lat, lng]) => [
    normalizeTownName(name),
    { name, county: VT_COUNTIES[countyIdx] ?? '', lat, lng },
  ]),
);

export function findTownCenter(name: string): MatchedTown | null {
  return TOWN_INDEX.get(normalizeTownName(name)) ?? null;
}

export function findTownPolygon(
  name: string,
  polygons: ReadonlyMap<string, Polygon | MultiPolygon>,
): Polygon | MultiPolygon | null {
  const exact = polygons.get(name);
  if (exact) return exact;
  const target = normalizeTownName(name);
  const matched = TOWN_INDEX.get(target);
  if (matched) {
    const byCanonical = polygons.get(matched.name);
    if (byCanonical) return byCanonical;
  }
  for (const [k, geom] of polygons) {
    if (normalizeTownName(k) === target) return geom;
  }
  return null;
}

/** Which of Vermont's 17 electric utilities serves `[lat, lng]`, if inside Vermont */
export function utilityAtPoint(lat: number, lng: number): ElectricUtilityTerritory | null {
  const pt: [number, number] = [lng, lat];
  for (const utility of VT_UTILITY_TERRITORIES) {
    if (pointInGeometry(pt, utility.geometry)) return utility;
  }
  return null;
}

/** Active GMP incident whose boundary polygon covers `[lat, lng]`, if any */
export function gmpIncidentAtPoint(
  lat: number,
  lng: number,
  incidents: readonly GmpIncident[],
): GmpIncident | null {
  const pt: [number, number] = [lng, lat];
  for (const inc of incidents) {
    if (inc.boundary && pointInGeometry(pt, inc.boundary)) return inc;
  }
  return null;
}

/** Find active outage entry for a town name (case/abbreviation tolerant) */
export function findTownOutage(townName: string, towns: readonly TownOutage[]): TownOutage | null {
  const key = normalizeTownName(townName);
  return towns.find((t) => normalizeTownName(t.name) === key) ?? null;
}

/** Active GMP incidents located in a given town */
export function incidentsForTown(
  townName: string,
  incidents: readonly GmpIncident[],
): GmpIncident[] {
  const key = normalizeTownName(townName);
  return incidents.filter((inc) => normalizeTownName(inc.town) === key);
}

/** Pending GMP planned outages mentioning a given town */
export function plannedForTown(
  townName: string,
  planned: readonly GmpPlannedOutage[],
): GmpPlannedOutage[] {
  const key = normalizeTownName(townName);
  return planned.filter((p) => {
    if (normalizeTownName(p.location) === key) return true;
    return Object.keys(p.customersByTown).some((t) => normalizeTownName(t) === key);
  });
}

export function isUtilityReportStale(asOfDate: string | null, now: Date = new Date()): boolean {
  if (!asOfDate) return true;
  const ts = Date.parse(asOfDate);
  if (!Number.isFinite(ts)) return true;
  return now.getTime() - ts > UTILITY_STALE_MS;
}

const STATUS_LABELS: Record<string, string> = {
  CREW_ASSIGNED: 'Crew assigned',
  CREW_EN_ROUTE: 'Crew en route',
  CREW_ON_SITE: 'Crew on site',
  ASSESSING: 'Assessing damage',
  UNASSIGNED: 'Reported — awaiting crew',
  DISPATCHED: 'Crew dispatched',
  IN_PROGRESS: 'In progress',
  SCHEDULED: 'Scheduled',
};

export function formatIncidentStatus(status: string | null): string | null {
  if (!status) return null;
  const mapped = STATUS_LABELS[status.toUpperCase()];
  if (mapped) return mapped;
  return status
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function formatOutageCount(n: number): string {
  return `${n.toLocaleString('en-US')} customer${n === 1 ? '' : 's'}`;
}

export function formatEtor(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });
}
