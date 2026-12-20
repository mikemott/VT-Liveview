import { http, graphql, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import { SEASONAL_ROADS } from '../../data/seasonalRoads';
import type { PlowTruck } from '../../services/plowApi';
import type { VT511ParsedIncident } from '../../services/vt511Api';
import {
  renderSeasonalIndex,
  renderSeasonalRoad,
  SEASONAL_PAGE_PATHS,
  seasonalForecastPoint,
  seasonalRoadBySlug,
} from '../seasonalPages';
import { plowsByCounty, renderPlowPage } from '../plowPage';
import { onRequestGet as seasonalIndex } from '../../../functions/roads/seasonal/index';
import { onRequestGet as seasonalPage } from '../../../functions/roads/seasonal/[slug]';
import { onRequestGet as plowsPage } from '../../../functions/plows';

const API = 'https://api.test';
const WINTER = new Date('2026-12-19T15:05:00Z');
const SUMMER = new Date('2026-07-01T15:00:00Z');
const notch = seasonalRoadBySlug('smugglers-notch')!;
const lincoln = seasonalRoadBySlug('lincoln-gap')!;
const [lng, lat] = lincoln.lines[0]![0]!;

const closure: VT511ParsedIncident = {
  id: 'vt511-incident-9',
  type: 'HAZARD',
  title: 'Road closed due to washout',
  description: 'Road closed due to washout.',
  location: { lat, lng },
  geometry: null,
  severity: 'MAJOR',
  startTime: null,
  endTime: null,
  source: 'VT 511',
  roadName: 'Lincoln Gap Rd in Lincoln',
  affectedLanes: null,
};

describe('seasonal road pages', () => {
  it('has a page per road, found by its id', () => {
    expect(SEASONAL_PAGE_PATHS).toHaveLength(SEASONAL_ROADS.length + 1);
    expect(SEASONAL_PAGE_PATHS).toContain('/roads/seasonal/smugglers-notch');
    expect(seasonalRoadBySlug('nope')).toBeNull();
    const { lat: fLat, lng: fLng } = seasonalForecastPoint(notch);
    expect(fLat).toBeCloseTo(44.56, 1);
    expect(fLng).toBeCloseTo(-72.79, 1);
  });

  it('answers "is it open?" from the season', () => {
    const html = renderSeasonalRoad(notch, { events: [], fetchedAt: WINTER }, []);
    expect(html).toContain('<title>Is Smugglers&#x27; Notch (VT-108) open? Status now');
    expect(html).toContain('class="status bad"><strong>Closed. Seasonally closed');
    expect(html).toContain('href="/#sel=road:smugglers-notch"');
    expect(html).toContain('None reported right now.');
  });

  it('shows a 511 closure out of season, and says when 511 is down', () => {
    const html = renderSeasonalRoad(lincoln, { events: [closure], fetchedAt: SUMMER }, []);
    expect(html).toContain('Closed. Closed now (Vermont 511 report)');
    expect(html).toContain('Road closed due to washout');

    const down = renderSeasonalRoad(lincoln, { events: null, fetchedAt: SUMMER }, []);
    expect(down).toContain('class="status ok"><strong>Open.');
    expect(down).toContain('VT 511 is unavailable right now, so this status comes from');
  });

  it('lists every road on the index with a count of closed ones', () => {
    const html = renderSeasonalIndex({ events: [], fetchedAt: WINTER });
    for (const r of SEASONAL_ROADS) expect(html).toContain(`href="/roads/seasonal/${r.id}"`);
    expect(html).toMatch(/\d of 8 are closed right now/);
  });
});

const truck = (over: Partial<PlowTruck>): PlowTruck => ({
  id: 't1',
  name: '17917',
  heading: 90,
  lat: 44.476,
  lng: -73.212,
  reportedAt: new Date(WINTER.getTime() - 5 * 60_000).toISOString(),
  trail: [
    [-73.25, 44.476],
    [-73.212, 44.476],
  ],
  ...over,
});

describe('plow page', () => {
  const trucks = [
    truck({}),
    truck({ id: 't2', lat: 44.26, lng: -72.575 }),
    truck({
      id: 't3',
      lat: 44.26,
      lng: -72.575,
      reportedAt: new Date(WINTER.getTime() - 60 * 60_000).toISOString(),
    }),
    truck({ id: 'gone', reportedAt: new Date(WINTER.getTime() - 5 * 3600_000).toISOString() }),
  ];

  it('counts trucks by county, out now and earlier, leaving out finished shifts', () => {
    const rows = plowsByCounty(trucks, WINTER);
    expect(rows.map((r) => [r.county, r.active, r.quiet])).toEqual([
      ['Washington', 1, 1],
      ['Chittenden', 1, 0],
    ]);
    expect(rows[1]!.miles).toBeCloseTo(1.9, 0);
  });

  it('renders the counts, and plain words when no trucks are out or the feed is down', () => {
    const html = renderPlowPage({ trucks, fetchedAt: WINTER });
    expect(html).toContain(
      '2 VTrans plow trucks reported in the last 20 minutes, and 1 more earlier',
    );
    expect(html).toContain(
      '<td>Chittenden<br><span class="small">Near Burlington</span></td><td>1</td>',
    );
    expect(renderPlowPage({ trucks: [], fetchedAt: WINTER })).toContain(
      'No VTrans plow trucks have reported',
    );
    expect(renderPlowPage({ trucks: null, fetchedAt: WINTER })).toContain('isn&#x27;t answering');
  });
});

describe('seasonal and plow functions', () => {
  it('serve pages from the backend, and a 404 for an unknown road', async () => {
    server.use(
      http.get(`${API}/api/vt511/events`, () => HttpResponse.json({ events: [], unavailable: [] })),
      http.get(`${API}/api/plow-trucks`, () => new HttpResponse(null, { status: 502 })),
      graphql.query('SeoForecast', () => HttpResponse.json({ data: { forecast: [] } })),
    );
    const env = { API_URL: API };
    expect((await seasonalIndex({ env })).status).toBe(200);
    const page = await seasonalPage({ env, params: { slug: 'lincoln-gap' } });
    expect(await page.text()).toContain('Is Lincoln Gap Road open?');
    expect((await seasonalPage({ env, params: { slug: 'x' } })).status).toBe(404);
    expect(await (await plowsPage({ env })).text()).toContain('plow feed isn&#x27;t answering');
  });
});
