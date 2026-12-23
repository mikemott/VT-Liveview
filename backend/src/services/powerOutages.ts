/**
 * Vermont power outages from vtoutages.org (all 17 utilities, town-level)
 * enriched with Green Mountain Power's public GeoJSON outage API (incident
 * coordinates, affected area polygons, ETRs, planned maintenance and storm
 * outlook for ~74% of Vermont customers).
 *
 * vtoutages.org is the required statewide baseline; GMP enrichment runs in
 * parallel and degrades cleanly if GMP's API errors or shifts to its storm
 * mode host. No key needed.
 */
import { cachedLoader } from './c2c.js';

export const VTOUTAGES_TOWNS_URL =
  'https://api.vtoutages.com/outage/town?utilityType=electric&expand=utility';
export const VTOUTAGES_UTILITIES_URL =
  'https://api.vtoutages.com/outage/utility?utilityType=electric';
export const GMP_INCIDENTS_URL =
  'https://api.greenmountainpower.com/api/v2/outages/incidents?active=true&format=geojson';
export const GMP_BOUNDARIES_URL =
  'https://api.greenmountainpower.com/api/v2/outages/incidents/boundaries?active=true&format=geojson&groupBy=town';
export const GMP_TOWNS_URL =
  'https://api.greenmountainpower.com/api/v2/outages/incidents/towns?all=true';
export const GMP_PLANNED_URL =
  'https://api.greenmountainpower.com/api/v2/outages/planned?pending=true&expand=customersByTown';
export const GMP_FORECAST_URL = 'https://api.greenmountainpower.com/api/v2/outages/forecast';

const TTL_MS = 3 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;

type Ring = [number, number][];
export type OutageGeometry =
  { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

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
  /** Populated for towns served by GMP when GMP enrichment succeeds */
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
  /** Towns with at least one customer out, sorted by customersOut desc */
  towns: TownOutage[];
  gmpIncidents: GmpIncident[];
  gmpPlanned: GmpPlannedOutage[];
}

interface RawVtoUtility {
  code?: unknown;
  name?: unknown;
  totalCustomers?: unknown;
  totalEvents?: unknown;
  asOfDate?: unknown;
  url?: unknown;
  trending1Hour?: unknown;
  trending3Hour?: unknown;
  trending6Hour?: unknown;
  trending24Hour?: unknown;
}

interface RawVtoTownUtility {
  code?: unknown;
  name?: unknown;
  description?: unknown;
  customerCount?: unknown;
  url?: unknown;
}

interface RawVtoTown {
  code?: unknown;
  name?: unknown;
  totalCustomers?: unknown;
  utilities?: unknown;
}

interface RawGmpIncidentFeature {
  id?: unknown;
  geometry?: { type?: unknown; coordinates?: unknown } | null;
  properties?: {
    incident_id?: unknown;
    town?: unknown;
    county?: unknown;
    street?: unknown;
    customers_affected?: unknown;
    etor?: unknown;
    has_etor?: unknown;
    age?: unknown;
    status?: unknown;
    trouble?: unknown;
    active?: unknown;
    affectingCustomers?: unknown;
  } | null;
}

interface RawGmpBoundaryFeature {
  geometry?: { type?: unknown; coordinates?: unknown } | null;
  properties?: { incidentId?: unknown } | null;
}

interface RawGmpTown {
  town_name?: unknown;
  customers_affected?: unknown;
  total_customers?: unknown;
  affected_percent?: unknown;
}

interface RawGmpPlanned {
  id?: unknown;
  outageLocation?: unknown;
  outageLocationDescription?: unknown;
  additionalInformation?: unknown;
  outageReason?: unknown;
  occursAt?: unknown;
  endsAt?: unknown;
  outageDuration?: unknown;
  status?: unknown;
  customersByTown?: unknown;
  publishToWeb?: unknown;
  deleted?: unknown;
  isDraftMode?: unknown;
}

const toNonNegInt = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
};

const toNullableNum = (v: unknown): number | null => {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

const toNonEmptyStr = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length > 0 ? s : null;
};

const safeHttps = (v: unknown): string | null => {
  const s = toNonEmptyStr(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
};

const validIso = (v: unknown): string | null => {
  const s = toNonEmptyStr(v);
  if (!s) return null;
  return Number.isFinite(Date.parse(s)) ? s : null;
};

/** Normalize town names across vtoutages.org ("St. Albans Town", "Rutland") and GMP ("Saint Albans Town") */
export function normalizeTownKey(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/\bst\.\s+/g, 'saint ')
    .replace(/\s+/g, ' ');
  if (clean === 'rutland') return 'rutland town';
  return clean;
}

function isOutageGeometry(
  g: { type?: unknown; coordinates?: unknown } | null | undefined,
): g is OutageGeometry {
  if (!g || !Array.isArray(g.coordinates) || g.coordinates.length === 0) return false;
  return g.type === 'Polygon' || g.type === 'MultiPolygon';
}

export function parseVtoUtilities(body: unknown): UtilityOutageSummary[] {
  if (!Array.isArray(body)) return [];
  const out: UtilityOutageSummary[] = [];
  for (const raw of body as (RawVtoUtility | null)[]) {
    const code = toNonEmptyStr(raw?.code)?.toLowerCase();
    const name = toNonEmptyStr(raw?.name);
    if (!code || !name) continue;
    out.push({
      code,
      name,
      customersOut: toNonNegInt(raw?.totalCustomers),
      events: toNonNegInt(raw?.totalEvents),
      asOfDate: validIso(raw?.asOfDate),
      url: safeHttps(raw?.url),
      trending: {
        h1: toNullableNum(raw?.trending1Hour),
        h3: toNullableNum(raw?.trending3Hour),
        h6: toNullableNum(raw?.trending6Hour),
        h24: toNullableNum(raw?.trending24Hour),
      },
    });
  }
  return out.sort((a, b) => b.customersOut - a.customersOut || a.name.localeCompare(b.name));
}

export function parseGmpTownTotals(
  body: unknown,
): Map<string, { totalCustomers: number; affectedPercent: number | null }> {
  const map = new Map<string, { totalCustomers: number; affectedPercent: number | null }>();
  if (!Array.isArray(body)) return map;
  for (const raw of body as (RawGmpTown | null)[]) {
    const name = toNonEmptyStr(raw?.town_name);
    const total = toNonNegInt(raw?.total_customers);
    if (!name || total <= 0) continue;
    const pct = toNullableNum(raw?.affected_percent);
    map.set(normalizeTownKey(name), {
      totalCustomers: total,
      affectedPercent: pct !== null && pct >= 0 && pct <= 100 ? pct : null,
    });
  }
  return map;
}

export function parseVtoTowns(
  body: unknown,
  gmpTownTotals?: ReadonlyMap<string, { totalCustomers: number; affectedPercent: number | null }>,
): TownOutage[] {
  if (!Array.isArray(body)) return [];
  const out: TownOutage[] = [];
  for (const raw of body as (RawVtoTown | null)[]) {
    const code = toNonEmptyStr(raw?.code)?.toLowerCase();
    const name = toNonEmptyStr(raw?.name);
    if (!code || !name) continue;
    const customersOut = toNonNegInt(raw?.totalCustomers);
    if (customersOut <= 0) continue;

    const utilities: TownUtilityOutage[] = [];
    if (Array.isArray(raw?.utilities)) {
      for (const u of raw.utilities as (RawVtoTownUtility | null)[]) {
        const uCode = toNonEmptyStr(u?.code)?.toLowerCase();
        const uName = toNonEmptyStr(u?.name);
        const uCount = toNonNegInt(u?.customerCount);
        if (!uCode || !uName || uCount <= 0) continue;
        utilities.push({
          code: uCode,
          name: uName,
          description: toNonEmptyStr(u?.description) ?? uName,
          customersOut: uCount,
          url: safeHttps(u?.url),
        });
      }
    }
    utilities.sort((a, b) => b.customersOut - a.customersOut || a.name.localeCompare(b.name));

    const gmpMeta = gmpTownTotals?.get(normalizeTownKey(name));
    const totalCustomers = gmpMeta ? gmpMeta.totalCustomers : null;
    // The statewide town count can include other utilities; use GMP's own percentage.
    const affectedPercent = gmpMeta?.affectedPercent ?? null;

    out.push({
      code,
      name,
      customersOut,
      totalCustomers,
      affectedPercent,
      utilities,
    });
  }
  return out.sort((a, b) => b.customersOut - a.customersOut || a.name.localeCompare(b.name));
}

export function parseGmpBoundaries(body: unknown): Map<string, OutageGeometry> {
  const map = new Map<string, OutageGeometry>();
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return map;
  for (const f of features as (RawGmpBoundaryFeature | null)[]) {
    const rawId = f?.properties?.incidentId;
    const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
    if (!id || !isOutageGeometry(f?.geometry)) continue;
    const existing = map.get(id);
    if (!existing) {
      map.set(id, f.geometry);
    } else {
      // Combine multiple town-split boundary pieces for the same incident into one MultiPolygon
      const prevPolys = existing.type === 'Polygon' ? [existing.coordinates] : existing.coordinates;
      const nextPolys =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      map.set(id, { type: 'MultiPolygon', coordinates: [...prevPolys, ...nextPolys] });
    }
  }
  return map;
}

export function parseGmpIncidents(
  body: unknown,
  boundaries?: ReadonlyMap<string, OutageGeometry>,
): GmpIncident[] {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: GmpIncident[] = [];
  for (const f of features as (RawGmpIncidentFeature | null)[]) {
    const p = f?.properties;
    const g = f?.geometry;
    if (
      !p ||
      !g ||
      g.type !== 'Point' ||
      !Array.isArray(g.coordinates) ||
      g.coordinates.length < 2
    ) {
      continue;
    }
    if (p.active === false) continue;
    const lng = Number(g.coordinates[0]);
    const lat = Number(g.coordinates[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < 42.5 || lat > 45.2 || lng < -73.6 || lng > -71.3) continue;

    const rawId = p.incident_id ?? f?.id;
    const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
    const town = toNonEmptyStr(p.town);
    if (!id || !town) continue;

    // Intentionally omit p.crew_name (contains internal dispatch/supervisor names)
    out.push({
      id,
      town,
      county: toNonEmptyStr(p.county),
      street: toNonEmptyStr(p.street),
      customersAffected: toNonNegInt(p.customers_affected),
      lat: Math.round(lat * 1e5) / 1e5,
      lng: Math.round(lng * 1e5) / 1e5,
      etor: p.has_etor === 0 ? null : validIso(p.etor),
      ageMinutes: toNullableNum(p.age),
      status: toNonEmptyStr(p.status),
      trouble: toNonEmptyStr(p.trouble),
      boundary: boundaries?.get(id) ?? null,
    });
  }
  return out.sort(
    (a, b) => b.customersAffected - a.customersAffected || a.town.localeCompare(b.town),
  );
}

export function parseGmpPlanned(body: unknown): GmpPlannedOutage[] {
  if (!Array.isArray(body)) return [];
  const out: GmpPlannedOutage[] = [];
  for (const raw of body as (RawGmpPlanned | null)[]) {
    if (!raw || raw.deleted === true || raw.isDraftMode === true || raw.publishToWeb === false) {
      continue;
    }
    const id =
      typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id).trim() : '';
    const location = toNonEmptyStr(raw.outageLocation);
    if (!id || !location) continue;

    const customersByTown: Record<string, number> = {};
    if (
      raw.customersByTown &&
      typeof raw.customersByTown === 'object' &&
      !Array.isArray(raw.customersByTown)
    ) {
      for (const [k, v] of Object.entries(raw.customersByTown as Record<string, unknown>)) {
        const count = toNonNegInt(v);
        if (count > 0) customersByTown[k.trim()] = count;
      }
    }

    out.push({
      id,
      location,
      description: toNonEmptyStr(raw.outageLocationDescription),
      additionalInfo: toNonEmptyStr(raw.additionalInformation),
      reason: toNonEmptyStr(raw.outageReason),
      occursAt: validIso(raw.occursAt),
      endsAt: validIso(raw.endsAt),
      duration: toNonEmptyStr(raw.outageDuration),
      status: toNonEmptyStr(raw.status),
      customersByTown,
    });
  }
  return out;
}

export function parseGmpForecast(body: unknown): string | null {
  return toNonEmptyStr((body as { text?: unknown } | null)?.text);
}

async function fetchJson(url: string, userAgent: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  return res.json();
}

/** A missing or malformed required town feed must not look like zero outages. */
function isValidTownFeed(body: unknown): boolean {
  return (
    Array.isArray(body) &&
    body.length > 0 &&
    body.every((raw: RawVtoTown | null) => {
      const count = toNullableNum(raw?.totalCustomers);
      return (
        !!toNonEmptyStr(raw?.code) &&
        !!toNonEmptyStr(raw?.name) &&
        count !== null &&
        Number.isSafeInteger(count) &&
        count >= 0
      );
    })
  );
}

export function createPowerOutageService(userAgent: string) {
  const outages = cachedLoader<PowerOutagesSnapshot>(TTL_MS, async () => {
    // Primary required source: vtoutages.org (all 17 VT utilities)
    const [rawTowns, rawUtilities] = await Promise.all([
      fetchJson(VTOUTAGES_TOWNS_URL, userAgent),
      fetchJson(VTOUTAGES_UTILITIES_URL, userAgent),
    ]);

    if (!isValidTownFeed(rawTowns)) {
      throw new Error('vtoutages.org returned missing or invalid town data');
    }

    const utilities = parseVtoUtilities(rawUtilities);
    if (utilities.length === 0) {
      throw new Error('vtoutages.org returned no utilities');
    }

    // Optional enrichment: Green Mountain Power public GeoJSON endpoints.
    // Any GMP failure (e.g. storm-mode host switch) degrades cleanly to vtoutages.org.
    const [incRes, bndRes, gmpTownsRes, plannedRes, forecastRes] = await Promise.allSettled([
      fetchJson(GMP_INCIDENTS_URL, userAgent),
      fetchJson(GMP_BOUNDARIES_URL, userAgent),
      fetchJson(GMP_TOWNS_URL, userAgent),
      fetchJson(GMP_PLANNED_URL, userAgent),
      fetchJson(GMP_FORECAST_URL, userAgent),
    ]);

    const gmpEnriched = incRes.status === 'fulfilled';
    const boundaries =
      bndRes.status === 'fulfilled'
        ? parseGmpBoundaries(bndRes.value)
        : new Map<string, OutageGeometry>();
    const gmpIncidents =
      incRes.status === 'fulfilled' ? parseGmpIncidents(incRes.value, boundaries) : [];
    const gmpTownTotals =
      gmpTownsRes.status === 'fulfilled' ? parseGmpTownTotals(gmpTownsRes.value) : undefined;
    const gmpPlanned = plannedRes.status === 'fulfilled' ? parseGmpPlanned(plannedRes.value) : [];
    const gmpOutlook =
      forecastRes.status === 'fulfilled' ? parseGmpForecast(forecastRes.value) : null;

    const towns = parseVtoTowns(rawTowns, gmpTownTotals);

    const totalFromUtilities = utilities.reduce((s, u) => s + u.customersOut, 0);
    const totalFromTowns = towns.reduce((s, t) => s + t.customersOut, 0);
    const activeEvents = utilities.reduce((s, u) => s + u.events, 0);

    // Pick newest utility asOfDate if present, else current time
    let newestMs = 0;
    for (const u of utilities) {
      if (!u.asOfDate) continue;
      const t = Date.parse(u.asOfDate);
      if (Number.isFinite(t) && t > newestMs) newestMs = t;
    }

    return {
      summary: {
        totalCustomersOut: Math.max(totalFromUtilities, totalFromTowns),
        affectedTowns: towns.length,
        activeEvents,
        gmpEnriched,
        gmpOutlook,
        updatedAt: newestMs > 0 ? new Date(newestMs).toISOString() : new Date().toISOString(),
      },
      utilities,
      towns,
      gmpIncidents,
      gmpPlanned,
    };
  });

  return {
    get: () => outages.get(),
    /** For tests. */
    reset: () => outages.reset(),
  };
}
