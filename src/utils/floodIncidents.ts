/**
 * A river gauge at minor flood stage or above, as a travel incident. Kept out
 * of services/ so the search pages (functions/) can use it: services read
 * import.meta.env, which Cloudflare's runtime doesn't have.
 */
import type { FloodCategory, RiverGauge } from '../services/riverApi';
import type { FloodIncident } from '../services/travelApi';

/** Observed flood categories that count as flooding, with their labels */
const FLOODING: Partial<Record<FloodCategory, string>> = {
  minor: 'Minor flooding',
  moderate: 'Moderate flooding',
  major: 'Major flooding',
};

export function toFloodIncident(gauge: RiverGauge): FloodIncident | null {
  const label = FLOODING[gauge.category];
  if (!label || !gauge.observedAt) return null;
  const stage = gauge.stageFt === null ? '' : ` · ${gauge.stageFt.toFixed(1)} ft`;
  return {
    id: `flood-${gauge.id}`,
    type: 'FLOODING',
    title: `${label} at ${gauge.name}`,
    description: `${label}${stage}`,
    location: { lat: gauge.lat, lng: gauge.lng },
    geometry: null,
    severity: 'MAJOR',
    startTime: gauge.observedAt,
    source: 'NWS river gauges',
    roadName: gauge.name,
  };
}
