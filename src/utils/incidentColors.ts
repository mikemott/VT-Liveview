/**
 * Color scheme for travel incidents
 * Categorical colors for different incident types
 */

import type {
  IncidentType,
  IncidentSeverity,
  IncidentColor,
  IncidentColorMap,
  Incident,
} from '@/types';
import { LAYER_STYLES } from '../config/layers';
import { isFullClosure, type ClosureCandidate } from './seasonalRoads';

/** Color configuration for each incident type, from the layer registry (VTL-64) */
const incidentColor = (type: IncidentType, name: string): IncidentColor => ({
  primary: LAYER_STYLES[type].color,
  background: `${LAYER_STYLES[type].color}20`,
  name,
});

export const INCIDENT_COLORS: IncidentColorMap = {
  ACCIDENT: incidentColor('ACCIDENT', 'violet'),
  CONSTRUCTION: incidentColor('CONSTRUCTION', 'orange'),
  CLOSURE: incidentColor('CLOSURE', 'red'),
  FLOODING: incidentColor('FLOODING', 'teal'),
  HAZARD: incidentColor('HAZARD', 'amber'),
};

/**
 * Get color configuration for an incident type
 * @param type - Incident type (ACCIDENT, CONSTRUCTION, etc.)
 * @returns Color object with primary and background colors
 */
export function getIncidentColor(type: IncidentType): IncidentColor {
  return INCIDENT_COLORS[type] ?? INCIDENT_COLORS.HAZARD;
}

/**
 * Get severity level for zoom-based filtering
 * @param incident - Incident object with type property
 * @returns Severity level: CRITICAL, MAJOR, MODERATE, or MINOR
 */
export function getIncidentSeverity(incident: Pick<Incident, 'type'>): IncidentSeverity {
  // Road closures are always critical
  if (incident.type === 'CLOSURE') {
    return 'CRITICAL';
  }

  // Accidents are major
  if (incident.type === 'ACCIDENT') {
    return 'MAJOR';
  }

  // Flooding is major
  if (incident.type === 'FLOODING') {
    return 'MAJOR';
  }

  // Construction is moderate
  if (incident.type === 'CONSTRUCTION') {
    return 'MODERATE';
  }

  // Everything else is minor
  return 'MINOR';
}

/** From this zoom (a region) hazards and partial closures join in */
export const REPORTS_REGIONAL_ZOOM = 8;
/** From this zoom (a few towns) every report shows, routine work included */
export const REPORTS_ALL_ZOOM = 10;

type ReportFields = Pick<Incident, 'type'> &
  Partial<Pick<ClosureCandidate, 'title' | 'description' | 'affectedLanes'>>;

/**
 * Road reports by zoom. There are no type filters: the map shows more as you
 * zoom in.
 * - Statewide: collisions, flooding and full road closures
 * - Regional (zoom 8+): plus hazards and partial closures (a lane, a ramp, bridge work)
 * - Zoomed in (zoom 10+): everything, routine construction included
 */
export function shouldShowIncident(incident: ReportFields, zoom: number): boolean {
  if (zoom >= REPORTS_ALL_ZOOM) return true;
  const { type } = incident;
  if (type === 'ACCIDENT' || type === 'FLOODING') return true;
  if (type === 'CLOSURE') {
    const full = isFullClosure({
      type,
      title: incident.title ?? '',
      description: incident.description ?? '',
      affectedLanes: incident.affectedLanes ?? null,
    });
    return full || zoom >= REPORTS_REGIONAL_ZOOM;
  }
  if (type === 'HAZARD') return zoom >= REPORTS_REGIONAL_ZOOM;
  return false;
}
