import { describe, expect, it } from 'vitest';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { server } from '../../test/msw.js';
import { loadJson } from '../../__fixtures__/load.js';
import { buildServer } from '../../app.js';
import {
  createPowerOutageService,
  GMP_BOUNDARIES_URL,
  GMP_FORECAST_URL,
  GMP_INCIDENTS_URL,
  GMP_PLANNED_URL,
  GMP_TOWNS_URL,
  normalizeTownKey,
  parseGmpBoundaries,
  parseGmpIncidents,
  parseGmpPlanned,
  parseGmpTownTotals,
  parseVtoTowns,
  parseVtoUtilities,
  VTOUTAGES_TOWNS_URL,
  VTOUTAGES_UTILITIES_URL,
} from '../powerOutages.js';

const vtoTowns = loadJson<JsonBodyType>('outages/vtoutages-towns.json');
const vtoUtils = loadJson<JsonBodyType>('outages/vtoutages-utilities.json');
const gmpIncidents = loadJson<JsonBodyType>('outages/gmp-incidents.geojson');
const gmpBoundaries = loadJson<JsonBodyType>('outages/gmp-boundaries.geojson');
const gmpTowns = loadJson<JsonBodyType>('outages/gmp-towns.json');
const gmpPlanned = loadJson<JsonBodyType>('outages/gmp-planned.json');
const gmpForecast = loadJson<JsonBodyType>('outages/gmp-forecast.json');

const pathOf = (url: string): string => url.split('?')[0]!;

function installHappyHandlers() {
  server.use(
    http.get(pathOf(VTOUTAGES_TOWNS_URL), () => HttpResponse.json(vtoTowns)),
    http.get(pathOf(VTOUTAGES_UTILITIES_URL), () => HttpResponse.json(vtoUtils)),
    http.get(pathOf(GMP_INCIDENTS_URL), () => HttpResponse.json(gmpIncidents)),
    http.get(pathOf(GMP_BOUNDARIES_URL), () => HttpResponse.json(gmpBoundaries)),
    http.get(pathOf(GMP_TOWNS_URL), () => HttpResponse.json(gmpTowns)),
    http.get(pathOf(GMP_PLANNED_URL), () => HttpResponse.json(gmpPlanned)),
    http.get(GMP_FORECAST_URL, () => HttpResponse.json(gmpForecast)),
  );
}

describe('powerOutages parsers', () => {
  it('normalizes town keys across St./Saint and Rutland conventions', () => {
    expect(normalizeTownKey('St. Albans Town')).toBe('saint albans town');
    expect(normalizeTownKey('Saint Johnsbury')).toBe('saint johnsbury');
    expect(normalizeTownKey('Rutland')).toBe('rutland town');
    expect(normalizeTownKey('Rutland City')).toBe('rutland city');
  });

  it('parses vtoutages utilities and strips unsafe URLs', () => {
    const parsed = parseVtoUtilities([
      {
        code: 'gmp',
        name: 'GMP',
        totalCustomers: '42',
        totalEvents: '2',
        asOfDate: '2026-10-16T15:55:00.000Z',
        url: 'javascript:alert(1)',
        trending1Hour: 10,
      },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      code: 'gmp',
      name: 'GMP',
      customersOut: 42,
      events: 2,
      url: null,
      trending: { h1: 10, h3: null, h6: null, h24: null },
    });
  });

  it('filters zero-outage towns and merges GMP total customer counts', () => {
    const towns = parseVtoTowns(
      vtoTowns,
      new Map([['danville', { totalCustomers: 1120, affectedPercent: 1.1 }]]),
    );
    expect(towns.map((t) => t.name)).toEqual(['Danville', 'Cambridge']);
    expect(towns[0]?.totalCustomers).toBe(1120);
    expect(towns[0]?.affectedPercent).toBe(1.1);
    expect(towns[1]?.totalCustomers).toBeNull();
  });

  it('uses the GMP percentage instead of dividing all utility outages by GMP customers', () => {
    const towns = parseVtoTowns(
      [{ code: 'danville', name: 'Danville', totalCustomers: 30 }],
      parseGmpTownTotals([{ town_name: 'Danville', total_customers: 100, affected_percent: 12 }]),
    );
    expect(towns[0]).toMatchObject({
      customersOut: 30,
      totalCustomers: 100,
      affectedPercent: 12,
    });
    const missing = parseGmpTownTotals([{ town_name: 'Danville', total_customers: 100 }]);
    expect(missing.get('danville')?.affectedPercent).toBeNull();
  });

  it('merges multi-piece GMP boundaries into a MultiPolygon and strips crew_name', () => {
    const bnd = parseGmpBoundaries({
      features: [
        {
          properties: { incidentId: '1030124' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-72.16, 44.42],
                [-72.12, 44.42],
                [-72.12, 44.4],
                [-72.16, 44.42],
              ],
            ],
          },
        },
        {
          properties: { incidentId: '1030124' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-72.11, 44.42],
                [-72.09, 44.42],
                [-72.09, 44.4],
                [-72.11, 44.42],
              ],
            ],
          },
        },
      ],
    });
    expect(bnd.get('1030124')?.type).toBe('MultiPolygon');

    const incidents = parseGmpIncidents(gmpIncidents, bnd);
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({
      id: '1030124',
      town: 'Danville',
      customersAffected: 12,
      status: 'CREW_ASSIGNED',
      etor: '2026-10-16T18:30:00-04:00',
    });
    expect('crew_name' in (incidents[0] as unknown as Record<string, unknown>)).toBe(false);
    expect(incidents[0]?.boundary?.type).toBe('MultiPolygon');
  });

  it('filters out draft and unpublished GMP planned outages', () => {
    const planned = parseGmpPlanned(gmpPlanned);
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({
      id: '117',
      location: 'Shelburne',
      reason: 'Equipment Maintenance',
      customersByTown: { SHELBURNE: 3 },
    });
  });
});

describe('createPowerOutageService', () => {
  it('merges vtoutages.org statewide data with GMP GeoJSON enrichment', async () => {
    installHappyHandlers();
    const svc = createPowerOutageService('VT-Liveview-Test/1.0');
    const data = await svc.get();

    expect(data.summary).toMatchObject({
      totalCustomersOut: 18,
      affectedTowns: 2,
      activeEvents: 2,
      gmpEnriched: true,
      gmpOutlook: 'Calm, low outages anticipated.',
      updatedAt: '2026-10-16T15:56:00.000Z',
    });
    expect(data.utilities).toHaveLength(4);
    expect(data.towns.map((t) => t.name)).toEqual(['Danville', 'Cambridge']);
    expect(data.gmpIncidents).toHaveLength(1);
    expect(data.gmpIncidents[0]?.boundary?.type).toBe('Polygon');
    expect(data.gmpPlanned).toHaveLength(1);
  });

  it('rejects invalid required town feeds rather than reporting no local outages', async () => {
    const invalidFeeds: JsonBodyType[] = [
      { error: 'temporarily unavailable' },
      [],
      [{ code: 'danville', name: 'Danville', totalCustomers: '' }],
      [{ code: 'danville', name: 'Danville', totalCustomers: 'invalid' }],
    ];
    for (const body of invalidFeeds) {
      installHappyHandlers();
      server.use(http.get(pathOf(VTOUTAGES_TOWNS_URL), () => HttpResponse.json(body)));
      const svc = createPowerOutageService('VT-Liveview-Test/1.0');
      await expect(svc.get()).rejects.toThrow('missing or invalid town data');
    }
  });

  it('accepts genuine zero-outage town reports', async () => {
    installHappyHandlers();
    server.use(
      http.get(pathOf(VTOUTAGES_TOWNS_URL), () =>
        HttpResponse.json([{ code: 'addison', name: 'Addison', totalCustomers: '0' }]),
      ),
    );
    const svc = createPowerOutageService('VT-Liveview-Test/1.0');
    const snapshot = await svc.get();
    expect(snapshot.towns).toEqual([]);
  });

  it('degrades cleanly to vtoutages.org baseline when GMP endpoints fail', async () => {
    server.use(
      http.get(pathOf(VTOUTAGES_TOWNS_URL), () => HttpResponse.json(vtoTowns)),
      http.get(pathOf(VTOUTAGES_UTILITIES_URL), () => HttpResponse.json(vtoUtils)),
      http.get(pathOf(GMP_INCIDENTS_URL), () => new HttpResponse(null, { status: 503 })),
      http.get(pathOf(GMP_BOUNDARIES_URL), () => new HttpResponse(null, { status: 503 })),
      http.get(pathOf(GMP_TOWNS_URL), () => new HttpResponse(null, { status: 503 })),
      http.get(pathOf(GMP_PLANNED_URL), () => new HttpResponse(null, { status: 503 })),
      http.get(GMP_FORECAST_URL, () => new HttpResponse(null, { status: 503 })),
    );
    const svc = createPowerOutageService('VT-Liveview-Test/1.0');
    const data = await svc.get();

    expect(data.summary.totalCustomersOut).toBe(18);
    expect(data.summary.gmpEnriched).toBe(false);
    expect(data.summary.gmpOutlook).toBeNull();
    expect(data.towns).toHaveLength(2);
    expect(data.gmpIncidents).toEqual([]);
    expect(data.gmpPlanned).toEqual([]);
  });

  it('serves GET /api/power-outages with public cache headers and 502 on primary failure', async () => {
    installHappyHandlers();
    const app = await buildServer({ logger: false });
    try {
      const ok = await app.inject({ method: 'GET', url: '/api/power-outages' });
      expect(ok.statusCode).toBe(200);
      expect(ok.headers['cache-control']).toBe('public, max-age=180');
      const body = ok.json<{ summary: { totalCustomersOut: number }; gmpIncidents: unknown[] }>();
      expect(body.summary.totalCustomersOut).toBe(18);
      expect(body.gmpIncidents).toHaveLength(1);
    } finally {
      await app.close();
    }

    server.use(
      http.get(pathOf(VTOUTAGES_TOWNS_URL), () => new HttpResponse(null, { status: 503 })),
      http.get(pathOf(VTOUTAGES_UTILITIES_URL), () => new HttpResponse(null, { status: 503 })),
    );
    const failingApp = await buildServer({ logger: false });
    try {
      const fail = await failingApp.inject({ method: 'GET', url: '/api/power-outages' });
      expect(fail.statusCode).toBe(502);
    } finally {
      await failingApp.close();
    }
  });
});
