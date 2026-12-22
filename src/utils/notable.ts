/**
 * Notable features: things that matter right now, whatever their layer's tier
 * (config/layerTiers.ts). A notable marker draws full size and on top at any
 * zoom. When its layer is off, the more serious ones are listed under "Right
 * now" (utils/rightNow.ts).
 *
 * Each rule returns a severity: 0 is not notable, 1 is worth lifting on the
 * map, 2 and up is worth telling someone who has the layer off, 4 is the worst.
 */
import type { RiverGauge } from '../services/riverApi';
import type { AirQualityMonitor } from '../services/airQualityApi';
import type { FireDanger, FireDangerArea } from '../services/fireDangerApi';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { PowerOutagesSnapshot } from '../services/powerOutageApi';
import type { TravelIncident } from '../services/travelApi';
import { floodSeverity, worstCategory } from './rivers';
import { isAirReadingStale } from './aqi';
import { isFireDangerStale } from './fireDanger';
import { outageCustomerSeverity } from './powerOutages';
import { getRoadRisk } from './roadWeather';
import { getObservationAge } from './observationAge';
import { SIGN_CHAINS, SIGN_CLOSED, SIGN_WINTER, signMessage } from './highwaySigns';
import { isFullClosure } from './seasonalRoads';

/** Worth telling someone who has the layer off */
export const RIGHT_NOW_SEVERITY = 2;

/** Action stage 1, minor 2, moderate 3, major 4: now or forecast */
export function riverSeverity(gauge: RiverGauge): number {
  return floodSeverity(worstCategory(gauge));
}

/** EPA categories: unhealthy for sensitive groups 1 … hazardous 4 */
export function airSeverity(monitor: AirQualityMonitor, now: Date = new Date()): number {
  if (isAirReadingStale(monitor.observedAt, now)) return 0;
  return Math.max(0, Math.min(4, monitor.category - 2));
}

/** NFDRS: high 1, very high 2, extreme 3; nothing once the rating is out of date */
export function fireSeverity(
  area: FireDangerArea,
  danger: Pick<FireDanger, 'updatedAt'>,
  now: Date = new Date(),
): number {
  if (area.rating === null || isFireDangerStale(danger.updatedAt, now)) return 0;
  return Math.max(0, area.rating - 2);
}

/** A measured hazard on the pavement (very poor grip, rain on frozen road) */
export function roadWeatherSeverity(station: RoadWeatherStation): number {
  if (getObservationAge(station.observedAt).isStale) return 0;
  return getRoadRisk(station) === 'hazard' ? 3 : 0;
}

/** Chain-up 3, a closure 2, a winter warning 1 */
export function signSeverity(sign: Pick<HighwaySign, 'pages'>): number {
  const text = signMessage(sign);
  if (SIGN_CHAINS.test(text)) return 3;
  if (SIGN_CLOSED.test(text)) return 2;
  return SIGN_WINTER.test(text) ? 1 : 0;
}

/** Flooding 3, a full closure or a collision 2; construction and lane work aren't notable */
export function incidentSeverity(incident: TravelIncident): number {
  if (incident.type === 'FLOODING') return 3;
  if (incident.type === 'ACCIDENT') return 2;
  if (incident.type === 'CLOSURE' && isFullClosure(incident)) return 2;
  return 0;
}

/** Statewide / worst-town power outage severity: 100+ surfaces in "Right now" */
export function outageSeverity(snapshot: PowerOutagesSnapshot | null | undefined): number {
  if (!snapshot) return 0;
  const worstTown = snapshot.towns.reduce((m, t) => Math.max(m, t.customersOut), 0);
  const byTotal =
    snapshot.summary.totalCustomersOut >= 250
      ? outageCustomerSeverity(snapshot.summary.totalCustomersOut)
      : 0;
  return Math.max(outageCustomerSeverity(worstTown), byTotal);
}
