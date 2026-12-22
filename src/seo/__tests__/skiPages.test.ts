import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { graphql, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import { CORRIDORS } from '../../data/corridors';
import { SKI_AREA_ALIASES, SKI_AREAS } from '../../data/skiAreas';
import type { SkiResort } from '../../services/skiApi';
import { renderSkiArea, renderSkiIndex, roadTo, SKI_PAGE_PATHS, skiAreaBySlug } from '../skiPages';
import { onRequestGet as skiIndex } from '../../../functions/ski/index';
import { onRequestGet as skiPage } from '../../../functions/ski/[slug]';

const NOW = new Date('2026-12-20T15:00:00Z');
const killington = skiAreaBySlug('killington')!;

const resort = (over: Partial<SkiResort>): SkiResort => ({
  id: 'killington',
  name: 'Killington',
  latitude: 43.6046,
  longitude: -72.8197,
  logoUrl: null,
  snowfall24hr: 4,
  snowfallCumulative: 62,
  lastSnowfall: 4,
  liftsOpen: 15,
  liftsTotal: 22,
  trailsOpen: 98,
  trailsTotal: 155,
  tempCurrent: 18,
  tempHigh: 24,
  tempLow: 12,
  baseDepth: 24,
  lastUpdated: NOW.toISOString(),
  status: 'open',
  color: 'green',
  ...over,
});

describe('ski area list', () => {
  it('matches the backend resort list, ids and coordinates', () => {
    const src = readFileSync(join(__dirname, '../../../backend/src/data/resortData.ts'), 'utf8');
    const block = src.split('RESORT_COORDS')[1]!.split('};')[0]!;
    const backend = [
      ...block.matchAll(/'?([^':\n]+?)'?: \{ lat: ([\d.-]+), lon: ([\d.-]+) \}/g),
    ].map((m) => ({
      id: m[1]!.trim().toLowerCase().replace(/\s+/g, '-'),
      lat: +m[2]!,
      lng: +m[3]!,
    }));
    expect(backend.length).toBeGreaterThan(15);
    const pages = backend.filter((b) => !SKI_AREA_ALIASES.includes(b.id));
    expect(SKI_AREAS.map(({ id, lat, lng }) => ({ id, lat, lng }))).toEqual(pages);
  });

  it('points every road at a real corridor, and has a page per area', () => {
    for (const a of SKI_AREAS) if (a.road) expect(roadTo(a), a.id).not.toBeNull();
    expect(roadTo(killington)?.route).toBe('US-4');
    expect(roadTo(skiAreaBySlug('smugglers-notch')!)).toBeNull();
    expect(SKI_PAGE_PATHS).toHaveLength(SKI_AREAS.length + 1);
    expect(CORRIDORS.length).toBeGreaterThan(0);
  });
});

describe('renderSkiArea', () => {
  it('shows a reporting area with conditions, forecast and the road there', () => {
    const html = renderSkiArea(killington, { resorts: [resort({})], fetchedAt: NOW }, [
      {
        name: 'Tonight',
        temperature: 12,
        temperatureUnit: 'F',
        shortForecast: 'Snow showers',
        detailedForecast: 'Snow showers. New snow accumulation of 1 to 3 inches.',
        windSpeed: null,
        windDirection: null,
      },
    ]);
    expect(html).toContain('<title>Killington ski conditions today: snow report');
    expect(html).toContain('Good conditions: 4&quot; of new snow, 98 of 155 trails open');
    expect(html).toContain('<tr><th>Base depth</th><td>24"</td></tr>');
    expect(html).toContain('Forecast near Killington');
    expect(html).toContain('href="/roads/us-4-rutland-woodstock"');
    expect(html).toContain('href="/#sel=ski:killington"');
    expect(html).toContain('href="/ski/pico-mountain"');
  });

  it('says when an area is not reporting, or the feed is down', () => {
    const quiet = resort({
      snowfall24hr: null,
      snowfallCumulative: null,
      lastSnowfall: null,
      baseDepth: null,
      tempCurrent: null,
      liftsOpen: 0,
      liftsTotal: 1,
      trailsOpen: 0,
      trailsTotal: 1,
    });
    expect(renderSkiArea(killington, { resorts: [quiet], fetchedAt: NOW }, [])).toContain(
      "isn't reporting conditions right now",
    );
    expect(renderSkiArea(killington, { resorts: null, fetchedAt: NOW }, [])).toContain(
      "conditions aren't loading",
    );
  });
});

describe('renderSkiIndex', () => {
  it('lists reporting areas first, most new snow first, with a summary', () => {
    const html = renderSkiIndex({
      resorts: [resort({}), resort({ id: 'stowe', name: 'Stowe', snowfall24hr: 7 })],
      fetchedAt: NOW,
    });
    expect(html).toContain('2 of 19 Vermont ski areas are reporting conditions');
    expect(html).toContain('Most new snow in the last 24 hours: 7&quot; at Stowe.');
    expect(html.indexOf('href="/ski/stowe"')).toBeLessThan(html.indexOf('href="/ski/killington"'));
    expect(html.indexOf('href="/ski/killington"')).toBeLessThan(
      html.indexOf('href="/ski/jay-peak"'),
    );
    expect(html).toContain('Not reporting conditions');
  });

  it('hides the Base column when no reporting area has a base depth, and includes theme toggle', () => {
    const html = renderSkiIndex({
      resorts: [resort({ baseDepth: null })],
      fetchedAt: NOW,
    });
    expect(html).not.toContain('<th class="num">Base</th>');
    expect(html).toContain('98/155');
    expect(html).toContain('data-season="winter"');
    expect(html).toContain('id="theme-toggle"');
    expect(html).toContain('mailto:hello@vtliveview.com');
  });
});

describe('ski functions', () => {
  it('serve the list and an area page, and 404 an unknown area', async () => {
    server.use(
      graphql.query('SeoSkiResorts', () =>
        HttpResponse.json({ data: { skiResorts: [resort({})] } }),
      ),
      graphql.query('SeoForecast', () => HttpResponse.json({ data: { forecast: [] } })),
    );
    const env = { API_URL: 'https://api.test' };
    expect(await (await skiIndex({ env })).text()).toContain('1 of 19 Vermont ski areas');
    expect(await (await skiPage({ env, params: { slug: 'Killington' } })).text()).toContain(
      '98 of 155 trails open',
    );
    expect((await skiPage({ env, params: { slug: 'nope' } })).status).toBe(404);
  });
});
