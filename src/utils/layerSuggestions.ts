import type { LayerStyleKey } from '../config/layers';
import { isChipInSeason } from '../config/seasonalLayers';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { PlowTruck } from '../services/plowApi';
import type { AirQualityMonitor } from '../services/airQualityApi';
import type { FireDanger } from '../services/fireDangerApi';
import { airSeverity, fireSeverity, RIGHT_NOW_SEVERITY } from './notable';
import { getRoadRisk } from './roadWeather';
import { getObservationAge } from './observationAge';
import { minutesSinceReport, PLOW_QUIET_MINUTES, trailMiles } from './plows';

export type LayerSuggestions = Partial<Record<LayerStyleKey, string>>;

interface Conditions {
  roadWeather: readonly RoadWeatherStation[];
  plowTrucks: readonly PlowTruck[];
  airMonitors: readonly AirQualityMonitor[];
  fireDanger: FireDanger | null;
}

function vermontMonth(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric' }).format(
      now,
    ),
  );
}

/** Missing and future timestamps must not promote an off layer. */
function hasReported(timestamp: string | null | undefined, now: Date): boolean {
  return Boolean(timestamp && Date.parse(timestamp) <= now.getTime());
}

/** Suggestions are display-only; they never change layer visibility. */
export function suggestLayers(conditions: Conditions, now: Date = new Date()): LayerSuggestions {
  const suggestions: LayerSuggestions = {};
  const freshRoadWeather = conditions.roadWeather.filter(
    (s) => hasReported(s.observedAt, now) && !getObservationAge(s.observedAt, now).isStale,
  );
  const risks = freshRoadWeather.map(getRoadRisk);
  if (
    freshRoadWeather.some(
      (s) => /snow|slush/i.test(s.surface ?? '') || /snow|sleet/i.test(s.precip ?? ''),
    )
  ) {
    suggestions.plowTrucks = 'Snow or winter precipitation reported at road weather stations';
  }
  if (risks.includes('hazard')) suggestions.roadWeather = 'Slippery road conditions reported';
  else if (risks.includes('freezing')) suggestions.roadWeather = 'Freezing pavement reported';

  // The feed reports an hour of travel, not blade position. Ignore tiny GPS drift.
  if (
    conditions.plowTrucks.some(
      (t) =>
        hasReported(t.reportedAt, now) &&
        minutesSinceReport(t, now) <= PLOW_QUIET_MINUTES &&
        trailMiles(t.trail) >= 0.25,
    )
  ) {
    suggestions.plowTrucks = 'Recently reporting plows with travel in their last-hour trails';
  }

  if (
    conditions.airMonitors.some(
      (m) => hasReported(m.observedAt, now) && airSeverity(m, now) >= RIGHT_NOW_SEVERITY,
    )
  )
    suggestions.airQuality = 'Unhealthy air quality reported';

  const fire = conditions.fireDanger;
  if (
    fire &&
    isChipInSeason('fireDanger', vermontMonth(now)) &&
    hasReported(fire.updatedAt, now) &&
    fire.areas.some((a) => fireSeverity(a, fire, now) >= RIGHT_NOW_SEVERITY)
  ) {
    suggestions.fireDanger = 'Very high or extreme fire danger reported';
  }
  return suggestions;
}

/** Check for plows in winter, or when current road conditions warrant it. */
export function shouldLoadPlowSuggestions(now: Date, roadSuggestion?: string): boolean {
  return isChipInSeason('plowTrucks', vermontMonth(now)) || Boolean(roadSuggestion);
}
