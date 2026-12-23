import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw.js';
import { loadJson, loadText } from '../../__fixtures__/load.js';
import { upstreamHandlers } from '../../test/upstreamHandlers.js';
import {
  createSnowService,
  DEPTH_URL,
  mergeReports,
  parseDepth,
  parseStatement,
  REPORT_MAX_AGE_HOURS,
} from '../snow.js';

const NOW = new Date('2026-12-21T18:00:00Z');

describe('parseStatement', () => {
  it('reads snowfall from the METADATA lines, in Vermont time', () => {
    const reports = parseStatement(loadText('noaa/pns/btv-2.txt'));
    expect(reports).toEqual([
      {
        place: '',
        county: 'Chittenden',
        state: 'VT',
        lat: 44.627457281867,
        lng: -73.041377390288,
        amount: 3.6,
        kind: 'storm',
        source: 'NWS Employee',
        observedAt: '2026-12-21T13:42:00.000Z',
      },
      expect.objectContaining({ place: 'Williston', amount: 2.3, kind: '24h' }),
      expect.objectContaining({ county: 'Lamoille', amount: 4.4, kind: 'storm' }),
    ]);
  });

  it('skips snow depth, unreadable amounts and reports outside the area', () => {
    expect(parseStatement(loadText('noaa/pns/btv-1.txt')).map((r) => r.amount)).toEqual([2.3, 1]);
    expect(parseStatement(loadText('noaa/pns/aly-1.txt')).map((r) => r.state)).toEqual(['VT']);
    expect(parseStatement('No metadata here')).toEqual([]);
  });
});

describe('mergeReports', () => {
  it('keeps one copy of a repeated report, newest first, from the last 36 hours', () => {
    const merged = mergeReports(
      [
        parseStatement(loadText('noaa/pns/btv-2.txt')),
        parseStatement(loadText('noaa/pns/btv-1.txt')),
      ],
      NOW,
    );
    expect(merged.map((r) => r.amount)).toEqual([4.4, 3.6, 2.3, 1]);
    const later = new Date(NOW.getTime() + REPORT_MAX_AGE_HOURS * 3600_000);
    expect(mergeReports([merged], later)).toEqual([]);
  });
});

describe('parseDepth', () => {
  it('converts the analysis from metres to inches, with its valid time', () => {
    expect(parseDepth(loadJson('nohrsc/identify.json'))).toEqual({
      depthIn: 6.7,
      validTime: '2026-12-21T12:00:00.000Z',
    });
    expect(parseDepth({ results: [] })).toEqual({ depthIn: null, validTime: null });
  });
});

describe('createSnowService', () => {
  it('reads both offices, skipping statements older than 36 hours', async () => {
    server.use(...upstreamHandlers);
    const snow = createSnowService('test', () => NOW);
    const reports = await snow.getReports();
    expect(reports.map((r) => `${r.state} ${r.amount}`)).toEqual([
      'VT 4.4',
      'VT 3.6',
      'VT 0.5',
      'VT 2.3',
      'VT 1',
    ]);
  });

  it('still answers when one office is down, and fails when both are', async () => {
    server.use(
      // The first matching handler wins: the outage, then the fixtures
      http.get(
        'https://api.weather.gov/products/types/PNS/locations/ALY',
        () => new HttpResponse(null, { status: 503 }),
      ),
      ...upstreamHandlers,
    );
    expect((await createSnowService('test', () => NOW).getReports()).length).toBe(4);
    server.use(
      http.get(
        'https://api.weather.gov/products/types/PNS/locations/:office',
        () => new HttpResponse(null, { status: 503 }),
      ),
    );
    await expect(createSnowService('test', () => NOW).getReports()).rejects.toThrow(/unavailable/);
  });

  it('rejects when all recent product fetches fail despite successful lists', async () => {
    server.use(
      http.get(
        'https://api.weather.gov/products/:id',
        () => new HttpResponse(null, { status: 503 }),
      ),
      ...upstreamHandlers,
    );
    await expect(createSnowService('test', () => NOW).getReports()).rejects.toThrow(/unavailable/);
  });

  it('accepts genuinely empty lists and rejects malformed lists', async () => {
    server.use(
      http.get('https://api.weather.gov/products/types/PNS/locations/:office', () =>
        HttpResponse.json({ '@graph': [] }),
      ),
    );
    await expect(createSnowService('test', () => NOW).getReports()).resolves.toEqual([]);
    server.use(
      http.get('https://api.weather.gov/products/types/PNS/locations/:office', () =>
        HttpResponse.json({ error: 'upstream unavailable' }),
      ),
    );
    await expect(createSnowService('test', () => NOW).getReports()).rejects.toThrow(/unavailable/);
  });

  it('caches depth by rounded point', async () => {
    let calls = 0;
    server.use(
      http.get(DEPTH_URL, () => {
        calls++;
        return HttpResponse.json(loadJson('nohrsc/identify.json'));
      }),
    );
    const snow = createSnowService('test', () => NOW);
    expect((await snow.getDepth(44.5437, -72.8143)).depthIn).toBe(6.7);
    await snow.getDepth(44.5441, -72.8139);
    expect(calls).toBe(1);
  });
});
