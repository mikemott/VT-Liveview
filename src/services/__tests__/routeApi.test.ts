import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/msw';
import { fetchDriveRoute } from '../routeApi';

const BACKEND = 'http://localhost:4000';

describe('routeApi', () => {
  it('fetches a driving route from /api/route', async () => {
    server.use(
      http.get(`${BACKEND}/api/route`, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('from')).toBe('44.47590,-73.21210');
        expect(url.searchParams.get('to')).toBe('44.53030,-72.78170');
        return HttpResponse.json({
          configured: true,
          route: {
            distanceMi: 36.3,
            durationSec: 2940,
            trafficDelaySec: 180,
            points: [
              [44.4759, -73.2121],
              [44.5303, -72.7817],
            ],
          },
        });
      }),
    );

    const res = await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817]);
    expect(res.configured).toBe(true);
    expect(res.route?.distanceMi).toBe(36.3);
  });

  it('returns configured: true with null route on 404 and throws on 502', async () => {
    server.use(http.get(`${BACKEND}/api/route`, () => new HttpResponse(null, { status: 404 })));
    expect(await fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).toEqual({
      configured: true,
      route: null,
    });

    server.use(http.get(`${BACKEND}/api/route`, () => new HttpResponse(null, { status: 502 })));
    await expect(fetchDriveRoute([44.4759, -73.2121], [44.5303, -72.7817])).rejects.toThrow(
      'HTTP 502',
    );
  });
});
