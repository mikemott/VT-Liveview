/**
 * Snow at a point: modelled snow depth from NOHRSC, and measured snowfall
 * reports from the NWS Burlington and Albany offices (Albany covers
 * Bennington and Windham counties).
 *
 * - Depth: the NOHRSC Snow Analysis map service (SNODAS), queried at a point
 *   with ArcGIS identify. Pixel values are metres; the analysis is daily.
 * - Reports: Public Information Statements (PNS) list spotter, CoCoRaHS and
 *   COOP snowfall reports, each with coordinates in a **METADATA** section.
 */
import { cachedLoader, easternWallTimeToIso } from './c2c.js';

export const DEPTH_URL =
  'https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/identify';
const NWS_API = 'https://api.weather.gov';
/** NWS offices whose snowfall reports cover Vermont */
const OFFICES = ['BTV', 'ALY'] as const;
const TIMEOUT_MS = 10_000;
const DEPTH_TTL_MS = 60 * 60 * 1000;
const DEPTH_CACHE_MAX = 500;
const REPORTS_TTL_MS = 15 * 60 * 1000;
/** Reports older than this are from the last storm, not this one */
export const REPORT_MAX_AGE_HOURS = 36;
/** Statements per office worth reading (each repeats and extends the last) */
const MAX_STATEMENTS = 6;
const M_TO_IN = 39.3701;

/** Vermont and a band around it: nearby NY, NH and MA reports help border towns */
const AREA = { south: 42.5, north: 45.3, west: -74.0, east: -71.2 };

export interface SnowDepth {
  /** Modelled snow on the ground, inches, or null where the analysis has none */
  depthIn: number | null;
  /** When the analysis is valid (ISO, UTC) */
  validTime: string | null;
}

export interface SnowReport {
  /** "1 NW Westford", or "" when the report gives only coordinates */
  place: string;
  county: string;
  state: string;
  lat: number;
  lng: number;
  /** Inches */
  amount: number;
  /** "storm" total so far, or a "24h" total */
  kind: 'storm' | '24h';
  /** CoCoRaHS, COOP, Public, NWS Employee… */
  source: string;
  /** When it was measured (ISO, UTC) */
  observedAt: string;
}

// ---------------------------------------------------------------------------
// Depth

interface IdentifyResponse {
  results?: {
    layerId: number;
    attributes?: Record<string, string | undefined>;
  }[];
}

/** "12/21/2026 12:00:00 PM" (UTC, as the service gives it) → ISO */
function parseServiceTime(text: string | undefined): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) (AM|PM)$/.exec(text ?? '');
  if (!m) return null;
  const [, mo, d, y, h, mi, s, ap] = m;
  const hour = (Number(h) % 12) + (ap === 'PM' ? 12 : 0);
  return new Date(
    Date.UTC(Number(y), Number(mo) - 1, Number(d), hour, Number(mi), Number(s)),
  ).toISOString();
}

export function parseDepth(body: IdentifyResponse): SnowDepth {
  const results = body.results ?? [];
  // Layer 3 is the snow depth image, layer 2 its footprint (with the valid time)
  const image = results.find((r) => r.layerId === 3);
  const footprint = results.find((r) => r.layerId === 2);
  const raw = Number(image?.attributes?.['Service Pixel Value']);
  return {
    depthIn: Number.isFinite(raw) && raw >= 0 ? Math.round(raw * M_TO_IN * 10) / 10 : null,
    validTime: parseServiceTime(footprint?.attributes?.idp_validtime),
  };
}

// ---------------------------------------------------------------------------
// Reports

/** "1139 AM" → [11, 39]; "1200 PM" → [12, 0] */
function parseClock(text: string): [number, number] | null {
  const m = /^(\d{1,2})(\d{2}) (AM|PM)$/.exec(text.trim());
  if (!m) return null;
  const hour = (Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0);
  return [hour, Number(m[2])];
}

/**
 * The METADATA lines of one statement, e.g.
 * 12/21/2026, 0842 AM, VT, Chittenden, , , , 44.62, -73.04, SNOW, 3.6, Inch, NWS Employee, Storm total snowfall,
 */
export function parseStatement(text: string): SnowReport[] {
  const start = text.indexOf('**METADATA**');
  if (start < 0) return [];
  const reports: SnowReport[] = [];
  for (const line of text.slice(start).split('\n')) {
    const f = line.split(',').map((s) => s.trim());
    if (f.length < 13 || !/^\d{2}\/\d{2}\/\d{4}$/.test(f[0] ?? '')) continue;
    const [date, clock, state, county, place, , , latS, lngS, type, amountS, unit, source] = f as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    if ((type !== 'SNOW' && type !== 'SNOW_24') || unit.toLowerCase() !== 'inch') continue;
    const lat = Number(latS);
    const lng = Number(lngS);
    const amount = Number(amountS);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(amount)) continue;
    if (lat < AREA.south || lat > AREA.north || lng < AREA.west || lng > AREA.east) continue;
    const [mo, d, y] = date.split('/').map(Number) as [number, number, number];
    const hm = parseClock(clock);
    const observedAt = hm && easternWallTimeToIso(y, mo, d, hm[0], hm[1], 0);
    if (!observedAt) continue;
    reports.push({
      place,
      county,
      state,
      lat,
      lng,
      amount,
      kind: type === 'SNOW' ? 'storm' : '24h',
      source,
      observedAt,
    });
  }
  return reports;
}

/** Newest first; later statements repeat earlier reports, so keep one of each */
export function mergeReports(statements: SnowReport[][], now: Date): SnowReport[] {
  const oldest = now.getTime() - REPORT_MAX_AGE_HOURS * 3600_000;
  const seen = new Set<string>();
  const out: SnowReport[] = [];
  for (const report of statements.flat()) {
    const key = `${report.lat.toFixed(4)},${report.lng.toFixed(4)},${report.kind},${report.observedAt}`;
    if (seen.has(key) || Date.parse(report.observedAt) < oldest) continue;
    seen.add(key);
    out.push(report);
  }
  return out.sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

// ---------------------------------------------------------------------------

export function createSnowService(userAgent: string, now: () => Date = () => new Date()) {
  const get = async <T>(url: string, accept = 'application/json'): Promise<T> => {
    const res = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
    return (await res.json()) as T;
  };

  const reports = cachedLoader(REPORTS_TTL_MS, async () => {
    const at = now();
    const cutoff = at.getTime() - REPORT_MAX_AGE_HOURS * 3600_000;
    const perOffice = await Promise.allSettled(
      OFFICES.map(async (office) => {
        const list = await get<{ '@graph'?: { '@id': string; issuanceTime: string }[] }>(
          `${NWS_API}/products/types/PNS/locations/${office}`,
          'application/ld+json',
        );
        if (!Array.isArray(list?.['@graph'])) {
          throw new Error('Invalid NWS snowfall product list');
        }
        const recent = list['@graph']
          .filter((p) => Date.parse(p.issuanceTime) >= cutoff)
          .slice(0, MAX_STATEMENTS);
        const texts = await Promise.allSettled(
          recent.map((p) => get<{ productText?: string }>(p['@id'], 'application/ld+json')),
        );
        const statements = texts.flatMap((t) => {
          if (t.status !== 'fulfilled') return [];
          const text = t.value?.productText;
          return typeof text === 'string' && text.trim() ? [parseStatement(text)] : [];
        });
        if (recent.length > 0 && statements.length === 0) {
          throw new Error('NWS snowfall products are unavailable');
        }
        return statements;
      }),
    );
    const statements = perOffice.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    // An empty list is valid, but it cannot establish a clear report when another
    // office failed and we could not read any of its recent products.
    if (statements.length === 0 && perOffice.some((r) => r.status === 'rejected')) {
      throw new Error('NWS snowfall reports are unavailable');
    }
    return mergeReports(statements, at);
  });

  // Bounded LRU of depth by rounded point (Map keeps insertion order)
  const depthCache = new Map<string, { value: SnowDepth; at: number }>();

  return {
    getReports: (): Promise<SnowReport[]> => reports.get(),

    async getDepth(lat: number, lng: number): Promise<SnowDepth> {
      // About 1 km: the analysis grid is coarser than that
      const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
      const hit = depthCache.get(key);
      if (hit && now().getTime() - hit.at < DEPTH_TTL_MS) {
        depthCache.delete(key);
        depthCache.set(key, hit);
        return hit.value;
      }
      const params = new URLSearchParams({
        geometry: `${lng.toFixed(4)},${lat.toFixed(4)}`,
        geometryType: 'esriGeometryPoint',
        sr: '4326',
        layers: 'all:2,3',
        tolerance: '0',
        mapExtent: '-73.5,42.7,-71.4,45.1',
        imageDisplay: '600,600,96',
        returnGeometry: 'false',
        f: 'json',
      });
      const value = parseDepth(await get<IdentifyResponse>(`${DEPTH_URL}?${params.toString()}`));
      depthCache.set(key, { value, at: now().getTime() });
      if (depthCache.size > DEPTH_CACHE_MAX) {
        depthCache.delete(depthCache.keys().next().value as string);
      }
      return value;
    },
  };
}
