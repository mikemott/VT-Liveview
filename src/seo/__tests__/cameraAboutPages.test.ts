import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import type { TrafficCamera } from '../../services/cameraApi';
import { loadRoadData } from '../data';
import { renderCamerasPage, sortRoadways } from '../cameraPage';
import { renderAboutPage } from '../aboutPage';
import { onRequestGet as camerasHandler } from '../../../functions/cameras';
import { onRequestGet as regionHandler } from '../../../functions/cameras/[region]';
import { CAMERA_REGIONS } from '../cameraRegions';
import { VT_COUNTIES } from '../../data/vtTowns';
import { onRequestGet as aboutHandler } from '../../../functions/about';

const NOW = new Date('2026-12-22T15:00:00Z');
const API = 'https://api.test';

const CAMS: TrafficCamera[] = [
  {
    id: 'I-89 NB Berlin',
    name: 'I-89 NB Berlin',
    lat: 44.21,
    lng: -72.58,
    roadway: 'I-89',
    direction: 'North',
    online: true,
  },
  {
    id: 'I-91 SB Brattleboro',
    name: 'I-91 SB <script>Brattleboro</script>',
    lat: 42.86,
    lng: -72.56,
    roadway: 'I-91',
    direction: 'South',
    online: true,
  },
  {
    id: 'VT-108 Notch',
    name: 'VT-108 Notch',
    lat: 44.56,
    lng: -72.79,
    roadway: 'VT-108',
    direction: 'North',
    online: false,
  },
];

describe('/cameras page', () => {
  it('sorts roadways with interstates first, then US, then VT, then Other', () => {
    expect(sortRoadways(['VT-100', 'US-7', 'Other roads', 'I-91', 'I-89', 'US-2'])).toEqual([
      'I-89',
      'I-91',
      'US-2',
      'US-7',
      'VT-100',
      'Other roads',
    ]);
  });

  it('renders grouped online cameras with filter pills, escapes HTML, and lists offline cameras', () => {
    const html = renderCamerasPage({ cameras: CAMS, api: API, fetchedAt: NOW });
    expect(html).toContain('Vermont live traffic cameras');
    expect(html).toContain('Tri-State');
    expect(html).toContain('/cameras?road=I-89');
    expect(html).toContain('/cameras?road=I-91');
    expect(html).toContain('I-89 NB Berlin');
    expect(html).toContain('I-91 SB &lt;script&gt;Brattleboro&lt;&#x2F;script&gt;');
    expect(html).not.toContain('<script>Brattleboro</script>');
    expect(html).toContain('Currently offline (1)');
    expect(html).toContain('VT-108 Notch');
    expect(html).toContain('id="cam-search"');
    expect(html).toContain('id="cam-tl-dialog"');
    expect(html).toContain('data-tl-id="I-89 NB Berlin"');
  });

  it('filters to a single highway via ?road= and handles handler requests', async () => {
    server.use(http.get(`${API}/api/cameras`, () => HttpResponse.json({ cameras: CAMS })));
    const res = await camerasHandler({
      request: new Request('https://vtliveview.com/cameras?road=I-89'),
      env: { API_URL: API },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Vermont live traffic cameras: I-89');
    expect(html).toContain('I-89 NB Berlin');
    expect(html).not.toContain('I-91 SB &lt;script&gt;');
  });

  it('renders a clear fallback when the camera feed is unavailable', () => {
    const html = renderCamerasPage({ cameras: null, api: API, fetchedAt: NOW });
    expect(html).toContain("isn't answering right now");
  });
});

describe('/cameras/<region> pages', () => {
  it('puts every county in exactly one region', () => {
    expect(CAMERA_REGIONS.flatMap((r) => r.counties).sort()).toEqual([...VT_COUNTIES].sort());
  });

  it('shows only the cameras in that region, with its own title and canonical', async () => {
    server.use(http.get(`${API}/api/cameras`, () => HttpResponse.json({ cameras: CAMS })));
    const get = (region: string) => regionHandler({ env: { API_URL: API }, params: { region } });
    const south = await (await get('southern-vermont')).text();
    expect(south).toContain('<title>Southern Vermont webcams');
    expect(south).toContain('cameras&#x2F;southern-vermont">');
    expect(south).toContain('data-tl-id="I-91 SB Brattleboro"');
    expect(south).not.toContain('I-89 NB Berlin');
    expect(await (await get('central-vermont')).text()).toContain('I-89 NB Berlin');
  });

  it('serves a noindex 404 for an unknown region', async () => {
    const res = await regionHandler({ env: { API_URL: API }, params: { region: 'ohio' } });
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('content="noindex"');
  });
});

describe('/about page', () => {
  it('renders data sources, refresh intervals, privacy note, and contact email', async () => {
    const html = renderAboutPage(NOW);
    expect(html).toContain('About VT LiveView');
    expect(html).toContain('VTrans Road Weather (RWIS)');
    expect(html).toContain('Tri-State');
    expect(html).toContain('https://nec-por.ne-compass.com/DeveloperPortal/');
    expect(html).toContain('hello@vtliveview.com');
    expect(html).toContain('Conditions near me');
    expect(html).toContain('Mike Mott');
    expect(html).toContain('not run by VTrans');

    const res = aboutHandler();
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Data sources &amp; refresh intervals');
  });
});

describe('SSR loadRoadData retry resilience', () => {
  it('retries once on a transient 502 from /api/road-weather so SSR stays in sync with the map', async () => {
    let rwCalls = 0;
    server.use(
      http.get(`${API}/api/road-weather`, () => {
        rwCalls++;
        if (rwCalls === 1) return new HttpResponse(null, { status: 502 });
        return HttpResponse.json({
          stations: [
            {
              id: 'rw-1',
              name: 'I-89 Berlin',
              lat: 44.21,
              lng: -72.58,
              roadway: 'I-89',
              direction: 'North',
              location: null,
              surface: 'Wet',
              pavementTempC: -1,
              airTempC: 0,
              dewPointC: -2,
              friction: 0.7,
              precip: null,
              observedAt: NOW.toISOString(),
            },
          ],
        });
      }),
      http.get(`${API}/api/cameras`, () => HttpResponse.json({ cameras: [] })),
      http.get(`${API}/api/highway-signs`, () => HttpResponse.json({ signs: [] })),
      http.get(`${API}/api/vt511/events`, () => HttpResponse.json({ events: [], unavailable: [] })),
      http.get(`${API}/api/rivers`, () => HttpResponse.json({ gauges: [] })),
      http.get(`${API}/graphql`, () => HttpResponse.json({ data: { mergedAlerts: [] } })),
    );

    const road = await loadRoadData(API);
    expect(rwCalls).toBe(2);
    expect(road.sources.roadWeather).toHaveLength(1);
    expect(road.unavailable).not.toContain('road temperatures');
  });
});
