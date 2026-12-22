import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw';
import { fetchPowerOutages, type PowerOutagesSnapshot } from '../../services/powerOutageApi';
import {
  findTownCenter,
  findTownPolygon,
  formatEtor,
  formatIncidentStatus,
  gmpIncidentAtPoint,
  incidentsForTown,
  isUtilityReportStale,
  normalizeTownName,
  outageCustomerSeverity,
  outageLevel,
  outageToneVars,
  plannedForTown,
  shouldAutoShowOutages,
  utilityAtPoint,
} from '../powerOutages';
import { buildLocationContext } from '../locationContext';
import { rightNowItems } from '../rightNow';
import { buildUrlHash, parseUrlState } from '../urlState';

function makeSnapshot(overrides?: Partial<PowerOutagesSnapshot>): PowerOutagesSnapshot {
  return {
    summary: {
      totalCustomersOut: 18,
      affectedTowns: 2,
      activeEvents: 2,
      gmpEnriched: true,
      gmpOutlook: 'Calm, low outages anticipated.',
      updatedAt: '2026-10-16T15:56:00.000Z',
    },
    utilities: [
      {
        code: 'gmp',
        name: 'GMP',
        customersOut: 12,
        events: 1,
        asOfDate: '2026-10-16T15:55:00.000Z',
        url: 'https://greenmountainpower.com/outages',
        trending: { h1: 12, h3: 0, h6: 0, h24: 0 },
      },
      {
        code: 'bed',
        name: 'BED',
        customersOut: 0,
        events: 0,
        asOfDate: '2026-10-16T15:55:00.000Z',
        url: null,
        trending: { h1: 0, h3: 0, h6: 0, h24: 0 },
      },
    ],
    towns: [
      {
        code: 'danville',
        name: 'Danville',
        customersOut: 12,
        totalCustomers: 1120,
        affectedPercent: 1.1,
        utilities: [
          {
            code: 'gmp',
            name: 'GMP',
            description: 'Green Mountain Power',
            customersOut: 12,
            url: 'https://greenmountainpower.com/outages',
          },
        ],
      },
      {
        code: 'cambridge',
        name: 'Cambridge',
        customersOut: 6,
        totalCustomers: null,
        affectedPercent: null,
        utilities: [
          {
            code: 'vec',
            name: 'VEC',
            description: 'Vermont Electric Cooperative',
            customersOut: 6,
            url: 'https://vermontelectric.coop/outages',
          },
        ],
      },
    ],
    gmpIncidents: [
      {
        id: '1030124',
        town: 'Danville',
        county: 'Caledonia',
        street: 'PEACHAM RD',
        customersAffected: 12,
        lat: 44.4112,
        lng: -72.1382,
        etor: '2026-10-16T18:30:00-04:00',
        ageMinutes: 25,
        status: 'CREW_ASSIGNED',
        trouble: 'NO_POWER',
        boundary: {
          type: 'Polygon',
          coordinates: [
            [
              [-72.16, 44.42],
              [-72.12, 44.42],
              [-72.12, 44.4],
              [-72.16, 44.4],
              [-72.16, 44.42],
            ],
          ],
        },
      },
    ],
    gmpPlanned: [],
    ...overrides,
  };
}

describe('powerOutages utilities', () => {
  it('classifies severity buckets and auto-show thresholds cleanly', () => {
    expect(outageLevel(0).tier).toBe(0);
    expect(outageLevel(12).tier).toBe(1);
    expect(outageLevel(45).tier).toBe(2);
    expect(outageLevel(250).tier).toBe(3);
    expect(outageLevel(900).tier).toBe(4);

    expect(outageCustomerSeverity(0)).toBe(0);
    expect(outageCustomerSeverity(50)).toBe(1);
    expect(outageCustomerSeverity(150)).toBe(2);
    expect(outageCustomerSeverity(1200)).toBe(3);
    expect(outageCustomerSeverity(3000)).toBe(4);

    // Calm day (18 customers out) does NOT auto-show
    expect(shouldAutoShowOutages(makeSnapshot())).toBe(false);

    // >= 250 statewide triggers auto-show
    expect(
      shouldAutoShowOutages(
        makeSnapshot({
          summary: { ...makeSnapshot().summary, totalCustomersOut: 260 },
        }),
      ),
    ).toBe(true);

    // >= 100 in a single town triggers auto-show even if statewide < 250
    expect(
      shouldAutoShowOutages(
        makeSnapshot({
          summary: { ...makeSnapshot().summary, totalCustomersOut: 110 },
          towns: [
            {
              ...makeSnapshot().towns[0]!,
              customersOut: 110,
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it('matches vtoutages.org town spellings to VCGI town centers', () => {
    expect(normalizeTownName('St. Johnsbury')).toBe('saint johnsbury');
    expect(normalizeTownName('Rutland')).toBe('rutland town');
    expect(findTownCenter('St. Johnsbury')?.name).toBe('Saint Johnsbury');
    expect(findTownCenter('Rutland')?.name).toBe('Rutland Town');
    expect(findTownCenter('Danville')?.county).toBe('Caledonia');
  });

  it('identifies the serving electric utility from VCGI franchise areas', () => {
    // Downtown Burlington -> Burlington Electric Department
    expect(utilityAtPoint(44.4759, -73.2121)?.code).toBe('bed');
    // Montpelier -> Green Mountain Power
    expect(utilityAtPoint(44.2601, -72.5754)?.code).toBe('gmp');
    // Stowe village -> Stowe Electric Department
    expect(utilityAtPoint(44.4654, -72.6874)?.code).toBe('stowe');
    // Outside Vermont -> null
    expect(utilityAtPoint(40.7128, -74.006)).toBeNull();
  });

  it('detects active GMP outage polygons covering a clicked point in What’s here?', () => {
    const snap = makeSnapshot();
    const hit = gmpIncidentAtPoint(44.41, -72.14, snap.gmpIncidents);
    expect(hit?.id).toBe('1030124');

    const ctx = buildLocationContext(44.41, -72.14, {
      alerts: [],
      roadWeather: [],
      cameras: [],
      incidents: [],
      powerOutages: snap,
    });
    expect(ctx.power?.utility.code).toBe('gmp');
    expect(ctx.power?.activeGmpIncident?.id).toBe('1030124');
    expect(ctx.power?.townOutage?.code).toBe('danville');
  });

  it('surfaces serious outages in Right now when the layer is off', () => {
    const storm = makeSnapshot({
      summary: { ...makeSnapshot().summary, totalCustomersOut: 420, affectedTowns: 2 },
      towns: [
        { ...makeSnapshot().towns[0]!, customersOut: 320 },
        { ...makeSnapshot().towns[1]!, customersOut: 100 },
      ],
    });
    const items = rightNowItems(
      { rivers: [], air: [], fire: null, roadWeather: [], signs: [], outages: storm },
      () => false,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'outage',
      id: 'danville',
      layer: 'powerOutages',
      title: 'Danville + 1 more town',
      detail: 'Power outages: 420 customers out',
    });

    // Hidden when the layer is already on
    expect(
      rightNowItems(
        { rivers: [], air: [], fire: null, roadWeather: [], signs: [], outages: storm },
        (l) => l === 'powerOutages',
      ),
    ).toEqual([]);
  });

  it('round-trips outages layer and selections through urlState', () => {
    const hash = buildUrlHash({
      view: { zoom: 9, lat: 44.4, lng: -72.5 },
      layers: new Set(['powerOutages']),
      selection: { type: 'outage', id: 'danville' },
    });
    expect(hash).toContain('layers=outages');
    expect(hash).toContain('sel=outage:danville');
    const parsed = parseUrlState(hash);
    expect(parsed.layers?.has('powerOutages')).toBe(true);
    expect(parsed.selection).toEqual({ type: 'outage', id: 'danville' });

    const incParsed = parseUrlState('#layers=outages&sel=outage-inc:1030124');
    expect(incParsed.selection).toEqual({ type: 'outage-inc', id: '1030124' });
  });

  it('formats crew status, ETR, tone vars, town polygons, and detects stale utility timestamps', () => {
    expect(formatIncidentStatus('CREW_ASSIGNED')).toBe('Crew assigned');
    expect(formatIncidentStatus('CUSTOM_STATE')).toBe('Custom state');
    expect(formatIncidentStatus(null)).toBeNull();
    expect(formatEtor('2026-10-16T18:30:00-04:00')).toMatch(/Oct 16/);
    expect(formatEtor('not-a-date')).toBeNull();
    expect(formatEtor(null)).toBeNull();
    expect(outageToneVars(250)).toHaveProperty('--tone-color');

    const poly = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [-72.2, 44.4],
          [-72.1, 44.4],
          [-72.1, 44.5],
          [-72.2, 44.4],
        ],
      ],
    };
    const polygons = new Map([['Saint Johnsbury', poly]]);
    expect(findTownPolygon('St. Johnsbury', polygons)).toBe(poly);
    expect(findTownPolygon('Unknownville', polygons)).toBeNull();

    const snap = makeSnapshot();
    expect(incidentsForTown('Danville', snap.gmpIncidents)).toHaveLength(1);
    expect(
      plannedForTown('Shelburne', [
        {
          id: '1',
          location: 'Shelburne',
          description: null,
          additionalInfo: null,
          reason: null,
          occursAt: null,
          endsAt: null,
          duration: null,
          status: null,
          customersByTown: { SHELBURNE: 3 },
        },
      ]),
    ).toHaveLength(1);

    const now = new Date('2026-10-16T16:00:00Z');
    expect(isUtilityReportStale('2026-10-16T15:55:00Z', now)).toBe(false);
    expect(isUtilityReportStale('2026-10-10T12:00:00Z', now)).toBe(true);
    expect(isUtilityReportStale(null, now)).toBe(true);
  });

  it('fetches power outages from /api/power-outages and throws on HTTP error', async () => {
    const ok = await fetchPowerOutages();
    expect(ok.summary.totalCustomersOut).toBe(0);

    server.use(http.get('*/api/power-outages', () => new HttpResponse(null, { status: 502 })));
    await expect(fetchPowerOutages()).rejects.toThrow('HTTP 502');
  });
});
