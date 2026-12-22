/**
 * "Check a road": everything on one corridor, and a one-line status.
 *
 * An item belongs to a corridor when it is on the corridor's route (the
 * VTrans roadway field, or the start of a 511 road name) and within
 * CORRIDOR_BUFFER_MI of the line through its towns. Message signs also count
 * when they talk about the route ("VT RT 9 WEST CHAIN UP" on I-91).
 *
 * The status only repeats what agencies report. With no reports it says
 * "No problems reported", never that the road is clear.
 */
import type { Corridor } from '../data/corridors';
import { VT_TOWNS } from '../data/vtTowns';
import type { AlertFeature } from '../types/detailPanel';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { TrafficCamera } from '../services/cameraApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { TravelIncident } from '../services/travelApi';
import { groupCameraSites, type CameraView } from './cameraSites';
import { pointInGeometry } from './geo';
import { describeRoadRisk, getRoadRisk } from './roadWeather';
import { isFullClosure } from './seasonalRoads';
import { SIGN_CHAINS, SIGN_CLOSED, SIGN_WINTER, signMessage } from './highwaySigns';

/** Town label points sit a few miles off the road; the route match is the strict part */
export const CORRIDOR_BUFFER_MI = 5;
/** Pictures in the card */
export const MAX_CORRIDOR_CAMERAS = 4;
/** Lowest grip worth naming in the card */
const LOW_GRIP = 0.5;

export type LatLng = [lat: number, lng: number];

export interface CorridorSources {
  alerts: readonly AlertFeature[];
  roadWeather: readonly RoadWeatherStation[];
  cameras: readonly TrafficCamera[];
  signs: readonly HighwaySign[];
  incidents: readonly TravelIncident[];
}

export interface CorridorCamera {
  camera: TrafficCamera;
  views: CameraView[];
}

export type CorridorTone = 'bad' | 'warn' | 'ok';

export interface CorridorStatus {
  tone: CorridorTone;
  /** The most serious thing reported, or "No problems reported right now" */
  headline: string;
  /** Everything else worth a line, most serious first */
  reasons: string[];
}

export interface CorridorReport {
  corridor: Corridor;
  /** Town points in order */
  path: LatLng[];
  /** [[west, south], [east, north]] with a margin, for fitting the map */
  bounds: [[number, number], [number, number]];
  forecastPoint: { lat: number; lng: number };
  /** In order along the corridor */
  stations: RoadWeatherStation[];
  coldest: RoadWeatherStation | null;
  lowestGrip: RoadWeatherStation | null;
  incidents: TravelIncident[];
  signs: HighwaySign[];
  alerts: AlertFeature[];
  cameras: CorridorCamera[];
  /** Feeds with nothing loaded at all (still loading or down), so silence means little */
  unavailable: string[];
  status: CorridorStatus;
}

// ---------------------------------------------------------------------------
// Geometry: flat-earth miles, fine at Vermont's scale
// ---------------------------------------------------------------------------

const MI_PER_DEG_LAT = 69.05;

function toXY([lat, lng]: LatLng, lat0: number): [number, number] {
  return [lng * MI_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180), lat * MI_PER_DEG_LAT];
}

/** Distance from a point to the path, and how far along the path its closest point is */
export function projectOntoPath(
  point: LatLng,
  path: readonly LatLng[],
): { distanceMi: number; alongMi: number } {
  const lat0 = path[0]?.[0] ?? point[0];
  const [px, py] = toXY(point, lat0);
  let best = { distanceMi: Infinity, alongMi: 0 };
  let walked = 0;
  for (let i = 0; i < path.length; i++) {
    const [ax, ay] = toXY(path[i]!, lat0);
    const [bx, by] = i + 1 < path.length ? toXY(path[i + 1]!, lat0) : [ax, ay];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best.distanceMi) best = { distanceMi: d, alongMi: walked + t * Math.sqrt(len2) };
    walked += Math.sqrt(len2);
  }
  return best;
}

const TOWN_POINTS = new Map(VT_TOWNS.map((row) => [row[0], [row[2], row[3]] as LatLng]));

export function townPoint(name: string): LatLng | null {
  return TOWN_POINTS.get(name) ?? null;
}

export function corridorPath(corridor: Corridor): LatLng[] {
  return corridor.via.map(townPoint).filter((p): p is LatLng => p !== null);
}

// ---------------------------------------------------------------------------
// Route matching
// ---------------------------------------------------------------------------

/** "I-89" → { prefix: "I", number: "89" } */
function splitRoute(route: string): { prefix: string; number: string } | null {
  const m = /^(I|US|VT)-(\d+[A-Z]?)$/.exec(route);
  return m ? { prefix: m[1]!, number: m[2]! } : null;
}

/** A sign or text that names the route: "VT RT 9", "ROUTE 9", "VERMONT ROUTE 9", "I-89", "US 2" */
export function mentionsRoute(text: string, route: string): boolean {
  const parts = splitRoute(route);
  if (!parts) return false;
  const n = parts.number;
  const pattern =
    parts.prefix === 'I'
      ? `\\bI\\s?-?\\s?${n}\\b`
      : `\\b(?:${parts.prefix}|RT|RTE|ROUTE)\\.?\\s?-?\\s?${n}\\b`;
  return new RegExp(pattern, 'i').test(text);
}

const onRoute = (roadway: string | null | undefined, route: string): boolean =>
  !!roadway && roadway.trim().toUpperCase() === route.toUpperCase();

/** 511 road names lead with the roadway: "VT-31 in Poultney" */
const incidentOnRoute = (roadName: string, route: string): boolean =>
  roadName.trim().toUpperCase().startsWith(`${route.toUpperCase()} `) ||
  roadName.trim().toUpperCase() === route.toUpperCase();

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

function near<T>(items: readonly T[], at: (item: T) => LatLng, path: readonly LatLng[]) {
  return items
    .map((item) => ({ item, ...projectOntoPath(at(item), path) }))
    .filter((x) => x.distanceMi <= CORRIDOR_BUFFER_MI)
    .sort((a, b) => a.alongMi - b.alongMi)
    .map((x) => x.item);
}

/** Every nth so the pictures spread along the road instead of bunching at one end */
function spread<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from(
    { length: max },
    (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))]!,
  );
}

const CHAINS = SIGN_CHAINS;
const WINTER_SIGN = SIGN_WINTER;
const CLOSED_SIGN = SIGN_CLOSED;

export function corridorStatus(r: Omit<CorridorReport, 'status'>): CorridorStatus {
  // Most serious first. Routine work (construction, a lane closed) is listed
  // under Reports but doesn't set the tone: it's there most days.
  const bad: string[] = [];
  const caution: string[] = [];
  let routine = 0;

  for (const i of r.incidents) {
    if (i.type === 'FLOODING') bad.push(`Flooding: ${i.title}`);
    else if (isFullClosure(i)) bad.push(`Closed: ${i.title}`);
    else if (i.type === 'ACCIDENT') bad.push(`Collision reported: ${i.title}`);
    else if (i.type === 'HAZARD') caution.push(`Hazard reported: ${i.title}`);
    else routine++;
  }
  for (const s of r.stations) {
    if (getRoadRisk(s) === 'hazard') bad.push(`${describeRoadRisk(s)} at ${s.name}`);
  }
  const signTexts = r.signs.map(signMessage);
  for (const text of signTexts) {
    if (CHAINS.test(text)) bad.push(`Highway message: ${text}`);
  }
  // Severe alerts lead; others follow what's measured or posted on this road
  const areaAlerts: string[] = [];
  for (const a of r.alerts) {
    const severe = a.properties.severity === 'Extreme' || a.properties.severity === 'Severe';
    (severe ? bad : areaAlerts).push(a.properties.event);
  }
  for (const text of signTexts) {
    if (!CHAINS.test(text) && (CLOSED_SIGN.test(text) || WINTER_SIGN.test(text))) {
      caution.push(`Highway message: ${text}`);
    }
  }
  const freezing = r.stations.filter((s) => getRoadRisk(s) === 'freezing').length;
  if (freezing) {
    caution.push(
      `Pavement at or below freezing at ${freezing} of ${r.stations.length} station${
        r.stations.length === 1 ? '' : 's'
      }`,
    );
  }
  caution.push(...areaAlerts);

  // Signs along a route repeat each other; list each message once
  const all = [...new Set([...bad, ...caution])];
  const routineLine = routine
    ? `${routine} construction or lane-closure report${routine === 1 ? '' : 's'}`
    : null;
  if (all.length === 0) {
    return {
      tone: 'ok',
      headline: 'No problems reported right now',
      reasons: routineLine ? [routineLine] : [],
    };
  }
  return {
    tone: bad.length ? 'bad' : 'warn',
    headline: all[0]!,
    reasons: [...all.slice(1), ...(routineLine ? [routineLine] : [])],
  };
}

/** [[west, south], [east, north]] around the corridor's towns, with a margin */
export function corridorBounds(corridor: Corridor): [[number, number], [number, number]] {
  const path = corridorPath(corridor);
  const lats = path.map((p) => p[0]);
  const lngs = path.map((p) => p[1]);
  const margin = 0.05;
  return [
    [Math.min(...lngs) - margin, Math.min(...lats) - margin],
    [Math.max(...lngs) + margin, Math.max(...lats) + margin],
  ];
}

/**
 * Deduplicate identical VT 511 reports (the same alert can appear in both the
 * incidents and lane-closures feeds, or once per direction with the same text).
 * Prefers entries that carry route geometry or a longer description.
 */
export function dedupeIncidents<T extends TravelIncident>(incidents: readonly T[]): T[] {
  const byKey = new Map<string, T>();
  for (const incident of incidents) {
    const key = [
      incident.type,
      incident.roadName.trim().toLowerCase(),
      incident.title.trim().toLowerCase(),
    ].join('|');
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, incident);
    } else if (
      (!existing.geometry && incident.geometry) ||
      (incident.description?.length ?? 0) > (existing.description?.length ?? 0)
    ) {
      byKey.set(key, incident);
    }
  }
  return [...byKey.values()];
}

export function buildCorridorReport(corridor: Corridor, src: CorridorSources): CorridorReport {
  const path = corridorPath(corridor);
  const bounds = corridorBounds(corridor);
  const [fLat, fLng] = townPoint(corridor.forecastTown) ??
    path[Math.floor(path.length / 2)] ?? [44, -72.7];

  const stations = near(
    src.roadWeather.filter((s) => onRoute(s.roadway, corridor.route)),
    (s) => [s.lat, s.lng],
    path,
  );
  const withPavement = stations.filter((s) => s.pavementTempC !== null);
  const coldest = withPavement.reduce<RoadWeatherStation | null>(
    (min, s) => (!min || s.pavementTempC! < min.pavementTempC! ? s : min),
    null,
  );
  const withGrip = stations.filter((s) => s.friction !== null && s.friction > 0);
  const lowest = withGrip.reduce<RoadWeatherStation | null>(
    (min, s) => (!min || s.friction! < min.friction! ? s : min),
    null,
  );

  const incidents = dedupeIncidents(
    near(
      src.incidents.filter(
        (i) => incidentOnRoute(i.roadName, corridor.route) && i.location?.lat && i.location?.lng,
      ),
      (i) => [i.location.lat, i.location.lng],
      path,
    ),
  );

  const signs = near(
    src.signs.filter(
      (s) => onRoute(s.roadway, corridor.route) || mentionsRoute(signMessage(s), corridor.route),
    ),
    (s) => [s.lat, s.lng],
    path,
  );

  // An alert counts when its area covers any town on the way
  const alerts = src.alerts.filter((a) =>
    path.some(([lat, lng]) => pointInGeometry([lng, lat], a.geometry)),
  );

  const sites = groupCameraSites(src.cameras.filter((c) => onRoute(c.roadway, corridor.route)))
    .filter((site) => site.primary.online)
    .map((site) => ({ camera: site.primary, views: site.views.length > 1 ? site.views : [] }));
  const cameras = spread(
    near(sites, (s) => [s.camera.lat, s.camera.lng], path),
    MAX_CORRIDOR_CAMERAS,
  );

  // Statewide lists that are never empty once loaded (incidents and signs can
  // genuinely be none)
  const unavailable = [
    src.roadWeather.length === 0 && 'road temperatures',
    src.cameras.length === 0 && 'cameras',
  ].filter((x): x is string => Boolean(x));

  const report = {
    corridor,
    path,
    bounds,
    forecastPoint: { lat: fLat, lng: fLng },
    stations,
    coldest,
    lowestGrip: lowest && lowest.friction! < LOW_GRIP ? lowest : null,
    incidents,
    signs,
    alerts,
    cameras,
    unavailable,
  };
  return { ...report, status: corridorStatus(report) };
}
