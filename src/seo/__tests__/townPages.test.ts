import { graphql, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import type { AlertFeature } from '../../types/detailPanel';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import type { RoadData } from '../data';
import {
  placeOf,
  renderTownIndex,
  renderTownPage,
  TOWN_PAGE_PATHS,
  TOWN_PAGES,
  townBySlug,
  type TownData,
} from '../townPages';
import { onRequestGet as townPage } from '../../../functions/towns/[slug]';
import { onRequestGet as townIndex } from '../../../functions/towns/index';

const NOW = new Date('2026-12-21T15:00:00Z');
const stowe = townBySlug('stowe')!;
const { lat, lng } = placeOf(stowe);

const box = (d: number): AlertFeature['geometry'] => ({
  type: 'Polygon',
  coordinates: [
    [
      [lng - d, lat - d],
      [lng + d, lat - d],
      [lng + d, lat + d],
      [lng - d, lat + d],
      [lng - d, lat - d],
    ],
  ],
});

const alert: AlertFeature = {
  type: 'Feature',
  properties: {
    event: 'Winter Storm Warning',
    headline: 'Winter Storm Warning until 7 PM <Tuesday>',
    areaDesc: 'Lamoille',
  },
  geometry: box(0.1),
};

const station = (over: Partial<RoadWeatherStation>): RoadWeatherStation => ({
  id: 'rw1',
  name: 'VT-100 Stowe',
  lat: lat + 0.02,
  lng: lng,
  roadway: 'VT-100',
  direction: null,
  location: null,
  surface: 'Snow',
  pavementTempC: -3,
  airTempC: -6,
  dewPointC: null,
  friction: null,
  precip: null,
  observedAt: NOW.toISOString(),
  ...over,
});

const road = (over: Partial<RoadData['sources']> = {}): RoadData => ({
  sources: { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], ...over },
  unavailable: [],
  fetchedAt: NOW,
});

const data = (over: Partial<TownData> = {}): TownData => ({
  road: road(),
  current: null,
  outlook: null,
  forecast: [],
  ski: [],
  creemees: [],
  ...over,
});

describe('town list', () => {
  it('has a known town row, unique slug and county for every page', () => {
    expect(new Set(TOWN_PAGES.map((t) => t.slug)).size).toBe(TOWN_PAGES.length);
    for (const t of TOWN_PAGES) expect(placeOf(t).county, t.slug).not.toBe('');
    expect(placeOf(townBySlug('st-albans')!).county).toBe('Franklin');
    expect(TOWN_PAGE_PATHS).toHaveLength(TOWN_PAGES.length + 1);
    expect(townBySlug('nowhere')).toBeNull();
  });

  it('lists towns by county on the index', () => {
    const html = renderTownIndex();
    expect(html).toContain('<h2>Lamoille County</h2>');
    for (const t of TOWN_PAGES) expect(html).toContain(`href="/towns/${t.slug}"`);
  });
});

describe('renderTownPage', () => {
  it('leads with the alerts covering the town, then weather, roads and nearby places', () => {
    const html = renderTownPage(
      stowe,
      data({
        road: road({
          alerts: [
            alert,
            { ...alert, properties: { ...alert.properties, event: 'Far Away' }, geometry: null },
          ],
          roadWeather: [station({}), station({ id: 'far', name: 'Far', lat: lat + 1 })],
          cameras: [
            {
              id: 'cam1',
              name: 'VT-100 Stowe Village',
              lat,
              lng,
              roadway: 'VT-100',
              direction: null,
              online: true,
            },
          ],
        }),
        current: {
          temperature: 21,
          temperatureUnit: 'F',
          description: 'Light Snow',
          windSpeed: '10 mph',
          windDirection: 'NW',
          humidity: 88,
          timestamp: NOW.toISOString(),
          stationName: 'Morrisville-Stowe State Airport',
          icon: null,
        },
        outlook: {
          hours: 24,
          snowIn: 6,
          iceIn: 0,
          snowStart: null,
          snowEnd: null,
          heaviestStart: null,
          heaviestEnd: null,
          minWindChillF: 2,
          maxGustMph: null,
          updatedAt: null,
        },
        creemees: [
          {
            id: 'c1',
            name: 'Village Creemee',
            town: 'Stowe',
            latitude: lat,
            longitude: lng,
            featured: false,
          },
        ],
      }),
    );
    expect(html).toContain('<title>Stowe, VT weather and road conditions now');
    expect(html).toContain('<strong>Winter Storm Warning in effect</strong>');
    expect(html).toContain('until 7 PM &lt;Tuesday&gt;');
    expect(html).not.toContain('Far Away');
    expect(html).toContain('<strong>21°F, Light Snow</strong>, wind NW 10 mph, humidity 88%');
    expect(html).toContain('About 6″ of snow, wind chill as low as 2°F.');
    expect(html).toContain('href="/roads/vt-100-waterbury-stowe"');
    expect(html).toContain('<td>VT-100 Stowe<br>');
    expect(html).not.toContain('<td>Far<br>');
    expect(html).toContain('href="/#sel=camera:cam1"');
    expect(html).toContain('href="/ski/stowe"');
    expect(html).toContain('href="/roads/seasonal/smugglers-notch"');
    expect(html).toContain('href="/creemees#c1"');
    expect(html).toContain('href="/#map=11/');
    expect(html).toContain('Winter Storm Warning in effect. Forecast');
  });

  it('says there are no alerts, and when 511 is down', () => {
    const html = renderTownPage(
      stowe,
      data({ road: { ...road(), unavailable: ['VT 511 reports'] } }),
    );
    expect(html).toContain('No weather alerts for Stowe right now.');
    expect(html).toContain('VT 511 reports are unavailable right now.');
    expect(html).not.toContain('Right now</h2>');
  });
});

describe('town functions', () => {
  it('serve a town page from cacheable GET requests, the index, and a 404', async () => {
    const methods = new Set<string>();
    server.use(
      http.get('https://api.test/api/*', () => HttpResponse.json({})),
      graphql.operation(({ request, operationName }) => {
        methods.add(request.method);
        if (operationName === 'SeoCurrent') {
          return HttpResponse.json({
            data: {
              currentWeather: {
                temperature: -3,
                temperatureUnit: 'C',
                description: 'Cloudy',
                windSpeed: null,
                windDirection: null,
                humidity: null,
                timestamp: NOW.toISOString(),
                stationName: null,
                icon: null,
              },
            },
          });
        }
        return HttpResponse.json({ errors: [{ message: 'not mocked' }] });
      }),
    );
    const env = { API_URL: 'https://api.test' };
    const res = await townPage({ env, params: { slug: 'Stowe' } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<strong>27°F, Cloudy</strong>');
    expect([...methods]).toEqual(['GET']);
    expect(townIndex().status).toBe(200);
    expect((await townPage({ env, params: { slug: 'atlantis' } })).status).toBe(404);
  });
});
