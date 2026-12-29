import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import { fetchDriveRoute } from '../routeApi';
import { onRequestGet as edgeRouteHandler } from '../../../functions/api/route';
import { TOMTOM_ROUTING_BASE } from '../../utils/tomtomRoute';

const BACKEND = 'http://localhost:4000';

const SAMPLE_ROUTE = {
  distanceMi: 36.3,
  durationSec: 2940,
  trafficDelaySec: 180,
  points: [
    [44.4759, -73.2121],
    [44.5303, -72.7817],
  ],
};

describe('routeApi', () => {
  it('fetches a driving route from /api/route', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('from')).toBe('44.47590,-73.21210');
        expect(url.searchParams.get('to')).toBe('44.53030,-72.78170');
        return HttpResponse.json({ configured: true, route: SAMPLE_ROUTE });
      }),
    );

    const res = await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817]);
    expect(res.configured).toBe(true);
    expect(res.route?.distanceMi).toBe(36.3);
  });

  it('falls back to same-origin /api/route when backend answers configured: false', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () => HttpResponse.json({ configured: false, route: null })),
      http.get('http://localhost:3000/api/route', () =>
        HttpResponse.json({ configured: true, route: SAMPLE_ROUTE }),
      ),
      http.get('/api/route', () => HttpResponse.json({ configured: true, route: SAMPLE_ROUTE })),
    );

    const res = await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817]);
    expect(res.configured).toBe(true);
    expect(res.route?.distanceMi).toBe(36.3);
  });

  it('falls back after a backend 502 or network failure', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () =>
        HttpResponse.json({ error: 'Driving route is temporarily unavailable' }, { status: 502 }),
      ),
      http.get('/api/route', () => HttpResponse.json({ configured: true, route: SAMPLE_ROUTE })),
    );

    expect(await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).toEqual({
      configured: true,
      route: SAMPLE_ROUTE,
    });

    server.use(http.get(`${BACKEND}/api/route`, () => HttpResponse.error()));
    expect(await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).toEqual({
      configured: true,
      route: SAMPLE_ROUTE,
    });
  });

  it('throws instead of reporting unconfigured for a non-JSON fallback', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () => HttpResponse.json({ configured: false, route: null })),
      http.get('/api/route', () =>
        HttpResponse.html('<!doctype html><html></html>', { status: 502 }),
      ),
    );

    await expect(fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).rejects.toThrow(
      'HTTP 502',
    );
  });

  it('preserves a genuine no-route response without calling the fallback', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () =>
        HttpResponse.json(
          { error: 'No driving route found between these locations' },
          { status: 404 },
        ),
      ),
      http.get('/api/route', () => {
        throw new Error('The fallback should not be called');
      }),
    );
    expect(await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).toEqual({
      configured: true,
      route: null,
    });
  });

  it('throws if neither endpoint can serve a route', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () => HttpResponse.json({}, { status: 502 })),
      http.get('/api/route', () => HttpResponse.json({}, { status: 502 })),
    );
    await expect(fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).rejects.toThrow(
      'HTTP 502',
    );
  });

  it('returns unconfigured only when both endpoints explicitly report it', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, () => HttpResponse.json({ configured: false, route: null })),
      http.get('/api/route', () => HttpResponse.json({ configured: false, route: null })),
    );

    expect(await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).toEqual({
      configured: false,
      route: null,
    });
  });
});

describe('Cloudflare Pages edge /api/route function', () => {
  it('uses VITE_TOMTOM_API_KEY and returns parsed TomTom route with 5-minute cache', async () => {
    server.use(
      http.get(`${TOMTOM_ROUTING_BASE}/:locations/json`, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('key')).toBe('cf-tomtom-key');
        return HttpResponse.json({
          routes: [
            {
              summary: {
                lengthInMeters: 58420,
                travelTimeInSeconds: 2940,
                trafficDelayInSeconds: 180,
              },
              legs: [
                {
                  points: [
                    { latitude: 44.4759, longitude: -73.2121 },
                    { latitude: 44.5303, longitude: -72.7817 },
                  ],
                },
              ],
            },
          ],
        });
      }),
    );

    const res = await edgeRouteHandler({
      request: new Request(
        'https://vtliveview.com/api/route?from=44.4759,-73.2121&to=44.5303,-72.7817',
      ),
      env: { VITE_TOMTOM_API_KEY: 'cf-tomtom-key' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await res.json()).toEqual({ configured: true, route: SAMPLE_ROUTE });
  });

  it('rejects bad coordinates with 400 and answers configured: false when unconfigured', async () => {
    const bad = await edgeRouteHandler({
      request: new Request('https://vtliveview.com/api/route?from=10,-73&to=44.5,-72.8'),
      env: { VITE_TOMTOM_API_KEY: 'k' },
    });
    expect(bad.status).toBe(400);

    const unconfigured = await edgeRouteHandler({
      request: new Request(
        'https://vtliveview.com/api/route?from=44.4759,-73.2121&to=44.5303,-72.7817',
      ),
      env: {},
    });
    expect(unconfigured.status).toBe(200);
    expect(await unconfigured.json()).toEqual({ configured: false, route: null });
  });
});
