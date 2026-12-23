/**
 * Shared MSW server for frontend tests. Tests register per-case handlers with
 * `server.use(...)`; unhandled outbound requests fail the test.
 */
import { graphql, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

/**
 * Defaults that survive resetHandlers(). Air quality (VTL-75) loads alongside
 * the weather card and What's here; by default it answers "not configured",
 * which the UI shows as no air quality line. Climate normals (VTL-81) default
 * to a failure, which hides the "vs normal" line. Tests that need either
 * override them. The winter outlook (snow/ice line) defaults to a quiet
 * 24 hours, which shows nothing.
 */
export const defaultHandlers = [
  http.get('*/api/air-quality', () =>
    HttpResponse.json({ configured: false, current: null, forecast: [] }),
  ),
  http.get('*/api/climate/today', () => new HttpResponse(null, { status: 502 })),
  // Snow: no reports and no analysis by default, which shows no snow lines
  http.get('*/api/snow/reports', () => HttpResponse.json({ reports: [] })),
  http.get('*/api/snow/depth', () => HttpResponse.json({ depthIn: null, validTime: null })),
  graphql.query('WinterOutlook', () =>
    HttpResponse.json({
      data: {
        winterOutlook: {
          hours: 24,
          snowIn: 0,
          iceIn: 0,
          snowStart: null,
          snowEnd: null,
          heaviestStart: null,
          heaviestEnd: null,
          minWindChillF: 30,
          maxGustMph: 10,
          updatedAt: null,
        },
      },
    }),
  ),
  http.get('*/api/ski-webcams', () =>
    HttpResponse.json({ checkedAt: '2026-11-18T00:00:00Z', youtubeLookup: false, resorts: {} }),
  ),
  http.get('*/api/power-outages', () =>
    HttpResponse.json({
      summary: {
        totalCustomersOut: 0,
        affectedTowns: 0,
        activeEvents: 0,
        gmpEnriched: true,
        gmpOutlook: null,
        updatedAt: '2026-10-16T15:55:00.000Z',
      },
      utilities: [],
      towns: [],
      gmpIncidents: [],
      gmpPlanned: [],
    }),
  ),
];

export const server = setupServer(...defaultHandlers);
