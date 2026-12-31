/**
 * NOAA Weather API Service
 * Fetches weather data, forecasts, and alerts from the National Weather Service API.
 */

import type {
  WeatherConditions,
  ForecastPeriod,
  Alert,
  ObservationStation,
  StationsCache,
  ClearCacheResult,
  NOAAGridPointProperties,
  NOAAStationsResponse,
  NOAAObservationResponse,
  NOAAForecastResponse,
  NOAAForecastPeriod,
  NOAAAlertsResponse,
  MergedAlert,
  ZoneBoundary,
} from '../types/index.js';
import { createHash } from 'node:crypto';
import { getEnv } from '../types/index.js';
import { fetchZoneBoundaries, filterStateZones, extractZoneId } from './zones.js';
import { cachedLoader } from './c2c.js';
import {
  summarizeWinterOutlook,
  type GridpointProperties,
  type WinterOutlook,
} from './winterOutlook.js';

const NOAA_BASE = 'https://api.weather.gov';

/**
 * Build User-Agent string for NOAA API requests.
 * Uses CONTACT_EMAIL env var per NOAA API Terms of Service.
 */
const NOAA_TIMEOUT_MS = 10_000;

function getUserAgent(): string {
  const env = getEnv();
  const contactEmail = env.CONTACT_EMAIL ?? 'weather-app@localhost';
  return `VT-Liveview Weather App (${contactEmail})`;
}

/**
 * Get fetch options with dynamic User-Agent header.
 */
function getFetchOptions(): RequestInit {
  return {
    headers: {
      'User-Agent': getUserAgent(),
      Accept: 'application/geo+json',
    },
    // A hung NWS call must not hold a visitor's request open (VTL-89)
    signal: AbortSignal.timeout(NOAA_TIMEOUT_MS),
  };
}

// ============================================================================
// Grid Point Cache (LRU with max 100 entries)
// ============================================================================

const gridPointCache = new Map<string, NOAAGridPointProperties>();
const cacheTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
const MAX_CACHE_SIZE = 100;

/**
 * Get NOAA grid point information for coordinates.
 * Results are cached for 1 hour with LRU eviction.
 */
async function getGridPoint(lat: number, lon: number): Promise<NOAAGridPointProperties> {
  const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;

  const cached = gridPointCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch(`${NOAA_BASE}/points/${lat},${lon}`, getFetchOptions());

  if (!response.ok) {
    throw new Error(`Failed to get grid point: ${response.status}`);
  }

  const data = (await response.json()) as { properties: NOAAGridPointProperties };

  // Concurrent misses for the same key: drop the earlier entry's timer so it
  // can't delete this fresher entry early.
  const existingTimeout = cacheTimeouts.get(cacheKey);
  if (existingTimeout) {
    clearTimeout(existingTimeout);
    cacheTimeouts.delete(cacheKey);
  }

  // Implement LRU eviction if cache is full
  if (gridPointCache.size >= MAX_CACHE_SIZE && !gridPointCache.has(cacheKey)) {
    const firstKey = gridPointCache.keys().next().value;
    if (firstKey !== undefined) {
      gridPointCache.delete(firstKey);

      // Clear associated timeout
      const timeout = cacheTimeouts.get(firstKey);
      if (timeout) {
        clearTimeout(timeout);
        cacheTimeouts.delete(firstKey);
      }
    }
  }

  gridPointCache.set(cacheKey, data.properties);

  // Clear cache after 1 hour and store timeout reference
  const timeout = setTimeout(() => {
    gridPointCache.delete(cacheKey);
    cacheTimeouts.delete(cacheKey);
  }, 3600000);

  cacheTimeouts.set(cacheKey, timeout);

  return data.properties;
}

// ============================================================================
// Weather Data Functions
// ============================================================================

type Loader<T> = ReturnType<typeof cachedLoader<T>>;

/**
 * A bounded set of cached loaders, one per key, least recently used evicted
 * first. Each entry has its own TTL and stale-on-error fallback.
 */
function keyedCache<T>(ttlMs: number, maxEntries: number) {
  const loaders = new Map<string, Loader<T>>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    let loader = loaders.get(key);
    if (loader) {
      // Re-insert so the Map's order is least recently used first
      loaders.delete(key);
    } else {
      if (loaders.size >= maxEntries) {
        const oldest = loaders.keys().next().value;
        if (oldest !== undefined) loaders.delete(oldest);
      }
      loader = cachedLoader(ttlMs, load);
    }
    loaders.set(key, loader);
    return loader.get();
  };
}

// Current conditions, cached per point (VTL-86). Stations report about hourly,
// so 5 minutes saves NOAA two or three calls per page load without hiding a new reading for long.
const currentWeatherCache = keyedCache<WeatherConditions>(5 * 60_000, 200);

// Forecasts, cached per NWS forecast URL (one per 2.5 km grid cell, so nearby
// points share an entry). NWS updates them about hourly (VTL-89).
const FORECAST_TTL_MS = 10 * 60_000;
const forecastCache = keyedCache<ForecastPeriod[]>(FORECAST_TTL_MS, 200);

/**
 * Get current weather conditions for coordinates, cached for 5 minutes per
 * point (three decimals, about 100 m). A failed refresh serves the last reading.
 */
export async function getCurrentWeather(lat: number, lon: number): Promise<WeatherConditions> {
  return currentWeatherCache(`${lat.toFixed(3)},${lon.toFixed(3)}`, () =>
    fetchCurrentWeather(lat, lon),
  );
}

/**
 * Fetch current weather conditions for coordinates.
 * Tries multiple nearby observation stations until valid data is found.
 */
async function fetchCurrentWeather(lat: number, lon: number): Promise<WeatherConditions> {
  const gridPoint = await getGridPoint(lat, lon);

  // Get observation stations
  const stationsResponse = await fetch(gridPoint.observationStations, getFetchOptions());
  if (!stationsResponse.ok) {
    throw new Error(`Failed to get stations: ${stationsResponse.status}`);
  }

  const stationsData = (await stationsResponse.json()) as NOAAStationsResponse;
  const stations = stationsData.features;

  if (!stations || stations.length === 0) {
    throw new Error('No observation stations found');
  }

  // Try stations until we get a valid observation
  for (const station of stations.slice(0, 3)) {
    const stationId = station.properties.stationIdentifier;

    try {
      const obsResponse = await fetch(
        `${NOAA_BASE}/stations/${stationId}/observations/latest`,
        getFetchOptions(),
      );

      if (!obsResponse.ok) continue;

      const obsData = (await obsResponse.json()) as NOAAObservationResponse;
      const props = obsData.properties;

      // Extract values for type narrowing
      const tempValue = props.temperature?.value;
      const windDirValue = props.windDirection?.value;

      // Check if we have valid temperature data
      if (tempValue === null || tempValue === undefined) continue;

      return {
        temperature: celsiusToFahrenheit(tempValue),
        temperatureUnit: 'F',
        description: props.textDescription ?? 'Unknown',
        windSpeed: formatWindSpeed(props.windSpeed),
        windDirection:
          windDirValue !== null && windDirValue !== undefined
            ? degreesToCardinal(windDirValue)
            : null,
        humidity: props.relativeHumidity?.value ?? null,
        timestamp: props.timestamp ?? new Date().toISOString(),
        stationName: station.properties.name,
        icon: props.icon,
      };
    } catch {
      // Try next station
      continue;
    }
  }

  throw new Error('No valid observations available from nearby stations');
}

function toForecastPeriod(period: NOAAForecastPeriod): ForecastPeriod {
  return {
    name: period.name,
    temperature: period.temperature,
    temperatureUnit: period.temperatureUnit,
    shortForecast: period.shortForecast,
    detailedForecast: period.detailedForecast,
    startTime: period.startTime,
    endTime: period.endTime,
    isDaytime: period.isDaytime,
    icon: period.icon,
    precipChance: period.probabilityOfPrecipitation?.value ?? null,
    windSpeed: period.windSpeed,
    windDirection: period.windDirection,
  };
}

/** A forecast's periods, cached for 10 minutes per URL */
function fetchPeriods(url: string, what: string): Promise<ForecastPeriod[]> {
  return forecastCache(url, () => loadPeriods(url, what));
}

async function loadPeriods(url: string, what: string): Promise<ForecastPeriod[]> {
  const response = await fetch(url, getFetchOptions());

  if (!response.ok) {
    throw new Error(`Failed to get ${what}: ${response.status}`);
  }

  const data = (await response.json()) as NOAAForecastResponse;
  return data.properties.periods.map(toForecastPeriod);
}

/**
 * Get weather forecast for coordinates.
 */
export async function getForecast(lat: number, lon: number): Promise<ForecastPeriod[]> {
  const gridPoint = await getGridPoint(lat, lon);
  return fetchPeriods(gridPoint.forecast, 'forecast');
}

/** Raw gridpoint layers (~200 KB): NWS updates them about hourly */
const GRIDPOINT_TTL_MS = 30 * 60_000;
const gridpointCache = keyedCache<GridpointProperties>(GRIDPOINT_TTL_MS, 100);

async function loadGridpoint(url: string): Promise<GridpointProperties> {
  const response = await fetch(url, getFetchOptions());
  if (!response.ok) {
    throw new Error(`Failed to get gridpoint data: ${response.status}`);
  }
  const data = (await response.json()) as { properties?: GridpointProperties };
  if (!data.properties) throw new Error('Gridpoint data had no properties');
  return data.properties;
}

/**
 * Expected snow and ice, heaviest snow, lowest wind chill and strongest gust
 * for the next 24 hours at a point, from the NWS gridpoint forecast.
 */
export async function getWinterOutlook(lat: number, lon: number): Promise<WinterOutlook> {
  const gridPoint = await getGridPoint(lat, lon);
  const url = `${NOAA_BASE}/gridpoints/${encodeURIComponent(gridPoint.gridId)}/${gridPoint.gridX},${gridPoint.gridY}`;
  const grid = await gridpointCache(url, () => loadGridpoint(url));
  // Summarized per request: the 24-hour window moves with the clock
  return summarizeWinterOutlook(grid);
}

/**
 * Get the hourly forecast for coordinates: about a week of one-hour periods,
 * each with an empty name and detailedForecast.
 */
export async function getHourlyForecast(lat: number, lon: number): Promise<ForecastPeriod[]> {
  const gridPoint = await getGridPoint(lat, lon);
  return fetchPeriods(gridPoint.forecastHourly, 'hourly forecast');
}

/**
 * Validate a two-letter state/area code before it is placed in a query string.
 */
function normalizeStateCode(state: string): string {
  const code = state.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    throw new Error(`Invalid state code: ${JSON.stringify(state)}`);
  }
  return code;
}

/**
 * Get active weather alerts for a state.
 */
export async function getAlerts(state: string): Promise<Alert[]> {
  const area = encodeURIComponent(normalizeStateCode(state));
  const response = await fetch(`${NOAA_BASE}/alerts/active?area=${area}`, getFetchOptions());

  if (!response.ok) {
    throw new Error(`Failed to get alerts: ${response.status}`);
  }

  const data = (await response.json()) as NOAAAlertsResponse;
  const features = data.features;

  return features.map((feature) => {
    const props = feature.properties;
    return {
      id: props.id,
      event: props.event,
      headline: props.headline,
      severity: props.severity,
      certainty: props.certainty,
      urgency: props.urgency,
      description: props.description,
      instruction: props.instruction,
      areaDesc: props.areaDesc,
      effective: props.effective,
      expires: props.expires,
      geometry: feature.geometry
        ? {
            type: feature.geometry.type,
            coordinates: feature.geometry.coordinates,
          }
        : null,
    };
  });
}

// ============================================================================
// Merged Alerts (with zone boundary fetching)
// ============================================================================

/**
 * Severity ranking for alert prioritization.
 * Higher number = more severe.
 */
const SEVERITY_RANK: Record<string, number> = {
  Extreme: 4,
  Severe: 3,
  Moderate: 2,
  Minor: 1,
  Unknown: 0,
};

/**
 * Certainty ranking for alert prioritization.
 */
const CERTAINTY_RANK: Record<string, number> = {
  Observed: 4,
  Likely: 3,
  Possible: 2,
  Unlikely: 1,
  Unknown: 0,
};

/**
 * Urgency ranking for alert prioritization.
 */
const URGENCY_RANK: Record<string, number> = {
  Immediate: 4,
  Expected: 3,
  Future: 2,
  Past: 1,
  Unknown: 0,
};

/**
 * Convert zone boundaries to a MultiPolygon coordinate array.
 */
function zonesToMultiPolygon(zones: ZoneBoundary[]): number[][][][] {
  const coordinates: number[][][][] = [];

  for (const zone of zones) {
    if (zone.geometry.type === 'Polygon') {
      // Polygon coordinates are number[][][]
      coordinates.push(zone.geometry.coordinates as number[][][]);
    } else if (zone.geometry.type === 'MultiPolygon') {
      // MultiPolygon coordinates are number[][][][]
      const multiCoords = zone.geometry.coordinates as number[][][][];
      coordinates.push(...multiCoords);
    }
  }

  return coordinates;
}

// Every open page refreshes alerts every 5 minutes (VTL-85): one NWS call a
// minute per state is plenty, and stale-on-error keeps them up if NWS blips
const MERGED_ALERTS_TTL_MS = 60_000;
const MAX_ALERT_STATES = 5;
const mergedAlertLoaders = new Map<string, ReturnType<typeof cachedLoader<MergedAlert[]>>>();

/**
 * Get merged weather alerts for a state, cached for a minute.
 */
export async function getMergedAlerts(state: string): Promise<MergedAlert[]> {
  const code = normalizeStateCode(state);
  let loader = mergedAlertLoaders.get(code);
  if (!loader) {
    if (mergedAlertLoaders.size >= MAX_ALERT_STATES) {
      const oldest = mergedAlertLoaders.keys().next().value;
      if (oldest !== undefined) mergedAlertLoaders.delete(oldest);
    }
    loader = cachedLoader(MERGED_ALERTS_TTL_MS, () => fetchMergedAlerts(code), code !== 'NH');
    mergedAlertLoaders.set(code, loader);
  }
  return loader.get();
}

/**
 * Fetch merged weather alerts for a state (a normalized state code).
 * Alerts are grouped by event type and merged into single visual boundaries.
 * Only the requested state's zones are used for zone filtering.
 * Uses existing alert geometry when available, falls back to zone boundaries.
 */
async function fetchMergedAlerts(state: string): Promise<MergedAlert[]> {
  const area = encodeURIComponent(state);
  let data: NOAAAlertsResponse;

  try {
    const response = await fetch(`${NOAA_BASE}/alerts/active?area=${area}`, getFetchOptions());

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    data = (await response.json()) as NOAAAlertsResponse;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Failed to get merged alerts for ${state}: ${message}`);
  }

  const features = data.features;

  if (features.length === 0) {
    return [];
  }

  // Collect state zone URLs from alerts that lack geometry (need to fetch boundaries)
  const zoneUrlsNeedingBoundaries: string[] = [];
  for (const feature of features) {
    if (!feature.geometry) {
      const stateZones = filterStateZones(feature.properties.affectedZones || [], state);
      zoneUrlsNeedingBoundaries.push(...stateZones);
    }
  }

  // Fetch zone boundaries in parallel (only for alerts without geometry)
  const zoneBoundaries = await fetchZoneBoundaries(zoneUrlsNeedingBoundaries);

  // Group alerts by event type
  const alertsByEvent = new Map<string, typeof features>();
  for (const feature of features) {
    const event = feature.properties.event;
    const existing = alertsByEvent.get(event) || [];
    existing.push(feature);
    alertsByEvent.set(event, existing);
  }

  // Merge each group into a single alert
  const mergedAlerts: MergedAlert[] = [];

  for (const [event, alerts] of alertsByEvent) {
    // Collect all state zone IDs for this event group
    const stateZoneIds = new Set<string>();
    for (const alert of alerts) {
      const stateZones = filterStateZones(alert.properties.affectedZones || [], state);
      for (const zoneUrl of stateZones) {
        stateZoneIds.add(extractZoneId(zoneUrl));
      }
    }

    // Skip if no requested-state zones affected
    if (stateZoneIds.size === 0) {
      continue;
    }

    // Build geometry: prefer existing alert polygons, fall back to zone boundaries
    const geometryParts: number[][][][] = [];

    // First, collect existing geometry from alerts that have it
    for (const alert of alerts) {
      if (alert.geometry) {
        if (alert.geometry.type === 'Polygon') {
          // Polygon coordinates are number[][][] - wrap in array for MultiPolygon format
          // Note: NOAA types have coordinates as number[][][][] but Polygon is actually number[][][]
          const polygonCoords = alert.geometry.coordinates as unknown as number[][][];
          geometryParts.push(polygonCoords);
        } else if (alert.geometry.type === 'MultiPolygon') {
          // MultiPolygon coordinates are number[][][][] - spread to add each polygon
          geometryParts.push(...alert.geometry.coordinates);
        }
      }
    }

    // If no alerts had geometry, fall back to zone boundaries
    if (geometryParts.length === 0) {
      const eventZoneBoundaries: ZoneBoundary[] = [];
      for (const zoneId of stateZoneIds) {
        const boundary = zoneBoundaries.get(zoneId);
        if (boundary) {
          eventZoneBoundaries.push(boundary);
        }
      }

      if (eventZoneBoundaries.length === 0) {
        console.warn(`[ALERTS] No geometry or zone boundaries found for event: ${event}`);
        continue;
      }

      geometryParts.push(...zonesToMultiPolygon(eventZoneBoundaries));
    }

    // Find the most severe alert in the group
    const sortedAlerts = [...alerts].sort((a, b) => {
      const sevA = SEVERITY_RANK[a.properties.severity] ?? 0;
      const sevB = SEVERITY_RANK[b.properties.severity] ?? 0;
      if (sevA !== sevB) return sevB - sevA;

      const certA = CERTAINTY_RANK[a.properties.certainty] ?? 0;
      const certB = CERTAINTY_RANK[b.properties.certainty] ?? 0;
      if (certA !== certB) return certB - certA;

      const urgA = URGENCY_RANK[a.properties.urgency] ?? 0;
      const urgB = URGENCY_RANK[b.properties.urgency] ?? 0;
      return urgB - urgA;
    });

    const primaryAlert = sortedAlerts[0];
    if (!primaryAlert) continue;

    // Find earliest effective and latest expires
    let earliestEffective = primaryAlert.properties.effective;
    let latestExpires = primaryAlert.properties.expires;

    for (const alert of alerts) {
      if (new Date(alert.properties.effective) < new Date(earliestEffective)) {
        earliestEffective = alert.properties.effective;
      }
      if (new Date(alert.properties.expires) > new Date(latestExpires)) {
        latestExpires = alert.properties.expires;
      }
    }

    // Combine area descriptions (requested-state zones only)
    const stateZoneNames: string[] = [];
    for (const zoneId of stateZoneIds) {
      const boundary = zoneBoundaries.get(zoneId);
      if (boundary) {
        stateZoneNames.push(boundary.name);
      }
    }
    // If we used existing geometry, zone names might be empty - use areaDesc from primary
    const areaDesc =
      stateZoneNames.length > 0 ? stateZoneNames.join('; ') : primaryAlert.properties.areaDesc;

    // Stable id: same event + same source alerts => same id across polls
    // (the alerts collector uses it as a dedupe key).
    const mergedFrom = alerts.map((a) => a.properties.id);
    const sourceHash = createHash('sha256')
      .update([...mergedFrom].sort().join('|'))
      .digest('hex')
      .slice(0, 16);

    // Create merged alert
    const mergedAlert: MergedAlert = {
      id: `merged-${event.toLowerCase().replace(/\s+/g, '-')}-${sourceHash}`,
      event,
      headline: primaryAlert.properties.headline,
      severity: primaryAlert.properties.severity,
      certainty: primaryAlert.properties.certainty,
      urgency: primaryAlert.properties.urgency,
      description: primaryAlert.properties.description,
      instruction: primaryAlert.properties.instruction,
      areaDesc,
      effective: earliestEffective,
      expires: latestExpires,
      geometry: {
        type: 'MultiPolygon',
        coordinates: geometryParts,
      },
      mergedFrom,
      affectedZoneIds: [...stateZoneIds],
    };

    mergedAlerts.push(mergedAlert);
  }

  return mergedAlerts;
}

// ============================================================================
// Helper Functions (exported for testing)
// ============================================================================

/**
 * Convert Celsius temperature to Fahrenheit.
 * @param celsius - Temperature in Celsius
 * @returns Temperature in Fahrenheit, rounded to nearest integer
 */
export function celsiusToFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}

/**
 * Format a NOAA wind speed quantity as "N mph".
 * api.weather.gov observations report wind in km/h (unitCode "wmoUnit:km_h-1");
 * m/s is handled for any other unit code, as before.
 */
export function formatWindSpeed(
  quantity: { value: number | null; unitCode: string } | null | undefined,
): string | null {
  const value = quantity?.value;
  if (value === null || value === undefined) return null;
  const factor = quantity?.unitCode.includes('km_h') ? 0.621371 : 2.237;
  return `${Math.round(value * factor)} mph`;
}

/**
 * Convert wind direction degrees to cardinal direction string.
 * @param degrees - Wind direction in degrees (0-360)
 * @returns Cardinal direction (N, NNE, NE, etc.)
 */
export function degreesToCardinal(degrees: number): string {
  const directions = [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ];
  const index = Math.round(degrees / 22.5) % 16;
  return directions[index] ?? 'N';
}

// ============================================================================
// Observation Stations Cache
// ============================================================================

const stationsCache: StationsCache = {
  data: null,
  timestamp: null,
  ttl: 900000, // 15 minutes (reduced from 1 hour to prevent stale data)
};

/**
 * Clear the stations cache (for admin endpoint).
 */
export function clearStationsCache(): ClearCacheResult {
  stationsCache.data = null;
  stationsCache.timestamp = null;
  return { cleared: true, timestamp: new Date().toISOString() };
}

/**
 * Vermont grid points for comprehensive station coverage.
 * The ?state=VT endpoint misses airport stations (KBTV, KMPV, etc.) because
 * they don't have state metadata set. Querying by grid points includes them.
 */
const VERMONT_GRID_POINTS = [
  { name: 'Burlington', lat: 44.4759, lon: -73.2121 },
  { name: 'Montpelier', lat: 44.2601, lon: -72.5754 },
  { name: 'St. Johnsbury', lat: 44.4195, lon: -72.0151 },
  { name: 'Rutland', lat: 43.6106, lon: -72.9726 },
  { name: 'Brattleboro', lat: 42.8509, lon: -72.5579 },
  { name: 'Newport', lat: 44.9364, lon: -72.2051 },
];

const NEW_HAMPSHIRE_GRID_POINTS = [
  { name: 'Concord', lat: 43.2081, lon: -71.5376 },
  { name: 'Manchester', lat: 42.9956, lon: -71.4548 },
  { name: 'Portsmouth', lat: 43.0718, lon: -70.7626 },
  { name: 'Keene', lat: 42.9337, lon: -72.2781 },
  { name: 'Lebanon', lat: 43.6423, lon: -72.2518 },
  { name: 'North Conway', lat: 44.0537, lon: -71.1284 },
  { name: 'Berlin', lat: 44.4687, lon: -71.1851 },
];

/**
 * Logging utility for station fetching diagnostics.
 * Only logs in development mode.
 */
function logStationDebug(message: string, data?: Record<string, unknown>): void {
  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    const timestamp = new Date().toISOString();
    const logEntry = data
      ? `[STATIONS ${timestamp}] ${message}: ${JSON.stringify(data)}`
      : `[STATIONS ${timestamp}] ${message}`;
    console.log(logEntry);
  }
}

/**
 * Fetch station IDs from a grid point's observation stations endpoint.
 */
async function fetchStationsFromGridPoint(
  gridPointName: string,
  lat: number,
  lon: number,
): Promise<NOAAStationsResponse['features']> {
  try {
    // Use cached getGridPoint to avoid duplicate API calls
    const gridPoint = await getGridPoint(lat, lon);
    const stationsUrl = gridPoint.observationStations;

    // Fetch stations from this grid point
    const stationsResponse = await fetch(stationsUrl, getFetchOptions());
    if (!stationsResponse.ok) {
      logStationDebug(`Stations fetch failed for ${gridPointName}`, {
        status: stationsResponse.status,
      });
      return [];
    }

    const stationsData = (await stationsResponse.json()) as NOAAStationsResponse;
    return stationsData.features || [];
  } catch (error) {
    logStationDebug(`Error fetching stations for ${gridPointName}`, {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return [];
  }
}

// Type definitions for USGS API response
interface USGSValue {
  value: string;
  dateTime: string;
}

interface USGSTimeSeries {
  sourceInfo: {
    siteName: string;
    geoLocation: {
      geogLocation: {
        latitude: string;
        longitude: string;
      };
    };
  };
  values?: Array<{
    value: USGSValue[];
  }>;
}

interface USGSResponse {
  value?: {
    timeSeries?: USGSTimeSeries[];
  };
}

/**
 * Fetch Lake Champlain water temperature from USGS.
 * Returns an ObservationStation with water temperature data.
 */
async function fetchLakeChamplainSensor(): Promise<ObservationStation | null> {
  const USGS_SITE_ID = '04294500'; // Lake Champlain at Burlington
  const USGS_PARAM = '00010'; // Water temperature in Celsius

  try {
    const url = `https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${USGS_SITE_ID}&parameterCd=${USGS_PARAM}&siteStatus=active`;
    const response = await fetch(url, { signal: AbortSignal.timeout(NOAA_TIMEOUT_MS) });

    if (!response.ok) {
      logStationDebug('USGS Lake Champlain fetch failed', { status: response.status });
      return null;
    }

    const data = (await response.json()) as USGSResponse;
    const timeSeries = data.value?.timeSeries?.[0];

    if (!timeSeries) {
      logStationDebug('No USGS time series data for Lake Champlain');
      return null;
    }

    // Extract site info
    const siteInfo = timeSeries.sourceInfo;
    const siteName = siteInfo.siteName;
    const latitude = parseFloat(siteInfo.geoLocation.geogLocation.latitude);
    const longitude = parseFloat(siteInfo.geoLocation.geogLocation.longitude);

    // Validate coordinates
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      logStationDebug('Invalid USGS coordinates', { latitude, longitude });
      return null;
    }

    // Extract latest water temperature value
    const values = timeSeries.values?.[0]?.value;
    if (!values || values.length === 0) {
      logStationDebug('No USGS values for Lake Champlain');
      return null;
    }

    const latestValue = values[values.length - 1];
    if (!latestValue) {
      logStationDebug('No latest USGS value for Lake Champlain');
      return null;
    }

    const waterTempCelsius = parseFloat(latestValue.value);
    const timestamp = latestValue.dateTime;

    // Validate temperature
    if (!Number.isFinite(waterTempCelsius)) {
      logStationDebug('Invalid USGS water temperature value', { value: latestValue.value });
      return null;
    }

    // Validate timestamp
    const observedAt = new Date(timestamp);
    if (isNaN(observedAt.getTime())) {
      logStationDebug('Invalid USGS timestamp', { timestamp });
      return null;
    }

    return {
      id: `USGS-${USGS_SITE_ID}`,
      name: `${siteName} (Water Temp)`,
      location: {
        lat: latitude,
        lng: longitude,
      },
      elevation: null,
      weather: {
        temperature: celsiusToFahrenheit(waterTempCelsius),
        temperatureUnit: 'F',
        description: 'Water Temperature',
        windSpeed: null,
        windDirection: null,
        humidity: null,
        dewpoint: null,
        pressure: null,
        timestamp,
      },
    };
  } catch (error) {
    logStationDebug('Error fetching Lake Champlain sensor', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return null;
  }
}

/**
 * Get all Vermont observation stations with current weather.
 * Queries multiple grid points across Vermont to capture airport stations
 * that are missing from the ?state=VT endpoint.
 * Also includes Lake Champlain water temperature sensor from USGS.
 * Results are cached for 15 minutes.
 */
export async function getObservationStations(): Promise<ObservationStation[]> {
  const isNewHampshire = getEnv().LIVEVIEW_STATE === 'NH';
  const gridPoints = isNewHampshire ? NEW_HAMPSHIRE_GRID_POINTS : VERMONT_GRID_POINTS;
  // Check cache first
  if (stationsCache.data && stationsCache.timestamp) {
    const age = Date.now() - stationsCache.timestamp;
    if (age < stationsCache.ttl) {
      logStationDebug('Returning cached stations', {
        count: stationsCache.data.length,
        ageMs: age,
      });
      return stationsCache.data;
    }
  }

  logStationDebug('Fetching fresh station data from NOAA grid points and USGS');

  // Fetch NOAA stations and Lake Champlain sensor in parallel
  const [stationArrays, lakeChamplainSensor] = await Promise.all([
    Promise.all(
      gridPoints.map((point) => fetchStationsFromGridPoint(point.name, point.lat, point.lon)),
    ),
    isNewHampshire ? Promise.resolve(null) : fetchLakeChamplainSensor(),
  ]);

  // Deduplicate stations by ID (same station appears from multiple grid points)
  const stationMap = new Map<string, NOAAStationsResponse['features'][0]>();
  for (const stations of stationArrays) {
    for (const station of stations) {
      const id = station.properties.stationIdentifier;
      if (!stationMap.has(id)) {
        stationMap.set(id, station);
      }
    }
  }

  const uniqueStations = Array.from(stationMap.values());
  logStationDebug('Unique stations discovered', {
    total: uniqueStations.length,
    byGridPoint: stationArrays.map((arr, i) => ({
      name: gridPoints[i]?.name ?? 'Unknown',
      count: arr.length,
    })),
  });

  // Track statistics for logging
  let fetchErrors = 0;
  let nullTemperature = 0;
  let validCount = 0;

  // Fetch latest observation for each station (in parallel)
  const stationsWithWeather = await Promise.all(
    uniqueStations.map(async (station): Promise<ObservationStation | null> => {
      const stationId = station.properties.stationIdentifier;
      try {
        const obsResponse = await fetch(
          `${NOAA_BASE}/stations/${stationId}/observations/latest`,
          getFetchOptions(),
        );

        if (!obsResponse.ok) {
          fetchErrors++;
          return null;
        }

        const obsData = (await obsResponse.json()) as NOAAObservationResponse;
        const props = obsData.properties;

        // Extract values for type narrowing
        const tempValue = props.temperature?.value;
        const windDirValue = props.windDirection?.value;
        const dewpointValue = props.dewpoint?.value;
        const pressureValue = props.barometricPressure?.value;

        // Only include stations with valid temperature data
        if (tempValue === null || tempValue === undefined) {
          nullTemperature++;
          return null;
        }

        validCount++;
        return {
          id: stationId,
          name: station.properties.name,
          location: {
            lat: station.geometry.coordinates[1],
            lng: station.geometry.coordinates[0],
          },
          elevation: station.properties.elevation?.value
            ? Math.round(station.properties.elevation.value * 3.28084) // Convert m to ft
            : null,
          weather: {
            temperature: celsiusToFahrenheit(tempValue),
            temperatureUnit: 'F',
            description: props.textDescription ?? 'Unknown',
            windSpeed: formatWindSpeed(props.windSpeed),
            windDirection:
              windDirValue !== null && windDirValue !== undefined
                ? degreesToCardinal(windDirValue)
                : null,
            humidity: props.relativeHumidity?.value ?? null,
            dewpoint:
              dewpointValue !== null && dewpointValue !== undefined
                ? celsiusToFahrenheit(dewpointValue)
                : null,
            pressure:
              pressureValue !== null && pressureValue !== undefined
                ? Math.round(pressureValue / 100) // Convert Pa to mb
                : null,
            timestamp: props.timestamp ?? new Date().toISOString(),
          },
        };
      } catch {
        fetchErrors++;
        return null;
      }
    }),
  );

  // Filter out null results
  const validStations = stationsWithWeather.filter((s): s is ObservationStation => s !== null);

  // Add Lake Champlain sensor if available
  if (lakeChamplainSensor) {
    validStations.push(lakeChamplainSensor);
  }

  logStationDebug('Station fetch complete', {
    discovered: uniqueStations.length,
    fetchErrors,
    nullTemperature,
    valid: validCount,
    lakeChamplain: lakeChamplainSensor !== null,
    total: validStations.length,
    stationIds: validStations.map((s) => s.id),
  });

  // Total upstream failure: don't overwrite good data with an empty list.
  // Serve the previous (possibly stale) result if we have one.
  if (validStations.length === 0) {
    return stationsCache.data ?? [];
  }

  stationsCache.data = validStations;
  stationsCache.timestamp = Date.now();

  return validStations;
}
