import { graphql, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import type { CreemeeStand } from '../../services/creemeeApi';
import { countyOf, inSeason, renderCreemeePage } from '../creemeePage';
import { onRequestGet as creemees } from '../../../functions/creemees';

const stand = (over: Partial<CreemeeStand>): CreemeeStand => ({
  id: 'morse-farm',
  name: 'Morse Farm Maple Sugarworks',
  town: 'Montpelier',
  latitude: 44.2865,
  longitude: -72.5434,
  description: 'Maple creemees & sugaring <since 1782>.',
  specialties: ['Maple Creemee'],
  featured: true,
  ...over,
});

const JULY = new Date('2026-07-04T16:00:00Z');
const DECEMBER = new Date('2026-12-21T16:00:00Z');

describe('countyOf', () => {
  it('finds the county by town, by location for villages, and flags stands over the line', () => {
    expect(countyOf(stand({}))).toBe('Washington');
    expect(countyOf(stand({ town: 'North Ferrisburgh', latitude: 44.25, longitude: -73.25 }))).toBe(
      'Addison',
    );
    expect(countyOf(stand({ town: 'Piermont, NH', latitude: 43.97, longitude: -72.08 }))).toBe(
      'Just over the line',
    );
  });
});

describe('renderCreemeePage', () => {
  const stands = [
    stand({}),
    stand({
      id: 'a',
      name: 'Allenholm Farm',
      town: 'South Hero',
      latitude: 44.65,
      longitude: -73.3,
      featured: false,
      specialties: [],
    }),
    stand({
      id: 'nh',
      name: 'Over the River',
      town: 'Piermont, NH',
      latitude: 43.97,
      longitude: -72.08,
      featured: false,
    }),
  ];

  it('groups stands by county, escapes text and links each to the map and directions', () => {
    const html = renderCreemeePage({ stands, fetchedAt: JULY });
    expect(html).toContain('These are 3 stands around the state, by county.');
    expect(html).toContain('<h2 id="grand-isle">Grand Isle County</h2>');
    expect(html).toContain('<h2 id="just-over-the-line">Just over the line</h2>');
    expect(html.indexOf('id="washington"')).toBeLessThan(html.indexOf('id="just-over-the-line"'));
    expect(html).toContain('Maple creemees &amp; sugaring &lt;since 1782&gt;.');
    expect(html).toContain('href="/#sel=creemee:morse-farm"');
    expect(html).toContain('44.28650,-72.54340');
    expect(html).toContain('creemee season: most stands are open');
  });

  it('warns that stands close in winter, and says when the list is down', () => {
    expect(inSeason(DECEMBER)).toBe(false);
    expect(renderCreemeePage({ stands, fetchedAt: DECEMBER })).toContain(
      'Most creemee stands close for the winter',
    );
    expect(renderCreemeePage({ stands: null, fetchedAt: JULY })).toContain('isn\u2019t loading');
  });

  it('is served from the backend', async () => {
    server.use(
      graphql.query('SeoCreemees', () => HttpResponse.json({ data: { creemeeStands: stands } })),
    );
    const res = await creemees({ env: { API_URL: 'https://api.test' } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Allenholm Farm');
  });
});
