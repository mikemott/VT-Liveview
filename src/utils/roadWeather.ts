/**
 * How to present a road weather station's reading (VTL-61).
 */
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import { vermontDateKey } from './seasonalRoads';
import { cToF } from './temperature';

export type RoadRisk = 'hazard' | 'freezing' | 'nearFreezing' | 'ok' | 'unknown';

/** Reported surfaces that mean slippery right now */
const SLIPPERY_SURFACE = /ice|icy|snow|frost|slush/i;

export { cToF } from './temperature';

/** Main number on the marker: pavement temperature, else air temperature. */
export function headlineTempF(
  s: Pick<RoadWeatherStation, 'pavementTempC' | 'airTempC'>,
): { value: number; kind: 'pavement' | 'air' } | null {
  if (s.pavementTempC !== null) return { value: cToF(s.pavementTempC), kind: 'pavement' };
  if (s.airTempC !== null) return { value: cToF(s.airTempC), kind: 'air' };
  return null;
}

/**
 * Measured grip below this is a hazard even when the surface is "Unknown"
 * (most stations report that). Matches "very poor grip" in describeFriction.
 * In snow many sensors sit at 0.37–0.38, so a higher cutoff would flag
 * nearly every station during any storm.
 */
const HAZARD_FRICTION = 0.3;

type RiskInput = Pick<RoadWeatherStation, 'surface' | 'pavementTempC'> &
  Partial<Pick<RoadWeatherStation, 'friction' | 'precip'>>;

type HazardReason = 'surface' | 'grip' | 'rainOnFrozen';

function hazardReason(s: RiskInput): HazardReason | null {
  if (s.surface && SLIPPERY_SURFACE.test(s.surface)) return 'surface';
  // 0 is how sensorless records report friction, not a real reading
  if (s.friction != null && s.friction > 0 && s.friction < HAZARD_FRICTION) return 'grip';
  if (s.precip && /rain/i.test(s.precip) && s.pavementTempC !== null && s.pavementTempC <= 0) {
    return 'rainOnFrozen';
  }
  return null;
}

export function getRoadRisk(s: RiskInput): RoadRisk {
  if (hazardReason(s)) return 'hazard';
  if (s.pavementTempC === null) return s.surface ? 'ok' : 'unknown';
  const f = cToF(s.pavementTempC);
  if (f <= 32) return 'freezing';
  if (f <= 36) return 'nearFreezing';
  return 'ok';
}

export const ROAD_RISK_LABELS: Record<RoadRisk, string> = {
  hazard: 'Slippery surface reported',
  freezing: 'Pavement at or below freezing',
  nearFreezing: 'Pavement near freezing',
  ok: 'Above freezing',
  unknown: 'No pavement reading',
};

const HAZARD_LABELS: Record<HazardReason, string> = {
  surface: ROAD_RISK_LABELS.hazard,
  grip: 'Very poor grip measured',
  rainOnFrozen: 'Rain on frozen pavement',
};

/** Words for a station's risk, naming why it is a hazard. */
export function describeRoadRisk(s: RiskInput): string {
  const reason = hazardReason(s);
  return reason ? HAZARD_LABELS[reason] : ROAD_RISK_LABELS[getRoadRisk(s)];
}

/** Grip coefficient in words (Vaisala-style scale). */
export function describeFriction(friction: number): string {
  if (friction >= 0.7) return 'good grip';
  if (friction >= 0.5) return 'fair grip';
  if (friction >= 0.3) return 'poor grip';
  return 'very poor grip';
}

/** Winter driving season (November–March, Vermont date): layer on by default. */
export function isRoadWeatherSeason(now: Date = new Date()): boolean {
  const key = vermontDateKey(now);
  return key >= '11-01' || key <= '03-31';
}
