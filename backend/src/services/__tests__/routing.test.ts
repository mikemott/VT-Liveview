import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { loadJson } from '../../__fixtures__/load.js';
import { server } from '../../test/msw.js';
import {
  createRoutingService,
  parseTomTomRoute,
  RoutingNotConfiguredError,
  simplifyPolyline,
  TOMTOM_ROUTING_BASE,
  type LatLng,
} from '../routing.js';

const routeFixture = loadJson<Record<string, unknown>>('tomtom/route-btv-stowe.json');
const BTV: LatLng = [44.4759, -73.2121];
const STOWE: LatLng = [44.5303, -72.7817];

describe('parseTomTomRoute', () => {
  it('parses a TomTom route response into miles, seconds, delay and polyline', () => {
    const parsed = parseTomTomRoute(routeFixture);
    expect(parsed).not.toBeNull();
    expect(parsed!.distanceMi).toBe(36.3);
    expect(parsed!.durationSec).toBe(2940);
    expect(parsed!.trafficDelaySec).toBe(180);
    expect(parsed!.points).toHaveLength(13);
    expect(parsed!.points[0]).toEqual([44.4759, -73.2121]);
    expect(parsed!.points[parsed!.points.length - 1]).toEqual([44.5303, -72.7817]);
  });

  it('deduplicates consecutive points and defaults negative or missing trafficDelaySec to 0', () => {
    const parsed = parseTomTomRoute({
      routes: [
        {
          summary: {
            lengthInMeters: 16093.44,
            travelTimeInSeconds: 600,
            trafficDelayInSeconds: -5,
          },
          legs: [
            {
              points: [
                { latitude: 44.4, longitude: -73.2 },
                { latitude: 44.4, longitude: -73.2 },
                { latitude: 44.5, longitude: -72.8 },
              ],
            },
          ],
        },
      ],
    });
    expect(parsed).toEqual({
      distanceMi: 10,
      durationSec: 600,
      trafficDelaySec: 0,
      points: [
        [44.4, -73.2],
        [44.5, -72.8],
      ],
    });
  });

  it('simplifies dense polylines while preserving endpoints', () => {
    const dense: LatLng[] = Array.from({ length: 200 }, (_, i) => [
      44.4 + i * 0.001,
      -73.2 + (i === 100 ? 0.01 : 0),
    ]);
    const simplified = simplifyPolyline(dense, 0.0004);
    expect(simplified.length).toBeLessThan(10);
    expect(simplified[0]).toEqual(dense[0]);
    expect(simplified[simplified.length - 1]).toEqual(dense[dense.length - 1]);
  });

  it('returns null for empty or malformed responses', () => {
    expect(parseTomTomRoute(null)).toBeNull();
    expect(parseTomTomRoute({ routes: [] })).toBeNull();
    expect(
      parseTomTomRoute({
        routes: [
          {
            summary: { lengthInMeters: 1000, travelTimeInSeconds: 60 },
            legs: [{ points: [{ latitude: 44, longitude: -73 }] }],
          },
        ],
      }),
    ).toBeNull();
  });
});

describe('createRoutingService', () => {
  it('throws RoutingNotConfiguredError when no key is set', async () => {
    const svc = createRoutingService(undefined);
    expect(svc.configured).toBe(false);
    await expect(svc.getRoute(BTV, STOWE)).rejects.toThrow(RoutingNotConfiguredError);
  });

  it('caches routes per rounded endpoint pair, deduplicates in-flight, and serves stale on error', async () => {
    let calls = 0;
    let fail = false;
    server.use(
      http.get(`${TOMTOM_ROUTING_BASE}/:locations/json`, ({ request }) => {
        calls++;
        const url = new URL(request.url);
        expect(url.searchParams.get('key')).toBe('test-key');
        expect(url.searchParams.get('traffic')).toBe('true');
        if (fail) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json(routeFixture);
      }),
    );

    let clock = 1_000_000;
    const svc = createRoutingService('test-key', () => clock);

    // Concurrent calls share one upstream request
    const [a, b] = await Promise.all([svc.getRoute(BTV, STOWE), svc.getRoute(BTV, STOWE)]);
    expect(calls).toBe(1);
    expect(a?.distanceMi).toBe(36.3);
    expect(b?.distanceMi).toBe(36.3);

    // Slightly jittered coordinates (< 50 m) hit the same cache entry
    await svc.getRoute([44.47592, -73.21212], [44.53031, -72.78171]);
    expect(calls).toBe(1);

    // After TTL expires, upstream error falls back to stale route
    clock += 6 * 60 * 1000;
    fail = true;
    const stale = await svc.getRoute(BTV, STOWE);
    expect(calls).toBe(2);
    expect(stale?.distanceMi).toBe(36.3);
  });

  it('evicts the least recently used entry when cache reaches maxEntries', async () => {
    let calls = 0;
    server.use(
      http.get(`${TOMTOM_ROUTING_BASE}/:locations/json`, () => {
        calls++;
        return HttpResponse.json(routeFixture);
      }),
    );

    const svc = createRoutingService('test-key', () => 1_000_000, 2);
    const p1: LatLng = [44.1, -73.1];
    const p2: LatLng = [44.2, -73.1];
    const p3: LatLng = [44.3, -73.1];

    await svc.getRoute(p1, STOWE); // cache: [p1]
    await svc.getRoute(p2, STOWE); // cache: [p1, p2]
    await svc.getRoute(p1, STOWE); // refresh p1 → cache: [p2, p1]
    await svc.getRoute(p3, STOWE); // evicts p2 → cache: [p1, p3]
    expect(calls).toBe(3);

    await svc.getRoute(p1, STOWE); // still cached
    expect(calls).toBe(3);
    await svc.getRoute(p2, STOWE); // evicted, must refetch
    expect(calls).toBe(4);
  });

  it('returns null when TomTom answers 400 (no drivable route)', async () => {
    server.use(
      http.get(
        `${TOMTOM_ROUTING_BASE}/:locations/json`,
        () => new HttpResponse(null, { status: 400 }),
      ),
    );
    const svc = createRoutingService('test-key');
    expect(await svc.getRoute(BTV, STOWE)).toBeNull();
  });
});
