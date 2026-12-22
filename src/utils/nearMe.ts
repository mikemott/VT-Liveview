/**
 * "Conditions near me": what matters on the roads around one point, from the
 * layer data the map already has. The weather itself comes from the forecast
 * and observation queries in the card.
 */
import { CORRIDORS, type Corridor } from '../data/corridors';
import type { AlertFeature, LocationPowerInfo } from '../types/detailPanel';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { TravelIncident } from '../services/travelApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { PlowTruck } from '../services/plowApi';
import type { PowerOutagesSnapshot } from '../services/powerOutageApi';
import {
  buildCorridorReport,
  corridorPath,
  projectOntoPath,
  type CorridorReport,
  type CorridorSources,
} from './corridors';
import { distanceMiles, nearestTown, pointInGeometry, type NearestTown } from './geo';
import { buildLocationPower } from './locationContext';
import { signMessage } from './highwaySigns';
import { minutesSinceReport, PLOW_QUIET_MINUTES } from './plows';
import { isFullClosure } from './seasonalRoads';

/** A road page counts as "yours" within this distance */
export const NEAR_ROAD_MI = 8;
/** Road temperatures farther than this don't describe your roads */
export const NEAR_STATION_MI = 15;
/** Crashes, closures and hazards worth knowing about */
export const NEAR_INCIDENT_MI = 10;
/** Roadwork only matters when it's close */
export const NEAR_ROADWORK_MI = 3;
export const NEAR_SIGN_MI = 10;
export const NEAR_PLOW_MI = 10;

export interface Near<T> {
  item: T;
  distanceMi: number;
}

export interface NearMeContext {
  town: NearestTown | null;
  /** Alerts whose area covers the point */
  alerts: AlertFeature[];
  /** Road pages nearby, nearest first, with their status */
  roads: Near<CorridorReport>[];
  /** Nearest road weather station with a pavement reading */
  station: Near<RoadWeatherStation> | null;
  /** Crashes, closures, hazards and flooding nearby, plus roadwork close by */
  incidents: Near<TravelIncident>[];
  /** Highway message signs nearby, nearest first */
  signs: Near<HighwaySign>[];
  /** Plows that reported in the last few minutes, nearby */
  plows: Near<PlowTruck>[];
  /** Serving electric utility and any active power outages here */
  power?: LocationPowerInfo | null | undefined;
}

export interface NearMeSources extends CorridorSources {
  plows: readonly PlowTruck[];
  powerOutages?: PowerOutagesSnapshot | null | undefined;
}

function nearby<T>(
  items: readonly T[],
  at: (item: T) => { lat: number; lng: number } | null,
  lat: number,
  lng: number,
  maxMi: number,
): Near<T>[] {
  return items
    .map((item) => {
      const p = at(item);
      return p ? { item, distanceMi: distanceMiles(lat, lng, p.lat, p.lng) } : null;
    })
    .filter((n): n is Near<T> => n !== null && n.distanceMi <= maxMi)
    .sort((a, b) => a.distanceMi - b.distanceMi);
}

const located = (i: TravelIncident): { lat: number; lng: number } | null =>
  i.location?.lat && i.location?.lng ? i.location : null;

export function buildNearMe(
  lat: number,
  lng: number,
  src: NearMeSources,
  now: Date = new Date(),
): NearMeContext {
  const roads = CORRIDORS.map((c: Corridor) => ({
    c,
    d: projectOntoPath([lat, lng], corridorPath(c)).distanceMi,
  }))
    .filter(({ d }) => d <= NEAR_ROAD_MI)
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map(({ c, d }) => ({ item: buildCorridorReport(c, src), distanceMi: d }));

  const station =
    nearby(
      src.roadWeather.filter((s) => s.pavementTempC !== null),
      (s) => s,
      lat,
      lng,
      NEAR_STATION_MI,
    )[0] ?? null;

  const serious = (i: TravelIncident): boolean =>
    i.type === 'ACCIDENT' ||
    i.type === 'CLOSURE' ||
    i.type === 'FLOODING' ||
    i.type === 'HAZARD' ||
    isFullClosure(i);
  const incidents = [
    ...nearby(src.incidents.filter(serious), located, lat, lng, NEAR_INCIDENT_MI),
    ...nearby(
      src.incidents.filter((i) => !serious(i)),
      located,
      lat,
      lng,
      NEAR_ROADWORK_MI,
    ),
  ].slice(0, 5);

  const signs = nearby(
    src.signs.filter((s) => signMessage(s).trim() !== ''),
    (s) => s,
    lat,
    lng,
    NEAR_SIGN_MI,
  ).slice(0, 3);

  const plows = nearby(
    src.plows.filter((t) => minutesSinceReport(t, now) <= PLOW_QUIET_MINUTES),
    (t) => t,
    lat,
    lng,
    NEAR_PLOW_MI,
  );

  const power = buildLocationPower(lat, lng, src.powerOutages);

  return {
    town: nearestTown(lat, lng),
    alerts: src.alerts.filter((a) => pointInGeometry([lng, lat], a.geometry)),
    roads,
    station,
    incidents,
    signs,
    plows,
    ...(power ? { power } : {}),
  };
}
