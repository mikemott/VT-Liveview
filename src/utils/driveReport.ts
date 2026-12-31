/**
 * Geometry-based live conditions along a point-to-point driving route ("Check a drive").
 *
 * Unlike static corridors (which match a single highway name within a 5-mile
 * town-to-town band), a drive route has an actual road polyline from TomTom.
 * Everything is matched tightly to that polyline (~1.5 miles) and ordered from
 * start to finish, plus checked against closed seasonal notches/gaps.
 */
import { SEASONAL_ROADS, type SeasonalRoad } from '../data/seasonalRoads';
import { LIVEVIEW_STATE } from './constants';
import type { AlertFeature } from '../types/detailPanel';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { TrafficCamera } from '../services/cameraApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { TravelIncident } from '../services/travelApi';
import type { PlowTruck } from '../services/plowApi';
import type { DriveRoute } from '../services/routeApi';
import { groupCameraSites } from './cameraSites';
import {
  dedupeIncidents,
  projectOntoPath,
  type CorridorCamera,
  type CorridorStatus,
  type LatLng,
} from './corridors';
import { pointInGeometry } from './geo';
import { describeRoadRisk, getRoadRisk } from './roadWeather';
import {
  closurePoints,
  distanceToLinesMeters,
  getSeasonalStatuses,
  isFullClosure,
  type RoadStatus,
} from './seasonalRoads';
import { routeSignRisk, signMessage } from './highwaySigns';

/** Match sensors, cameras, incidents, signs and plows within 1.5 mi of the driving polyline */
export const DRIVE_BUFFER_MI = 1.5;
/** Cameras shown along a drive, spread in driving order */
export const MAX_DRIVE_CAMERAS = 5;
/** Distance (m) within which a route polyline is considered to cross a seasonal road */
export const SEASONAL_CROSSING_METERS = 300;
/** Lowest grip worth naming in the card */
const LOW_GRIP = 0.5;
/** Traffic delay (seconds) worth mentioning as a caution reason */
const NOTABLE_TRAFFIC_DELAY_SEC = 300; // 5 minutes

export interface DriveSources {
  alerts: readonly AlertFeature[];
  roadWeather: readonly RoadWeatherStation[];
  cameras: readonly TrafficCamera[];
  signs: readonly HighwaySign[];
  incidents: readonly TravelIncident[];
  plows: readonly PlowTruck[];
}

export interface DriveSeasonalWarning {
  road: SeasonalRoad;
  status: RoadStatus;
}

export interface DriveReport {
  route: DriveRoute;
  /** [[west, south], [east, north]] with a margin, for fitting the map */
  bounds: [[number, number], [number, number]];
  /** Midpoint along the route, for the winter outlook */
  forecastPoint: { lat: number; lng: number };
  /** In driving order from start to finish */
  stations: RoadWeatherStation[];
  coldest: RoadWeatherStation | null;
  lowestGrip: RoadWeatherStation | null;
  incidents: TravelIncident[];
  signs: HighwaySign[];
  alerts: AlertFeature[];
  plows: PlowTruck[];
  seasonalWarnings: DriveSeasonalWarning[];
  /** A small, evenly spaced preview for the report. */
  cameras: CorridorCamera[];
  /** All online camera sites in route order, for the on-demand viewer. */
  allCameras: CorridorCamera[];
  unavailable: string[];
  status: CorridorStatus;
}

function nearRoute<T>(items: readonly T[], at: (item: T) => LatLng, path: readonly LatLng[]): T[] {
  return items
    .map((item) => ({ item, ...projectOntoPath(at(item), path) }))
    .filter((x) => x.distanceMi <= DRIVE_BUFFER_MI)
    .sort((a, b) => a.alongMi - b.alongMi)
    .map((x) => x.item);
}

/** Pick evenly spaced items so cameras span the entire drive instead of clustering. */
function spread<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from(
    { length: max },
    (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))]!,
  );
}

/** Sample points along the route (always including start & end) for polygon checks. */
function samplePolyline(path: readonly LatLng[], maxSamples = 25): LatLng[] {
  if (path.length <= maxSamples) return [...path];
  return spread([...path], maxSamples);
}

export function routeBounds(points: readonly LatLng[]): [[number, number], [number, number]] {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const margin = 0.03;
  return [
    [minLng - margin, minLat - margin],
    [maxLng + margin, maxLat + margin],
  ];
}

/** Format driving duration in seconds as "48 min" or "1 hr 15 min". */
export function formatDuration(seconds: number): string {
  const totalMin = Math.max(1, Math.round(seconds / 60));
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}

/** Format distance in miles as "36.3 mi" or "120 mi". */
export function formatDistance(miles: number): string {
  if (miles >= 100) return `${Math.round(miles)} mi`;
  return `${miles.toFixed(1)} mi`;
}

export function buildDriveReport(
  route: DriveRoute,
  src: DriveSources,
  now: Date = new Date(),
): DriveReport {
  const path = route.points;
  const bounds = routeBounds(path);
  const mid = path[Math.floor(path.length / 2)] ?? path[0] ?? [44.26, -72.58];
  const forecastPoint = { lat: mid[0], lng: mid[1] };

  const stations = nearRoute(src.roadWeather, (s) => [s.lat, s.lng], path);
  const coldest = stations
    .filter((s) => s.pavementTempC !== null)
    .reduce<RoadWeatherStation | null>(
      (min, s) => (!min || s.pavementTempC! < min.pavementTempC! ? s : min),
      null,
    );
  const lowest = stations
    .filter((s) => s.friction !== null && s.friction > 0)
    .reduce<RoadWeatherStation | null>(
      (min, s) => (!min || s.friction! < min.friction! ? s : min),
      null,
    );

  const incidents = dedupeIncidents(
    nearRoute(
      src.incidents.filter(
        (i) =>
          Number.isFinite(i.location?.lat) &&
          Number.isFinite(i.location?.lng) &&
          !(i.location.lat === 0 && i.location.lng === 0),
      ),
      (i) => [i.location.lat, i.location.lng],
      path,
    ),
  );

  const signs = nearRoute(src.signs, (s) => [s.lat, s.lng], path);
  const plows = nearRoute(src.plows, (p) => [p.lat, p.lng], path);

  const samples = samplePolyline(path, 25);
  const alerts = src.alerts.filter((a) =>
    samples.some(([lat, lng]) => pointInGeometry([lng, lat], a.geometry)),
  );

  // Check if the route passes over any closed or closing-soon seasonal notch/gap
  const seasonalStatuses = getSeasonalStatuses(closurePoints(src.incidents), now);
  const seasonalWarnings: DriveSeasonalWarning[] = [];
  for (const road of LIVEVIEW_STATE === 'NH' ? [] : SEASONAL_ROADS) {
    const status = seasonalStatuses.get(road.id);
    if (!status || status.status === 'open') continue;
    const touches = path.some(
      ([lat, lng]) => distanceToLinesMeters(lat, lng, road.lines) <= SEASONAL_CROSSING_METERS,
    );
    if (touches) {
      seasonalWarnings.push({ road, status });
    }
  }

  const sites = groupCameraSites(src.cameras)
    .filter((site) => site.primary.online)
    .map((site) => ({ camera: site.primary, views: site.views.length > 1 ? site.views : [] }));
  const allCameras = nearRoute(sites, (s) => [s.camera.lat, s.camera.lng], path);
  const cameras = spread(allCameras, MAX_DRIVE_CAMERAS);

  const unavailable = [
    src.roadWeather.length === 0 && 'road temperatures',
    src.cameras.length === 0 && 'cameras',
    LIVEVIEW_STATE === 'NH' && 'verification of complete incident and alert coverage',
  ].filter((x): x is string => Boolean(x));

  const status = driveStatus({
    route,
    stations,
    incidents,
    signs,
    alerts,
    seasonalWarnings,
  });

  return {
    route,
    bounds,
    forecastPoint,
    stations,
    coldest,
    lowestGrip: lowest && lowest.friction! < LOW_GRIP ? lowest : null,
    incidents,
    signs,
    alerts,
    plows,
    seasonalWarnings,
    cameras,
    allCameras,
    unavailable,
    status,
  };
}

function driveStatus(r: {
  route: DriveRoute;
  stations: readonly RoadWeatherStation[];
  incidents: readonly TravelIncident[];
  signs: readonly HighwaySign[];
  alerts: readonly AlertFeature[];
  seasonalWarnings: readonly DriveSeasonalWarning[];
}): CorridorStatus {
  const bad: string[] = [];
  const caution: string[] = [];
  let routine = 0;

  for (const w of r.seasonalWarnings) {
    if (w.status.status === 'closed511' || w.status.status === 'seasonal') {
      bad.push(`Route crosses ${w.road.name}: ${w.status.label}`);
    } else {
      caution.push(`Route crosses ${w.road.name}: ${w.status.label}`);
    }
  }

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

  const routeSigns = r.signs.map((sign) => ({
    text: signMessage(sign),
    risk: routeSignRisk(sign),
  }));
  for (const { text, risk } of routeSigns) {
    if (risk === 'bad') bad.push(`Highway message: ${text}`);
  }

  const areaAlerts: string[] = [];
  for (const a of r.alerts) {
    const severe = a.properties.severity === 'Extreme' || a.properties.severity === 'Severe';
    (severe ? bad : areaAlerts).push(a.properties.event);
  }

  for (const { text, risk } of routeSigns) {
    if (risk === 'warn') caution.push(`Highway message: ${text}`);
  }

  const freezing = r.stations.filter((s) => getRoadRisk(s) === 'freezing').length;
  if (freezing) {
    caution.push(
      `Pavement at or below freezing at ${freezing} of ${r.stations.length} station${
        r.stations.length === 1 ? '' : 's'
      }`,
    );
  }

  if (r.route.trafficDelaySec >= NOTABLE_TRAFFIC_DELAY_SEC) {
    const delayMin = Math.round(r.route.trafficDelaySec / 60);
    caution.push(`+${delayMin} min traffic delay reported along this route`);
  }

  caution.push(...areaAlerts);

  const all = [...new Set([...bad, ...caution])];
  const routineLine = routine
    ? `${routine} construction or lane-closure report${routine === 1 ? '' : 's'}`
    : null;

  if (all.length === 0) {
    return {
      tone: 'ok',
      headline:
        LIVEVIEW_STATE === 'NH'
          ? 'No problems in the available reports'
          : 'No problems reported right now',
      reasons: routineLine ? [routineLine] : [],
    };
  }
  return {
    tone: bad.length ? 'bad' : 'warn',
    headline: all[0]!,
    reasons: [...all.slice(1), ...(routineLine ? [routineLine] : [])],
  };
}
