/**
 * VTrans road weather stations (RWIS / ESS) from the NE Compass C2C portal (VTL-61).
 *
 * essData (~125 KB) lists ~77 Vaisala stations, about two thirds online.
 * Units follow NTCIP 1204: temperatures in tenths of °C, friction 0–1.
 * Wind is left out until its units are verified (see VTL-61).
 */
import {
  cachedLoader,
  compassBounds,
  decodeXml,
  fetchC2C,
  inCompassBounds,
  micro,
  tag,
  type CompassNetwork,
} from './c2c.js';

const TTL_MS = 5 * 60 * 1000;
/** Readings this far "ahead" of now mean the offset label is wrong. */
const FUTURE_SLACK_MS = 10 * 60 * 1000;

export interface RoadWeatherStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  roadway: string | null;
  direction: string | null;
  /** Free-text siting, e.g. "BERLIN .2 MILES SOUTH OF EXIT 7" */
  location: string | null;
  /** "Dry", "Wet", "Ice", … or null when unknown */
  surface: string | null;
  pavementTempC: number | null;
  airTempC: number | null;
  dewPointC: number | null;
  /** 0–1 grip coefficient */
  friction: number | null;
  /** "None", "Rain", "Snow", … or null when not reported */
  precip: string | null;
  /** ISO time of the reading (UTC), or null if unparseable */
  observedAt: string | null;
}

/** Tenths of °C → °C, rejecting sensor junk. */
function tenthsC(value: string | null): number | null {
  if (value === null || !/^-?\d+$/.test(value)) return null;
  const c = Number(value) / 10;
  return c >= -60 && c <= 80 ? c : null;
}

function fraction(value: string | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

/** "Unknown", "N/A" and empty values carry no information. */
function known(value: string | null): string | null {
  return value && !/^(unknown|n\/a)$/i.test(value) ? value : null;
}

/**
 * The feed currently labels UTC clock times as -04:00 ("19:00-04:00" at 19:00 UTC).
 * Trust the stated offset unless that puts the reading in the future; then the
 * clock digits are UTC. This keeps working if VTrans fixes the label.
 */
export function parseEssTime(value: string | null, now: number = Date.now()): string | null {
  const m = value
    ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})?$/.exec(value)
    : null;
  if (!m || !value) return null;
  const [, y, mo, d, h, mi, s, offset] = m;
  const digitsAsUtc = Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!);
  // No offset: UTC, not the server's local zone (which Date.parse would use)
  const stated = offset ? Date.parse(value) : digitsAsUtc;
  if (Number.isNaN(digitsAsUtc)) return null;
  const at = !Number.isNaN(stated) && stated <= now + FUTURE_SLACK_MS ? stated : digitsAsUtc;
  return new Date(at).toISOString();
}

/** Only trust explicit UTC NH timestamps until the feed's offset convention is verified. */
export function parseNhEssTime(value: string | null, now: number = Date.now()): string | null {
  if (!value || !value.endsWith('Z')) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) && at <= now + FUTURE_SLACK_MS ? new Date(at).toISOString() : null;
}

export function parseEssData(
  xml: string,
  now: number = Date.now(),
  network: CompassNetwork = 'Vermont',
): RoadWeatherStation[] {
  compassBounds(network);
  const stations: RoadWeatherStation[] = [];
  for (const m of xml.matchAll(/<ess id="([^"]+)"[^>]*>([\s\S]*?)<\/ess>/g)) {
    const [, rawId, body] = m;
    if (!rawId || body === undefined) continue;
    // Offline stations repeat months-old readings
    if (tag(body, 'status') !== 'Device Online') continue;
    // County/area summaries (roadway "nowhere", no sensors, friction 0) are
    // not stations: drawn as points they show "–" and "very poor grip"
    if (tag(body, 'type') === 'VirtualRwis') continue;
    const lat = micro(tag(body, 'lat'));
    const lng = micro(tag(body, 'lon'));
    if (lat === null || lng === null || !inCompassBounds(lat, lng, network)) continue;
    stations.push({
      id: decodeXml(rawId),
      name: tag(body, 'name') ?? decodeXml(rawId),
      lat,
      lng,
      roadway: tag(body, 'roadway'),
      direction: tag(body, 'direction'),
      location: tag(body, 'locationDescription')?.replace(/\s+/g, ' ') || null,
      surface: known(tag(body, 'roadSurfaceCond')),
      pavementTempC: tenthsC(tag(body, 'pavementTemp')),
      airTempC: tenthsC(tag(body, 'airTemp')),
      dewPointC: tenthsC(tag(body, 'dewPoint')),
      friction: fraction(tag(body, 'surfaceFriction')),
      precip: known(tag(body, 'precipType')),
      observedAt:
        network === 'Vermont'
          ? parseEssTime(tag(body, 'timestamp'), now)
          : parseNhEssTime(tag(body, 'timestamp'), now),
    });
  }
  return stations;
}

export function createRoadWeatherService(userAgent: string, network: CompassNetwork = 'Vermont') {
  compassBounds(network);
  const stations = cachedLoader(
    TTL_MS,
    async () => parseEssData(await fetchC2C('essData', userAgent, network), Date.now(), network),
    network === 'Vermont',
  );
  return {
    getStations: () => stations.get(),
    /** For tests. */
    reset: () => stations.reset(),
  };
}
