import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { graphql, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import { CORRIDORS } from '../../data/corridors';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import type { VT511ParsedIncident } from '../../services/vt511Api';
import type { RoadData } from '../data';
import {
  corridorBySlug,
  corridorSlug,
  forecastPointFor,
  renderCorridorPage,
  renderRoadsIndex,
  ROAD_PAGE_PATHS,
} from '../roadPages';
import { renderSitemap, SITE_PAGE_PATHS } from '../sitemap';
import { onRequestGet as roadsIndex } from '../../../functions/roads/index';
import { onRequestGet as roadPage } from '../../../functions/roads/[slug]';

const API = 'https://api.test';
const NOW = new Date('2026-12-19T15:05:00Z');
const i89 = CORRIDORS.find((c) => c.id === 'i89-burlington-montpelier')!;

const station = (over: Partial<RoadWeatherStation>): RoadWeatherStation => ({
  id: 'rw1',
  name: 'I-89 Bolton',
  lat: 44.37,
  lng: -72.88,
  roadway: 'I-89',
  direction: null,
  location: null,
  surface: 'Wet',
  pavementTempC: -2,
  airTempC: -4,
  dewPointC: null,
  friction: null,
  precip: null,
  observedAt: NOW.toISOString(),
  ...over,
});

const crash: VT511ParsedIncident = {
  id: 'vt511-incident-1',
  type: 'ACCIDENT',
  title: 'Crash on I-89 <b>northbound</b>',
  description: 'Crash on I-89 <b>northbound</b>. Right lane blocked.',
  location: { lat: 44.37, lng: -72.87 },
  geometry: null,
  severity: 'MAJOR',
  startTime: null,
  endTime: null,
  source: 'VT 511',
  roadName: 'I-89 in Bolton',
  affectedLanes: 'Right lane',
};

const data = (over: Partial<RoadData['sources']> = {}, unavailable: string[] = []): RoadData => ({
  sources: { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], ...over },
  unavailable,
  fetchedAt: NOW,
});

describe('homepage search identity', () => {
  it('publishes the same website identity as the canonical home URL', () => {
    const html = readFileSync(join(__dirname, '../../../index.html'), 'utf8');
    const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLd).not.toBeNull();
    expect(JSON.parse(jsonLd?.[1] ?? '')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'VT LiveView',
      url: 'https://vtliveview.com/',
    });
    expect(html).toContain('<link rel="canonical" href="https://vtliveview.com/" />');
  });
});

describe('homepage links without JavaScript', () => {
  it('reaches the main pages, cameras included', () => {
    const html = readFileSync(join(__dirname, '../../../index.html'), 'utf8');
    for (const path of ['/roads', '/cameras', '/plows', '/ski', '/towns']) {
      expect(html).toContain(`<a href="${path}">`);
    }
  });
});

describe('road page slugs', () => {
  it('makes readable, unique slugs that round-trip', () => {
    expect(corridorSlug(i89)).toBe('i-89-burlington-montpelier');
    const slugs = CORRIDORS.map(corridorSlug);
    expect(new Set(slugs).size).toBe(CORRIDORS.length);
    slugs.forEach((s, i) => {
      expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(corridorBySlug(s)).toBe(CORRIDORS[i]);
    });
    expect(corridorBySlug('nope')).toBeNull();
  });

  it('lists every page in the sitemap, and public/sitemap.xml is up to date', () => {
    const sitemap = readFileSync(join(__dirname, '../../../public/sitemap.xml'), 'utf8');
    expect(sitemap).toBe(renderSitemap());
    for (const path of ROAD_PAGE_PATHS) {
      expect(sitemap).toContain(`<loc>https://vtliveview.com${path}</loc>`);
    }
    expect(new Set(SITE_PAGE_PATHS).size).toBe(SITE_PAGE_PATHS.length);
  });

  it('takes the forecast at the corridor forecast town', () => {
    const { lat, lng } = forecastPointFor(i89);
    expect(lat).toBeGreaterThan(44);
    expect(lng).toBeLessThan(-72);
  });
});

describe('renderCorridorPage', () => {
  it('shows status, stations, reports and forecast, with feed text escaped', () => {
    const html = renderCorridorPage(i89, data({ roadWeather: [station({})], incidents: [crash] }), [
      {
        name: 'Tonight',
        temperature: 18,
        temperatureUnit: 'F',
        shortForecast: 'Snow likely',
        detailedForecast: 'Snow, mainly after 9pm.',
        windSpeed: null,
        windDirection: null,
      },
    ]);
    expect(html).toContain(
      '<title>I-89 accidents and road conditions today: Burlington – Montpelier',
    );
    expect(html).toContain(
      '<link rel="canonical" href="https:&#x2F;&#x2F;vtliveview.com&#x2F;roads&#x2F;i-89-burlington-montpelier">',
    );
    expect(html).toContain('class="status bad"');
    expect(html).toContain('Collision reported: Crash on I-89 &lt;b&gt;northbound&lt;&#x2F;b&gt;');
    expect(html).not.toContain('<b>northbound');
    expect(html).toContain('<td>I-89 Bolton</td><td>28°F</td><td>25°F</td>');
    expect(html).toContain('Snow likely, 18°F');
    expect(html).toContain('href="/#sel=corridor:i89-burlington-montpelier"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('Updated 10:05 AM on Saturday, December 19');
  });

  it('says plainly when a stretch has nothing reported or a feed is down', () => {
    const html = renderCorridorPage(i89, data({}, ['VT 511 reports']), []);
    expect(html).toContain('Limited information — some reports are unavailable');
    expect(html).not.toContain('No problems reported right now');
    expect(html).not.toContain('No VT 511 reports on I-89');
    expect(html).toContain('VT 511 reports are unavailable right now');
    expect(html).toContain('Not available right now: VT 511 reports.');
    expect(renderCorridorPage(i89, data(), [])).toContain('No VT 511 reports on I-89');
    expect(html).not.toContain('Forecast near');
  });
});

describe('VT-103 page', () => {
  const vt103 = corridorBySlug('vt-103-rutland-rockingham')!;

  it('uses the names people search for and lists reports from along the road', () => {
    const chester = {
      ...crash,
      title: 'Crash on VT-103',
      description: 'Crash on VT-103',
      roadName: 'VT-103 in Chester',
      location: { lat: 43.28, lng: -72.6 },
    };
    const mountHolly = station({
      name: 'VT-103 MOUNT HOLLY',
      roadway: 'VT-103',
      lat: 43.45159,
      lng: -72.78669,
    });
    const html = renderCorridorPage(
      vt103,
      data({ incidents: [chester, crash], roadWeather: [mountHolly] }),
      [],
    );
    expect(html).toContain('<title>Route 103 Vermont accidents and road conditions today');
    expect(html).toContain('<h1>VT-103 (Route 103) road conditions and accidents');
    expect(html).toContain('Collision reported: Crash on VT-103');
    expect(html).toContain('VT-103 MOUNT HOLLY');
    expect(html).not.toContain('Crash on I-89');
  });

  it('does not suggest a clear list means nothing happened today', () => {
    expect(renderCorridorPage(vt103, data(), [])).toContain(
      'An accident that has been cleared may no longer be listed',
    );
  });
});

describe('current conditions summary', () => {
  const vt103 = corridorBySlug('vt-103-rutland-rockingham')!;
  const mountHolly = station({
    name: 'VT-103 MOUNT HOLLY',
    roadway: 'VT-103',
    lat: 43.45159,
    lng: -72.78669,
    pavementTempC: 0.1,
  });
  const roadwork = {
    ...crash,
    type: 'CONSTRUCTION' as const,
    title: 'Bridge work',
    roadName: 'VT-103 in Chester',
    location: { lat: 43.28, lng: -72.6 },
  };

  it('answers first, with the date, in words that stand alone', () => {
    const html = renderCorridorPage(
      vt103,
      data({ incidents: [roadwork], roadWeather: [mountHolly] }),
      [],
    );
    expect(html).toContain(
      'As of 10:05 AM on Saturday, December 19, VT-103 (Route 103) between Rutland and Rockingham has no crash, full-closure or hazard reports and 1 construction or lane-closure report. Pavement is 32°F at Mount Holly.',
    );
    expect(html.indexOf('As of 10:05')).toBeLessThan(html.indexOf('class="status'));
  });

  it('counts a crash instead of saying there are none', () => {
    const html = renderCorridorPage(i89, data({ incidents: [crash] }), []);
    expect(html).toContain('between Burlington and Montpelier has 1 crash report.');
    expect(html).not.toContain('no crash,');
  });

  it('never says there are none when VT 511 is down', () => {
    const html = renderCorridorPage(
      vt103,
      data({ roadWeather: [mountHolly] }, ['VT 511 reports']),
      [],
    );
    expect(html).not.toContain('no crash,');
    expect(html).toContain('there is limited information for VT-103');
    expect(html).toContain('crashes and closures may be missing');
  });

  it('reads naturally for a mountain pass', () => {
    const pass = corridorBySlug('vt-17-appalachian-gap')!;
    expect(renderCorridorPage(pass, data(), [])).toContain('VT-17 (Route 17) over Appalachian Gap');
  });
});

describe('renderRoadsIndex', () => {
  it('names VT 511 without passing for the official service', () => {
    const html = renderRoadsIndex(data());
    expect(html).toContain('not run by VTrans or VT 511');
    expect(html).toContain('href="https://newengland511.org"');
  });

  it('lists every corridor with its status and the notable statewide reports', () => {
    const roadwork = { ...crash, id: 'w', type: 'CONSTRUCTION' as const, title: 'Paving' };
    const html = renderRoadsIndex(
      data({
        roadWeather: [station({}), station({ id: 'b', pavementTempC: 3 })],
        incidents: [crash, roadwork],
      }),
    );
    for (const c of CORRIDORS) expect(html).toContain(`href="/roads/${corridorSlug(c)}"`);
    expect(html).toContain('at or below freezing at 1 of 2');
    expect(html).toContain(
      '1 crash, closure, hazard or flooding report statewide, plus 1 construction',
    );
    expect(html).not.toContain('Paving');
  });
});

describe('road page functions', () => {
  const backend = (): void => {
    server.use(
      http.get(`${API}/api/road-weather`, () => HttpResponse.json({ stations: [station({})] })),
      http.get(`${API}/api/cameras`, () =>
        HttpResponse.json({
          cameras: [
            {
              id: 'cam1',
              name: 'I-89 Exit 11',
              lat: 44.4,
              lng: -72.95,
              roadway: 'I-89',
              direction: null,
              online: true,
            },
          ],
        }),
      ),
      http.get(`${API}/api/highway-signs`, () => HttpResponse.json({ signs: [] })),
      http.get(`${API}/api/vt511/events`, () =>
        HttpResponse.json({ events: [crash], unavailable: [] }),
      ),
      http.get(`${API}/api/rivers`, () => new HttpResponse(null, { status: 502 })),
      graphql.query('SeoAlerts', () => HttpResponse.json({ data: { mergedAlerts: [] } })),
      graphql.query('SeoForecast', () => HttpResponse.json({ data: { forecast: [] } })),
    );
  };

  it('does not call a 511 outage a quiet day on /roads', () => {
    const html = renderRoadsIndex(data({}, ['VT 511 reports']));
    expect(html).toContain('class="tone warn">Limited');
    expect(html).not.toContain('class="tone ok">');
    expect(html).not.toContain('0 crash');
    expect(html).not.toContain('None reported on VT 511');
    expect(html).toContain('VT 511 reports are unavailable right now');
  });

  it('renders /roads from the backend, naming feeds that failed', async () => {
    backend();
    const res = await roadsIndex({ env: { API_URL: API } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('Vermont road conditions right now');
    expect(html).toContain('Not available right now: river flooding.');
    expect(html).toContain('1 crash, closure, hazard or flooding report statewide');
  });

  it('renders a road page, and a noindex 404 for an unknown road', async () => {
    backend();
    const res = await roadPage({
      env: { API_URL: API },
      params: { slug: 'I-89-Burlington-Montpelier' },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Collision reported');
    expect(html).toContain('href="/#sel=camera:cam1"');

    const missing = await roadPage({ env: { API_URL: API }, params: { slug: 'route-66' } });
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('<meta name="robots" content="noindex">');
  });
});
