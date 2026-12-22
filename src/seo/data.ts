/**
 * Live data for the search pages, read from the backend the map uses. Runs
 * in Cloudflare's runtime: no import.meta.env, no DOMParser, so it imports
 * only types from services/ and parsing that works anywhere.
 */
import type { CorridorSources } from '../utils/corridors';
import type { AlertFeature } from '../types/detailPanel';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { TrafficCamera } from '../services/cameraApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { RiverGauge } from '../services/riverApi';
import type { TravelIncident } from '../services/travelApi';
import type { VT511ParsedIncident } from '../services/vt511Api';
import type {
  CurrentWeatherData,
  MergedAlertData,
  WinterOutlookData,
} from '../services/graphqlClient';
import type { PlowTruck } from '../services/plowApi';
import type { SkiResort } from '../services/skiApi';
import type { CreemeeStand } from '../services/creemeeApi';
import { toFloodIncident } from '../utils/floodIncidents';

export const DEFAULT_API = 'https://vt-liveview-api.fly.dev';
/** 9s covers slow VTrans RWIS/camera upstream refreshes while staying well under Cloudflare's limit */
const TIMEOUT_MS = 9000;
const RETRY_TIMEOUT_MS = 5000;
/** Seconds the edge keeps a backend response, so page views don't each hit Fly */
const EDGE_CACHE_S = 180;

class HttpStatusError extends Error {
  status: number;
  constructor(url: string, status: number) {
    super(`${url}: HTTP ${status}`);
    this.status = status;
  }
}

async function fetchJsonOnce<T>(url: string, timeoutMs: number, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    cf: { cacheTtl: EDGE_CACHE_S, cacheEverything: true },
  } as RequestInit);
  if (!res.ok) throw new HttpStatusError(url, res.status);
  return (await res.json()) as T;
}

/**
 * Fetch JSON with one quick retry on transient network/timeout/5xx errors, so
 * a momentary cold VTrans RWIS or Fly refresh doesn't degrade an SSR page while
 * the client map succeeds.
 */
async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  try {
    return await fetchJsonOnce<T>(url, TIMEOUT_MS, init);
  } catch (err) {
    if (err instanceof HttpStatusError && err.status >= 400 && err.status < 500) throw err;
    return await fetchJsonOnce<T>(url, RETRY_TIMEOUT_MS, init);
  }
}

/**
 * GraphQL over GET, so the edge can cache it like the REST calls (Cloudflare
 * caches GET only). The header satisfies Apollo's CSRF check for GET.
 */
async function graphql<T>(
  api: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const params = new URLSearchParams({ query: query.replace(/\s+/g, ' ').trim() });
  if (Object.keys(variables).length) params.set('variables', JSON.stringify(variables));
  const body = await getJson<{ data?: T }>(`${api}/graphql?${params.toString()}`, {
    headers: { 'apollo-require-preflight': 'true' },
  });
  if (!body.data) throw new Error('GraphQL returned no data');
  return body.data;
}

const ALERTS = `query SeoAlerts { mergedAlerts(state: "VT") { id event headline severity certainty urgency
  description instruction areaDesc effective expires geometry { type coordinates } } }`;

function toAlertFeature(a: MergedAlertData): AlertFeature {
  return {
    type: 'Feature',
    properties: {
      id: a.id,
      event: a.event,
      headline: a.headline,
      severity: a.severity,
      certainty: a.certainty,
      urgency: a.urgency,
      areaDesc: a.areaDesc,
      description: a.description,
      instruction: a.instruction,
      effective: a.effective,
      expires: a.expires,
    },
    geometry: a.geometry,
  };
}

export interface RoadData {
  sources: CorridorSources;
  /** Feeds that failed, in words for the page ("VT 511 reports") */
  unavailable: string[];
  fetchedAt: Date;
}

export async function loadRoadData(api: string = DEFAULT_API): Promise<RoadData> {
  const [roadWeather, cameras, signs, events, rivers, alerts] = await Promise.allSettled([
    getJson<{ stations?: RoadWeatherStation[] }>(`${api}/api/road-weather`),
    getJson<{ cameras?: TrafficCamera[] }>(`${api}/api/cameras`),
    getJson<{ signs?: HighwaySign[] }>(`${api}/api/highway-signs`),
    getJson<{ events?: VT511ParsedIncident[]; unavailable?: string[] }>(`${api}/api/vt511/events`),
    getJson<{ gauges?: RiverGauge[] }>(`${api}/api/rivers`),
    graphql<{ mergedAlerts: MergedAlertData[] }>(api, ALERTS),
  ]);
  const ok = <T>(r: PromiseSettledResult<T>): T | null =>
    r.status === 'fulfilled' ? r.value : null;

  const unavailable: string[] = [];
  if (!ok(roadWeather)) unavailable.push('road temperatures');
  if (!ok(cameras)) unavailable.push('cameras');
  if (!ok(signs)) unavailable.push('highway messages');
  if (!ok(events)) unavailable.push('VT 511 reports');
  else unavailable.push(...(ok(events)?.unavailable ?? []));
  if (!ok(rivers)) unavailable.push('river flooding');
  if (!ok(alerts)) unavailable.push('weather alerts');

  const floods = (ok(rivers)?.gauges ?? [])
    .map(toFloodIncident)
    .filter((f): f is NonNullable<typeof f> => f !== null);
  const incidents: TravelIncident[] = [...(ok(events)?.events ?? []), ...floods];

  return {
    sources: {
      roadWeather: ok(roadWeather)?.stations ?? [],
      cameras: ok(cameras)?.cameras ?? [],
      signs: ok(signs)?.signs ?? [],
      incidents,
      alerts: (ok(alerts)?.mergedAlerts ?? []).map(toAlertFeature),
    },
    unavailable,
    fetchedAt: new Date(),
  };
}

export interface ForecastPeriod {
  name: string;
  temperature: number;
  temperatureUnit: string;
  shortForecast: string;
  detailedForecast: string;
  windSpeed: string | null;
  windDirection: string | null;
}

/** The next few NWS forecast periods for a point, or [] if the forecast is down */
export async function loadForecast(
  lat: number,
  lng: number,
  api: string = DEFAULT_API,
  periods = 3,
): Promise<ForecastPeriod[]> {
  try {
    const data = await graphql<{ forecast: ForecastPeriod[] | null }>(
      api,
      `
        query SeoForecast($lat: Float!, $lon: Float!) {
          forecast(lat: $lat, lon: $lon) {
            name
            temperature
            temperatureUnit
            shortForecast
            detailedForecast
            windSpeed
            windDirection
          }
        }
      `,
      { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lng * 1e4) / 1e4 },
    );
    return (data.forecast ?? []).slice(0, periods);
  } catch {
    return [];
  }
}

/** VT 511 reports alone (seasonal road pages), or null if 511 is down */
export async function loadVt511Events(
  api: string = DEFAULT_API,
): Promise<VT511ParsedIncident[] | null> {
  try {
    const body = await getJson<{ events?: VT511ParsedIncident[] }>(`${api}/api/vt511/events`);
    return body.events ?? [];
  } catch {
    return null;
  }
}

/** VTrans plow trucks, or null if the feed is down */
export async function loadPlowTrucks(api: string = DEFAULT_API): Promise<PlowTruck[] | null> {
  try {
    const body = await getJson<{ trucks?: PlowTruck[] }>(`${api}/api/plow-trucks`);
    return body.trucks ?? [];
  } catch {
    return null;
  }
}

const SKI = `query SeoSkiResorts { skiResorts { id name latitude longitude snowfall24hr
  snowfallCumulative lastSnowfall liftsOpen liftsTotal trailsOpen trailsTotal tempCurrent
  tempHigh tempLow baseDepth lastUpdated status color logoUrl } }`;

/** Ski conditions from skivermont.com via the backend, or null if they're down */
export async function loadSkiResorts(api: string = DEFAULT_API): Promise<SkiResort[] | null> {
  try {
    return (await graphql<{ skiResorts: SkiResort[] }>(api, SKI)).skiResorts;
  } catch {
    return null;
  }
}

const CREEMEES = `query SeoCreemees { creemeeStands { id name town latitude longitude
  description specialties featured } }`;

/** The curated creemee stand list, or null if the backend is down */
export async function loadCreemeeStands(api: string = DEFAULT_API): Promise<CreemeeStand[] | null> {
  try {
    return (await graphql<{ creemeeStands: CreemeeStand[] }>(api, CREEMEES)).creemeeStands;
  } catch {
    return null;
  }
}

/** All VTrans traffic cameras, or null if the feed is down */
export async function loadCameras(api: string = DEFAULT_API): Promise<TrafficCamera[] | null> {
  try {
    const body = await getJson<{ cameras?: TrafficCamera[] }>(`${api}/api/cameras`);
    return body.cameras ?? [];
  } catch {
    return null;
  }
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Latest NWS observation near a point, or null */
export async function loadCurrentWeather(
  lat: number,
  lng: number,
  api: string = DEFAULT_API,
): Promise<CurrentWeatherData | null> {
  try {
    const data = await graphql<{ currentWeather: CurrentWeatherData | null }>(
      api,
      `
        query SeoCurrent($lat: Float!, $lon: Float!) {
          currentWeather(lat: $lat, lon: $lon) {
            temperature
            temperatureUnit
            description
            windSpeed
            windDirection
            humidity
            timestamp
            stationName
            icon
          }
        }
      `,
      { lat: round4(lat), lon: round4(lng) },
    );
    return data.currentWeather;
  } catch {
    return null;
  }
}

/** Snow, ice, wind chill and gusts expected over the next day, or null */
export async function loadWinterOutlook(
  lat: number,
  lng: number,
  api: string = DEFAULT_API,
): Promise<WinterOutlookData | null> {
  try {
    const data = await graphql<{ winterOutlook: WinterOutlookData }>(
      api,
      `
        query SeoWinter($lat: Float!, $lon: Float!) {
          winterOutlook(lat: $lat, lon: $lon) {
            hours
            snowIn
            iceIn
            snowStart
            snowEnd
            heaviestStart
            heaviestEnd
            minWindChillF
            maxGustMph
            updatedAt
          }
        }
      `,
      { lat: round4(lat), lon: round4(lng) },
    );
    return data.winterOutlook;
  } catch {
    return null;
  }
}
