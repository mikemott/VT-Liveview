/**
 * MSW handlers that answer every upstream the backend calls with the synthetic
 * fixtures in src/__fixtures__. Used by the E2E server (e2e-server.ts) so
 * Playwright runs never reach the real NOAA/USGS/VT 511/etc. hosts.
 */
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { loadJson, loadText } from '../__fixtures__/load.js';
import {
  BACKCOUNTRY_URL,
  PARK_BOUNDARIES_URL,
  RECREATION_URL,
  paddedFixture,
} from '../services/__tests__/arcgisFixtures.js';
import { VTRANS_511_LOOKUP } from '../services/cameraLocations.js';
import { PLOW_URL } from '../services/plowTrucks.js';
import {
  GMP_BOUNDARIES_URL,
  GMP_FORECAST_URL,
  GMP_INCIDENTS_URL,
  GMP_PLANNED_URL,
  GMP_TOWNS_URL,
  VTOUTAGES_TOWNS_URL,
  VTOUTAGES_UTILITIES_URL,
} from '../services/powerOutages.js';
import { TOMTOM_ROUTING_BASE } from '../services/routing.js';
import { DEPTH_URL } from '../services/snow.js';

const NOAA = 'https://api.weather.gov';
const VT_511 = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';

/** Zone fixtures by id; other zones reuse VTZ005's shape under their own id. */
function zoneFixture(zoneId: string): JsonBodyType {
  if (zoneId === 'VTZ006') return loadJson<JsonBodyType>('noaa/zone-VTZ006.json');
  const zone = loadJson<{ id?: string; properties?: Record<string, unknown> }>(
    'noaa/zone-VTZ005.json',
  );
  zone.id = `${NOAA}/zones/forecast/${zoneId}`;
  if (zone.properties) zone.properties.id = zoneId;
  return zone;
}

/**
 * VTrans 511lookup GIS (VTL-94): answers by area (north of 44.4° is the Stowe
 * set, south the Berlin one) and layer. Tenth-mile points honour the TWN_LR
 * filter, so a ramp's mileage never wins over the main line.
 */
type VtransFeature = { attributes: Record<string, unknown> };
export function vtransLookup(url: URL, layer: string): { features: VtransFeature[] } {
  const fixture =
    loadJson<Record<string, Record<string, VtransFeature[]>>>('vtrans/511lookup.json');
  const lat = Number((url.searchParams.get('geometry') ?? '').split(',')[1]);
  let features = fixture[lat > 44.4 ? 'stowe' : 'berlin']?.[layer] ?? [];
  const where = url.searchParams.get('where') ?? '';
  if (layer === '3' && where.includes('TWN_LR IN')) {
    features = features.filter((f) => where.includes(`'${String(f.attributes.TWN_LR)}'`));
  }
  return { features };
}

function vt511Xml(dataTypes: string | null): string {
  // Feeds with recorded fixtures; remaining feeds answer with an empty document.
  if (dataTypes === 'incidentData') return loadText('collectors/vt511-incidents.xml');
  if (dataTypes === 'dmsData') return loadText('c2c/dmsData.xml');
  if (dataTypes === 'cctvStatusData') return loadText('c2c/cctvStatus.xml');
  if (dataTypes === 'cctvSnapshotData') return loadText('c2c/cctvSnapshot.xml');
  return '<?xml version="1.0" encoding="UTF-8"?><root/>';
}

/**
 * Ski resort camera hosts (VTL-88): every camera checks out, so E2E and route
 * tests see the "camera shown" path. YouTube stays keyless (oEmbed only).
 */
const JPEG = { 'content-type': 'image/jpeg' };
export const skiWebcamHandlers = [
  http.get('https://www.youtube.com/oembed', () => HttpResponse.json({ title: 'Base cam' })),
  http.get('https://camstreamer.com/embed/*', () => HttpResponse.html('<html></html>')),
  http.get(
    'https://player.brownrice.com/snapshot/*',
    () => new HttpResponse('jpeg', { headers: JPEG }),
  ),
  http.get('https://player.brownrice.com/embed/*', () => HttpResponse.html('<html></html>')),
  http.get('https://killington.roundshot.com/*', () => HttpResponse.html('<html></html>')),
  http.get('https://:sub.hdrelay.com/camera/*', () => new HttpResponse('jpeg', { headers: JPEG })),
];

export const upstreamHandlers = [
  ...skiWebcamHandlers,
  // VTrans Plow Finder: trucks timed for the E2E clock (Oct 16 2026, noon)
  http.get(PLOW_URL, () => HttpResponse.json(loadJson('vtrans/plow-vehicles.json'))),
  // VTrans 511lookup GIS: traffic camera locations (VTL-94)
  http.get(`${VTRANS_511_LOOKUP}/:layer/query`, ({ request, params }) =>
    HttpResponse.json(vtransLookup(new URL(request.url), String(params.layer))),
  ),
  // NOAA
  http.get(`${NOAA}/points/:coords`, () => HttpResponse.json(loadJson('noaa/points.json'))),
  // Gridpoint layers without values: the winter outlook is quiet whatever the
  // date. The server summarizes against the real clock while E2E pins the
  // browser's, so the recorded storm (noaa/gridpoint.json, used by unit tests)
  // would show or vanish depending on when CI runs.
  http.get(`${NOAA}/gridpoints/:office/:xy`, () =>
    HttpResponse.json({
      properties: {
        updateTime: '2026-10-16T11:00:00+00:00',
        snowfallAmount: { uom: 'wmoUnit:mm', values: [] },
        iceAccumulation: { uom: 'wmoUnit:mm', values: [] },
        windChill: { uom: 'wmoUnit:degC', values: [] },
        windGust: { uom: 'wmoUnit:km_h-1', values: [] },
      },
    }),
  ),
  http.get(`${NOAA}/gridpoints/:office/:xy/stations`, () =>
    HttpResponse.json(loadJson('noaa/stations.json')),
  ),
  http.get(`${NOAA}/gridpoints/:office/:xy/forecast`, () =>
    HttpResponse.json(loadJson('noaa/forecast.json')),
  ),
  http.get(`${NOAA}/gridpoints/:office/:xy/forecast/hourly`, () =>
    HttpResponse.json(loadJson('noaa/forecast-hourly.json')),
  ),
  http.get(`${NOAA}/stations/:id/observations/latest`, () =>
    HttpResponse.json(loadJson('noaa/observation-latest.json')),
  ),
  http.get(`${NOAA}/alerts/active`, () => HttpResponse.json(loadJson('noaa/alerts-vt.json'))),
  // Snowfall reports (PNS) and NOHRSC snow depth
  http.get(`${NOAA}/products/types/PNS/locations/:office`, ({ params }) =>
    HttpResponse.json(
      loadJson(params.office === 'ALY' ? 'noaa/pns/list-aly.json' : 'noaa/pns/list-btv.json'),
    ),
  ),
  http.get(`${NOAA}/products/:id`, ({ params }) => {
    const file = { 'pns-btv-2': 'btv-2', 'pns-btv-1': 'btv-1', 'pns-aly-1': 'aly-1' }[
      String(params.id)
    ];
    return file
      ? HttpResponse.json({ productText: loadText(`noaa/pns/${file}.txt`) })
      : new HttpResponse(null, { status: 404 });
  }),
  http.get(DEPTH_URL, () => HttpResponse.json(loadJson('nohrsc/identify.json'))),
  http.get(`${NOAA}/zones/forecast/:zoneId`, ({ params }) =>
    HttpResponse.json(zoneFixture(String(params.zoneId))),
  ),

  // VT 511 (proxied by /api/vt511/*)
  http.get(VT_511, ({ request }) =>
    HttpResponse.xml(vt511Xml(new URL(request.url).searchParams.get('dataTypes'))),
  ),

  // USGS (Lake Champlain water temperature station)
  http.get('https://waterservices.usgs.gov/nwis/iv/', () =>
    HttpResponse.json(loadJson('usgs/lake-champlain-iv.json')),
  ),

  // Radar metadata
  http.get('https://mesonet.agron.iastate.edu/json/radar.py', () =>
    HttpResponse.json(loadJson('iem/radar.json')),
  ),
  http.get('https://api.rainviewer.com/public/weather-maps.json', () =>
    HttpResponse.json(loadJson('rainviewer/weather-maps.json')),
  ),

  // Ski Vermont scraper
  http.get('https://skivermont.com/conditions', () =>
    HttpResponse.html(loadText('skivermont/conditions.html')),
  ),

  // Burlington beaches
  http.get(
    'https://maps.burlingtonvt.gov/arcgis/rest/services/BTV_Beach_Status/MapServer/0/query',
    () => HttpResponse.json(loadJson('burlington/beach-status.json')),
  ),

  // Vermont ANR ArcGIS (padded past the services' minimum-site sanity checks)
  http.get(RECREATION_URL, () => HttpResponse.json(paddedFixture('anr/recreation-sites.json', 30))),
  http.get(BACKCOUNTRY_URL, () =>
    HttpResponse.json(paddedFixture('anr/backcountry-campsites.json', 60)),
  ),
  http.get(PARK_BOUNDARIES_URL, () => HttpResponse.json(loadJson('anr/park-boundaries.geojson'))),

  // NWS National Water Prediction Service (VTL-81). The gauge list has one
  // gauge forecast to minor flooding, so the Rivers layer starts on
  http.get('https://api.water.noaa.gov/nwps/v1/gauges', () =>
    HttpResponse.json(loadJson('nwps/gauges.json')),
  ),
  http.get('https://api.water.noaa.gov/nwps/v1/gauges/:id/stageflow', () =>
    HttpResponse.json(loadJson('nwps/stageflow-MONV1.json')),
  ),
  http.get('https://api.water.noaa.gov/nwps/v1/gauges/:id', ({ params }) =>
    HttpResponse.json({
      ...loadJson<Record<string, unknown>>('nwps/gauge-MONV1.json'),
      lid: params.id,
    }),
  ),

  // RCC-ACIS normals and records (VTL-81): a por start date means the records query
  http.post('https://data.rcc-acis.org/StnData', async ({ request }) => {
    const body = (await request.json()) as { sdate?: string };
    return HttpResponse.json(
      loadJson(body.sdate === 'por' ? 'acis/records-BTVthr.json' : 'acis/normals-BTVthr.json'),
    );
  }),

  // DOE AFDC EV charging stations (VTL-81)
  http.get('https://developer.nlr.gov/api/alt-fuel-stations/v1.json', () =>
    HttpResponse.json(loadJson('afdc/stations-vt.json')),
  ),

  // Vermont FPR fire danger ratings (VTL-81)
  http.get(
    'https://services5.arcgis.com/Uzks6LSde6r23wwG/arcgis/rest/services/Vermont_Fire_Danger_-_Public/FeatureServer/1/query',
    () => HttpResponse.json(loadJson('anr/fire-danger.geojson')),
  ),

  // NOAA Climate Data Online (only called when NOAA_CDO_TOKEN is set)
  http.get('https://www.ncei.noaa.gov/cdo-web/api/v2/data', () =>
    HttpResponse.json(loadJson('ncei-cdo/data-ghcnd.json')),
  ),

  // TomTom Routing API v1 ("Check a drive")
  http.get(`${TOMTOM_ROUTING_BASE}/:locations/json`, () =>
    HttpResponse.json(loadJson('tomtom/route-btv-stowe.json')),
  ),

  // Vermont power outages (vtoutages.org statewide + GMP GeoJSON enrichment)
  http.get(VTOUTAGES_TOWNS_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/vtoutages-towns.json')),
  ),
  http.get(VTOUTAGES_UTILITIES_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/vtoutages-utilities.json')),
  ),
  http.get(GMP_INCIDENTS_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/gmp-incidents.geojson')),
  ),
  http.get(GMP_BOUNDARIES_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/gmp-boundaries.geojson')),
  ),
  http.get(GMP_TOWNS_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/gmp-towns.json')),
  ),
  http.get(GMP_PLANNED_URL.split('?')[0]!, () =>
    HttpResponse.json(loadJson('outages/gmp-planned.json')),
  ),
  http.get(GMP_FORECAST_URL, () => HttpResponse.json(loadJson('outages/gmp-forecast.json'))),
];
