/**
 * Integration tests for the Fastify app (routes, CORS, rate limiting, admin auth)
 * via fastify.inject(). The database layer is mocked; upstream HTTP goes to MSW.
 */
import type { FastifyInstance } from 'fastify';
import { http, HttpResponse } from 'msw';
import { VTRANS_511_LOOKUP } from '../services/cameraLocations.js';
import { vtransLookup } from '../test/upstreamHandlers.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../test/msw.js';
import { skiWebcamHandlers } from '../test/upstreamHandlers.js';
import { loadJson, loadText } from '../__fixtures__/load.js';
import { PLOW_URL } from '../services/plowTrucks.js';
import { DEPTH_URL } from '../services/snow.js';
import { upstreamHandlers } from '../test/upstreamHandlers.js';

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  isDatabaseEnabled: vi.fn<() => boolean>(),
  checkDatabaseHealth:
    vi.fn<() => Promise<{ connected: boolean; latencyMs: number | null; error?: string }>>(),
  fetchSkiConditions: vi.fn<() => Promise<unknown[]>>(),
}));

vi.mock('../db/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../db/index.js')>()),
  getDb: mocks.getDb,
  isDatabaseEnabled: mocks.isDatabaseEnabled,
  checkDatabaseHealth: mocks.checkDatabaseHealth,
}));
vi.mock('../services/skiConditions.js', () => ({
  fetchSkiConditions: mocks.fetchSkiConditions,
}));

const VT511 = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
const apps: FastifyInstance[] = [];

/** Build the app against a fresh module graph so the cached env reflects `env`. */
async function loadApp(env: Record<string, string | undefined> = {}): Promise<FastifyInstance> {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  const { buildServer } = await import('../app.js');
  const app = await buildServer({ logger: false });
  apps.push(app);
  return app;
}

beforeEach(() => {
  mocks.getDb.mockReset().mockReturnValue(null);
  mocks.isDatabaseEnabled.mockReset().mockReturnValue(false);
  mocks.checkDatabaseHealth.mockReset();
  mocks.fetchSkiConditions.mockReset();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.unstubAllEnvs();
});

describe('GET /health', () => {
  it('is ok with no database configured and includes collector status', async () => {
    const app = await loadApp();

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    const body = res.json<Record<string, unknown>>();
    expect(body).toMatchObject({
      status: 'ok',
      database: { enabled: false, connected: false, latencyMs: null },
      collector: { enabled: false },
    });
    expect(new Date(body.timestamp as string).toISOString()).toBe(body.timestamp);
    const collector = body.collector as { collectors: Record<string, unknown> };
    expect(Object.keys(collector.collectors).sort()).toEqual([
      'alerts',
      'gauges',
      'traffic',
      'weather',
    ]);
    expect(collector.collectors.weather).toEqual({
      lastRun: null,
      lastResult: null,
      lastError: null,
      nextRun: null,
    });
    expect(mocks.checkDatabaseHealth).not.toHaveBeenCalled();
  });

  it('reports a healthy database', async () => {
    mocks.isDatabaseEnabled.mockReturnValue(true);
    mocks.checkDatabaseHealth.mockResolvedValue({ connected: true, latencyMs: 3 });
    // Collectors are off unless asked for (ADR 0006)
    const app = await loadApp({ ENABLE_COLLECTOR: 'true' });

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'ok',
      database: { enabled: true, connected: true, latencyMs: 3 },
      collector: { enabled: true },
    });
    expect(res.json<{ database: object }>().database).not.toHaveProperty('error');
  });

  it('returns 503 "degraded" when the database is down (FINDINGS H4)', async () => {
    mocks.isDatabaseEnabled.mockReturnValue(true);
    mocks.checkDatabaseHealth.mockResolvedValue({
      connected: false,
      latencyMs: null,
      error: 'connection refused',
    });
    const app = await loadApp();

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({
      status: 'degraded',
      database: { enabled: true, connected: false, latencyMs: null, error: 'connection refused' },
    });
  });

  it.todo('reports "degraded" when a collector is stale or failing (FINDINGS H4)');
  it.todo('does not expose raw database error messages in /health (FINDINGS Medium)');
});

describe('CORS', () => {
  const prodEnv = {
    NODE_ENV: 'production',
    ALLOWED_ORIGINS: 'https://vtliveview.pages.dev, https://example.org',
  };

  it('production: allows a listed origin', async () => {
    const app = await loadApp(prodEnv);

    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://example.org' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://example.org');
  });

  it('production: answers preflight for a listed origin', async () => {
    const app = await loadApp(prodEnv);

    const res = await app.inject({
      method: 'OPTIONS',
      url: '/graphql',
      headers: {
        origin: 'https://vtliveview.pages.dev',
        'access-control-request-method': 'POST',
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://vtliveview.pages.dev');
    expect(res.headers['access-control-allow-methods']).toBe('GET, POST, OPTIONS');
    expect(res.headers['access-control-max-age']).toBe('86400');
  });

  it('production: rejects an unlisted origin', async () => {
    const app = await loadApp(prodEnv);

    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example' },
    });

    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.body).not.toContain('"status":"ok"');
  });

  it('production: permits only the configured staging origin alongside existing origins', async () => {
    const staging = 'https://staging.vt-liveview.pages.dev';
    const app = await loadApp({ ...prodEnv, STAGING_ORIGIN: staging });

    for (const origin of [staging, 'https://example.org']) {
      const res = await app.inject({
        method: 'OPTIONS',
        url: '/graphql',
        headers: { origin, 'access-control-request-method': 'POST' },
      });
      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }

    for (const origin of [
      'https://other-branch.vt-liveview.pages.dev',
      'https://staging.vt-liveview.pages.dev.evil.example',
      'http://staging.vt-liveview.pages.dev',
    ]) {
      const res = await app.inject({ method: 'GET', url: '/health', headers: { origin } });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('production: staging is blocked if it is not configured', async () => {
    const app = await loadApp({ ...prodEnv, STAGING_ORIGIN: undefined });
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://staging.vt-liveview.pages.dev' },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('production: allows requests without an Origin header', async () => {
    const app = await loadApp(prodEnv);

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });

  it('production: defaults the allowlist to https://vtliveview.com', async () => {
    const app = await loadApp({ NODE_ENV: 'production', ALLOWED_ORIGINS: undefined });

    const allowed = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://vtliveview.com' },
    });
    const blocked = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://vtliveview.pages.dev' },
    });

    expect(allowed.headers['access-control-allow-origin']).toBe('https://vtliveview.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('development: reflects any origin', async () => {
    const app = await loadApp({ NODE_ENV: 'development' });

    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:5173' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

describe('rate limiting', () => {
  it('returns 429 on /api/vt511/* after 300 requests per minute by default', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ RATE_LIMIT_MAX: undefined });

    for (let i = 0; i < 300; i++) {
      const res = await app.inject({ method: 'GET', url: '/api/vt511/incidents' });
      expect(res.statusCode).toBe(200);
    }
    const limited = await app.inject({ method: 'GET', url: '/api/vt511/network' });

    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('takes its limit from RATE_LIMIT_MAX (VTL-81)', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ RATE_LIMIT_MAX: '3' });
    for (let i = 0; i < 3; i++) {
      expect((await app.inject({ method: 'GET', url: '/api/vt511/incidents' })).statusCode).toBe(
        200,
      );
    }
    expect((await app.inject({ method: 'GET', url: '/api/vt511/incidents' })).statusCode).toBe(429);
  });

  it('exempts /health', async () => {
    const app = await loadApp();

    for (let i = 0; i < 110; i++) {
      const res = await app.inject({ method: 'GET', url: '/health' });
      expect(res.statusCode).toBe(200);
    }
  });

  it('exempts GET /graphql with a query string, as the search pages send it', async () => {
    const app = await loadApp({ RATE_LIMIT_MAX: '1' });
    const url = `/graphql?query=${encodeURIComponent('{ __typename }')}`;
    for (let i = 0; i < 3; i++) {
      const res = await app.inject({
        method: 'GET',
        url,
        headers: { 'apollo-require-preflight': 'true' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ data: { __typename: 'Query' } });
    }
  });

  it.todo('rate-limits POST /graphql with its own bucket (FINDINGS H3)');
  it('keys the rate limit on fly-client-ip behind the Fly proxy (FINDINGS H3)', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ RATE_LIMIT_MAX: '2', FLY_APP_NAME: 'vt-liveview-api' });
    const get = (ip: string) =>
      app.inject({ method: 'GET', url: '/api/vt511/incidents', headers: { 'fly-client-ip': ip } });
    expect((await get('203.0.113.1')).statusCode).toBe(200);
    expect((await get('203.0.113.1')).statusCode).toBe(200);
    expect((await get('203.0.113.1')).statusCode).toBe(429);
    // Another visitor through the same proxy has their own bucket
    expect((await get('203.0.113.2')).statusCode).toBe(200);
  });

  it('ignores fly-client-ip when not running on Fly', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ RATE_LIMIT_MAX: '1', FLY_APP_NAME: undefined });
    const get = (ip: string) =>
      app.inject({ method: 'GET', url: '/api/vt511/incidents', headers: { 'fly-client-ip': ip } });
    expect((await get('203.0.113.1')).statusCode).toBe(200);
    expect((await get('203.0.113.2')).statusCode).toBe(429);
  });

  it('separates Cloudflare visitors and ignores forged direct visitor headers', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ RATE_LIMIT_MAX: '1', FLY_APP_NAME: 'nh-liveview-api' });
    const get = (peer: string, visitor: string) =>
      app.inject({
        method: 'GET',
        url: '/api/vt511/incidents',
        headers: { 'fly-client-ip': peer, 'cf-connecting-ip': visitor },
      });
    expect((await get('104.16.1.1', '203.0.113.1')).statusCode).toBe(200);
    expect((await get('104.16.1.1', '203.0.113.1')).statusCode).toBe(429);
    expect((await get('104.16.1.1', '203.0.113.2')).statusCode).toBe(200);
    expect((await get('198.51.100.1', '203.0.113.3')).statusCode).toBe(200);
    expect((await get('198.51.100.1', '203.0.113.4')).statusCode).toBe(429);
  });

  it('keeps two busy Cloudflare visitors in separate default-limit buckets', async () => {
    server.use(http.get(VT511, () => HttpResponse.text('<ok/>')));
    const app = await loadApp({ FLY_APP_NAME: 'nh-liveview-api' });
    const get = (visitor: string) =>
      app.inject({
        method: 'GET',
        url: '/api/vt511/incidents',
        headers: { 'fly-client-ip': '104.16.1.1', 'cf-connecting-ip': visitor },
      });
    for (let i = 0; i < 300; i++) {
      expect((await get('203.0.113.1')).statusCode).toBe(200);
      expect((await get('203.0.113.2')).statusCode).toBe(200);
    }
    expect((await get('203.0.113.1')).statusCode).toBe(429);
    expect((await get('203.0.113.2')).statusCode).toBe(429);
  });
});

describe('POST /admin/clear-cache', () => {
  const TOKEN = 'correct-horse-battery';
  const prod = { NODE_ENV: 'production', ADMIN_TOKEN: TOKEN };

  it('production: rejects a missing token', async () => {
    const app = await loadApp(prod);
    const res = await app.inject({ method: 'POST', url: '/admin/clear-cache' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('production: rejects a wrong token of the same length', async () => {
    const app = await loadApp(prod);
    const res = await app.inject({
      method: 'POST',
      url: '/admin/clear-cache',
      headers: { 'x-admin-token': 'x'.repeat(TOKEN.length) },
    });
    expect(res.statusCode).toBe(401);
  });

  it('production: rejects a wrong token of a different length', async () => {
    const app = await loadApp(prod);
    const res = await app.inject({
      method: 'POST',
      url: '/admin/clear-cache',
      headers: { 'x-admin-token': `${TOKEN}-extra` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('production: rejects every request when ADMIN_TOKEN is not configured', async () => {
    const app = await loadApp({ NODE_ENV: 'production', ADMIN_TOKEN: undefined });
    const res = await app.inject({
      method: 'POST',
      url: '/admin/clear-cache',
      headers: { 'x-admin-token': 'anything' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('production: clears the cache with the right token', async () => {
    const app = await loadApp(prod);
    const res = await app.inject({
      method: 'POST',
      url: '/admin/clear-cache',
      headers: { 'x-admin-token': TOKEN },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      cleared: true,
      message: 'Weather station cache cleared',
      timestamp: expect.any(String) as string,
    });
  });

  it.todo(
    'requires the admin token outside production too (fail-open when NODE_ENV != production, FINDINGS Medium)',
  );
});

describe('VT 511 proxy routes', () => {
  const routes = [
    ['/api/vt511/incidents', 'incidentData', 'incident'],
    ['/api/vt511/closures', 'laneClosureData', 'lane closure'],
    ['/api/vt511/traffic-conditions', 'trafficCondData', 'traffic condition'],
    ['/api/vt511/network', 'networkData', 'network'],
  ] as const;

  it('requests the New Hampshire network when configured for NH', async () => {
    let network: string | null = null;
    server.use(
      http.get(VT511, ({ request }) => {
        network = new URL(request.url).searchParams.get('networks');
        return HttpResponse.text('<data/>');
      }),
    );
    const app = await loadApp({ LIVEVIEW_STATE: 'NH' });
    const response = await app.inject({ method: 'GET', url: '/api/vt511/incidents' });
    expect(response.statusCode).toBe(200);
    expect(network).toBe('NewHampshire');
  });

  it.each(routes)('%s relays upstream XML for dataTypes=%s', async (url, dataType) => {
    const seen: { search: URLSearchParams; ua: string | null }[] = [];
    server.use(
      http.get(VT511, ({ request }) => {
        const u = new URL(request.url);
        seen.push({ search: u.searchParams, ua: request.headers.get('user-agent') });
        return HttpResponse.text(`<data type="${u.searchParams.get('dataTypes')}"/>`);
      }),
    );
    const app = await loadApp({ CONTACT_EMAIL: 'ops@example.com' });

    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/xml/);
    expect(res.body).toBe(`<data type="${dataType}"/>`);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.search.get('networks')).toBe('Vermont');
    expect(seen[0]?.search.get('dataTypes')).toBe(dataType);
    expect(seen[0]?.ua).toBe('VT-Liveview/1.0 (ops@example.com)');
  });

  it.each(routes)(
    '%s returns 502 when upstream fails (FINDINGS Medium: response.ok)',
    async (url) => {
      server.use(http.get(VT511, () => HttpResponse.text('Bad gateway', { status: 502 })));
      const app = await loadApp();

      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({ error: 'VT 511 upstream returned 502' });
    },
  );

  it.each(routes)('%s returns 500 on a network error', async (url, _dataType, label) => {
    server.use(http.get(VT511, () => HttpResponse.error()));
    const app = await loadApp();

    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: `Failed to fetch VT 511 ${label} data` });
  });

  it('caches each feed for a minute and serves the last copy when a refresh fails (VTL-89)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let calls = 0;
    let fail = false;
    server.use(
      http.get(VT511, () => {
        calls++;
        return fail
          ? HttpResponse.text('down', { status: 503 })
          : HttpResponse.text(`<data n="${calls}"/>`);
      }),
    );
    const app = await loadApp();
    const get = async () => app.inject({ method: 'GET', url: '/api/vt511/incidents' });

    expect((await get()).body).toBe('<data n="1"/>');
    expect((await get()).body).toBe('<data n="1"/>');
    expect(calls).toBe(1);

    vi.advanceTimersByTime(60_001);
    fail = true;
    const stale = await get();
    expect(calls).toBe(2);
    expect(stale.statusCode).toBe(200);
    expect(stale.body).toBe('<data n="1"/>');
    vi.useRealTimers();
  });

  it('aborts the upstream fetch after a timeout (FINDINGS H5)', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => AbortSignal.abort(new DOMException('timed out', 'TimeoutError')));
    server.use(http.get(VT511, () => HttpResponse.text('<data/>')));
    const app = await loadApp();

    const res = await app.inject({ method: 'GET', url: '/api/vt511/incidents' });

    const delays = timeout.mock.calls.map(([ms]) => ms);
    timeout.mockRestore();
    expect(delays).toContain(10_000);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'Failed to fetch VT 511 incident data' });
  });
});

describe('New Hampshire source isolation', () => {
  it('does not serve Vermont-specific feeds from the NH backend', async () => {
    const app = await loadApp({ LIVEVIEW_STATE: 'NH' });
    for (const url of [
      '/api/plow-trucks',
      '/api/fire-danger',
      '/api/power-outages',
      '/api/ev-chargers',
      '/api/snow/reports',
      '/api/snow/depth?lat=43.2&lon=-71.5',
      '/api/climate/today?lat=43.2&lon=-71.5',
      '/api/cameras/example/location',
    ]) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(503);
    }
  });
});

describe('POST /api/ski-conditions/refresh', () => {
  it('reports the number of resorts', async () => {
    mocks.fetchSkiConditions.mockResolvedValue([{}, {}, {}]);
    const app = await loadApp();

    const res = await app.inject({ method: 'POST', url: '/api/ski-conditions/refresh' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      success: true,
      resortCount: 3,
      updated: expect.any(String) as string,
    });
  });

  it('returns 500 with the error message on failure', async () => {
    mocks.fetchSkiConditions.mockRejectedValue(new Error('scrape failed'));
    const app = await loadApp();

    const res = await app.inject({ method: 'POST', url: '/api/ski-conditions/refresh' });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ success: false, error: 'scrape failed' });
  });

  it.todo('requires auth and actually bypasses a warm cache (FINDINGS Medium)');
});

describe('startup', () => {
  it('touches the database connection only when configured', async () => {
    await loadApp();
    expect(mocks.getDb).not.toHaveBeenCalled();

    mocks.isDatabaseEnabled.mockReturnValue(true);
    mocks.getDb.mockReturnValue({});
    await loadApp();
    expect(mocks.getDb).toHaveBeenCalledTimes(1);
  });

  it('fails fast on an invalid environment', async () => {
    vi.stubEnv('PORT', 'not-a-port');
    vi.resetModules();
    const { buildServer } = await import('../app.js');
    await expect(buildServer({ logger: false })).rejects.toThrow('Environment validation failed');
  });
});

describe('traffic cameras (VTL-56)', () => {
  const statusXml = loadText('c2c/cctvStatus.xml');
  const snapshotXml = loadText('c2c/cctvSnapshot.xml');
  const useC2C = (fail = false) =>
    server.use(
      http.get(VT511, ({ request }) => {
        if (fail) return new HttpResponse(null, { status: 503 });
        const type = new URL(request.url).searchParams.get('dataTypes');
        return HttpResponse.text(type === 'cctvStatusData' ? statusXml : snapshotXml);
      }),
    );

  it('lists cameras', async () => {
    useC2C();
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/cameras' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    const body = res.json<{ cameras: { id: string }[] }>();
    expect(body.cameras.map((c) => c.id)).toEqual(['I-89 SB BERLIN', 'VT-108 SMUGGLERS & NOTCH']);
  });

  it('serves a snapshot as image/jpeg, with ids that need URL encoding', async () => {
    useC2C();
    const app = await loadApp();
    const res = await app.inject({
      method: 'GET',
      url: `/api/cameras/${encodeURIComponent('I-89 SB BERLIN')}/snapshot.jpg`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['last-modified']).toBe('Sat, 24 Oct 2026 18:19:36 GMT');
    expect(res.rawPayload.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });

  it('omits Last-Modified when the capture time is unknown', async () => {
    server.use(
      http.get(VT511, () =>
        HttpResponse.text(
          snapshotXml.replace(/<timestamp>[^<]*<\/timestamp>/g, '<timestamp></timestamp>'),
        ),
      ),
    );
    const app = await loadApp();
    const res = await app.inject({
      method: 'GET',
      url: `/api/cameras/${encodeURIComponent('I-89 SB BERLIN')}/snapshot.jpg`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['last-modified']).toBeUndefined();
  });

  describe('location (VTL-94)', () => {
    const useVtrans = (fail = false) =>
      server.use(
        http.get(`${VTRANS_511_LOOKUP}/:layer/query`, ({ request, params }) =>
          fail
            ? new HttpResponse(null, { status: 503 })
            : HttpResponse.json(vtransLookup(new URL(request.url), String(params.layer))),
        ),
      );
    const locationOf = async (id: string) =>
      (await loadApp()).inject({
        method: 'GET',
        url: `/api/cameras/${encodeURIComponent(id)}/location`,
      });

    it('describes where a camera is, cached for a day', async () => {
      useC2C();
      useVtrans();
      const res = await locationOf('I-89 SB BERLIN');
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('public, max-age=86400');
      expect(res.json()).toEqual({
        location: {
          town: 'Berlin',
          county: 'Washington',
          milepost: 50.1,
          nearestExit: { number: '7', name: 'Berlin–Barre', distanceMi: 0.2, direction: 'south' },
          streetName: null,
          addressBlock: null,
          speedLimitMph: 65,
        },
      });
    });

    it('returns 404 for an unknown camera', async () => {
      useC2C();
      useVtrans();
      expect((await locationOf('NOPE')).statusCode).toBe(404);
    });

    it('returns 502 when VTrans or the camera list is down', async () => {
      useC2C();
      useVtrans(true);
      expect((await locationOf('I-89 SB BERLIN')).json()).toEqual({
        error: 'Camera location is unavailable',
      });
      useC2C(true);
      const res = await locationOf('I-89 SB BERLIN');
      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({ error: 'Traffic camera list is unavailable' });
    });
  });

  it('returns 404 for a camera without a current image', async () => {
    useC2C();
    const app = await loadApp();
    const res = await app.inject({
      method: 'GET',
      url: `/api/cameras/${encodeURIComponent('VT-108 SMUGGLERS & NOTCH')}/snapshot.jpg`,
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 502 when the upstream portal is down', async () => {
    useC2C(true);
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/cameras' })).statusCode).toBe(502);
    expect(
      (await app.inject({ method: 'GET', url: '/api/cameras/x/snapshot.jpg' })).statusCode,
    ).toBe(502);
  });
});

describe('road weather (VTL-61)', () => {
  const essXml = loadText('c2c/essData.xml');

  it('lists online stations with a short cache', async () => {
    server.use(http.get(VT511, () => HttpResponse.text(essXml)));
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/road-weather' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=120');
    const body = res.json<{ stations: { name: string; pavementTempC: number | null }[] }>();
    expect(body.stations).toHaveLength(4);
    expect(body.stations[0]).toMatchObject({ name: 'I-89 BERLIN', pavementTempC: 16.8 });
  });

  it('returns 502 when the portal is down', async () => {
    server.use(http.get(VT511, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/road-weather' })).statusCode).toBe(502);
  });
});

describe('highway message signs', () => {
  const dmsXml = loadText('c2c/dmsData.xml');

  it('lists signs showing a message, with a short cache', async () => {
    server.use(http.get(VT511, () => HttpResponse.text(dmsXml)));
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/highway-signs' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    const body = res.json<{ signs: { name: string; pages: string[][] }[] }>();
    expect(body.signs).toHaveLength(3);
    expect(body.signs[0]).toMatchObject({
      name: 'I-91 NB MM 0 - Guilford',
      pages: [
        ['-TRUCKS-', 'VT RT 9', 'WEST'],
        ['CHAIN', 'UP', 'REQUIRED'],
      ],
    });
  });

  it('returns 502 when the portal is down', async () => {
    server.use(http.get(VT511, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/highway-signs' })).statusCode).toBe(502);
  });
});

describe('VT 511 events as JSON', () => {
  const VT511 = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';

  it('parses both feeds, incidents first', async () => {
    server.use(
      http.get(VT511, ({ request }) => {
        const type = new URL(request.url).searchParams.get('dataTypes');
        return HttpResponse.text(
          loadText(type === 'incidentData' ? 'vt511/incidents.xml' : 'vt511/closures.xml'),
        );
      }),
    );
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/vt511/events' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ events: { id: string }[]; unavailable: string[] }>();
    expect(body.events.map((e) => e.id)).toEqual([
      'vt511-incident-1001',
      'vt511-incident-1002',
      'vt511-incident-1003',
      'vt511-incident-1004',
      'vt511-closure-2001',
      'vt511-closure-2002',
    ]);
    expect(body.unavailable).toEqual([]);
  });

  it('says which feed is missing when one is down, and 502s when both are', async () => {
    server.use(
      http.get(VT511, ({ request }) =>
        new URL(request.url).searchParams.get('dataTypes') === 'incidentData'
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.text(loadText('vt511/closures.xml')),
      ),
    );
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/vt511/events' });
    expect(res.json<{ unavailable: string[] }>().unavailable).toEqual(['VT 511 incidents']);

    server.use(http.get(VT511, () => new HttpResponse(null, { status: 503 })));
    const down = await loadApp();
    expect((await down.inject({ method: 'GET', url: '/api/vt511/events' })).statusCode).toBe(502);
  });
});

describe('plow trucks', () => {
  it('lists trucks with their last-hour trail, with a short cache', async () => {
    server.use(
      http.get(PLOW_URL, () => HttpResponse.json(loadJson<never>('vtrans/plow-vehicles.json'))),
    );
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/plow-trucks' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=30');
    const body = res.json<{ trucks: { name: string; trail: unknown[] }[] }>();
    expect(body.trucks.map((t) => t.name)).toEqual(['17917', '16255', 'bXX']);
    expect(body.trucks[0]!.trail).toHaveLength(6);
  });

  it('returns 502 when the Plow Finder is down', async () => {
    server.use(http.get(PLOW_URL, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/plow-trucks' })).statusCode).toBe(502);
  });
});

describe('snow', () => {
  it('serves snow depth for a point in the map area, and rejects others', async () => {
    server.use(
      http.get(DEPTH_URL, () => HttpResponse.json(loadJson<never>('nohrsc/identify.json'))),
    );
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/snow/depth?lat=44.54&lon=-72.81' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ depthIn: 6.7, validTime: '2026-12-21T12:00:00.000Z' });
    expect(res.headers['cache-control']).toBe('public, max-age=1800');
    const far = await app.inject({ method: 'GET', url: '/api/snow/depth?lat=10&lon=10' });
    expect(far.statusCode).toBe(400);
  });

  it('returns 502 when the snow analysis is down', async () => {
    server.use(http.get(DEPTH_URL, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/snow/depth?lat=44.5&lon=-72.8' });
    expect(res.statusCode).toBe(502);
  });

  it('lists snowfall reports, and 502s when both NWS offices are down', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T18:00:00Z') });
    try {
      server.use(...upstreamHandlers);
      const app = await loadApp();
      const res = await app.inject({ method: 'GET', url: '/api/snow/reports' });
      expect(res.statusCode).toBe(200);
      expect(res.json<{ reports: unknown[] }>().reports).toHaveLength(5);

      server.use(
        http.get(
          'https://api.weather.gov/products/types/PNS/locations/:office',
          () => new HttpResponse(null, { status: 503 }),
        ),
      );
      const down = await loadApp();
      expect((await down.inject({ method: 'GET', url: '/api/snow/reports' })).statusCode).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('air quality (VTL-75)', () => {
  const AIRNOW = 'https://www.airnowapi.org/aq';
  const monitorsJson = JSON.parse(loadText('airnow/monitors.json')) as unknown[];
  const forecastJson = JSON.parse(loadText('airnow/forecast.json')) as unknown[];

  it('answers an empty 200 without an AirNow key (no console errors in browsers)', async () => {
    const app = await loadApp({ AIRNOW_API_KEY: undefined });
    const monitors = await app.inject({ method: 'GET', url: '/api/air-quality/monitors' });
    expect(monitors.statusCode).toBe(200);
    expect(monitors.json()).toEqual({ configured: false, monitors: [] });
    const point = await app.inject({ method: 'GET', url: '/api/air-quality?lat=44.3&lon=-72.6' });
    expect(point.statusCode).toBe(200);
    expect(point.json()).toEqual({ configured: false, current: null, forecast: [] });
  });

  it('rejects points outside the map area', async () => {
    const app = await loadApp({ AIRNOW_API_KEY: 'KEY' });
    for (const q of ['', '?lat=44.3', '?lat=10&lon=-72', '?lat=abc&lon=-72.6']) {
      const res = await app.inject({ method: 'GET', url: `/api/air-quality${q}` });
      expect(res.statusCode, q).toBe(400);
    }
  });

  it('serves monitors and a point reading with forecast', async () => {
    server.use(
      http.get(`${AIRNOW}/data/`, () => HttpResponse.json(monitorsJson)),
      http.get(`${AIRNOW}/forecast/current/`, () => HttpResponse.json(forecastJson)),
    );
    const app = await loadApp({ AIRNOW_API_KEY: 'KEY' });
    const monitors = await app.inject({ method: 'GET', url: '/api/air-quality/monitors' });
    expect(monitors.statusCode).toBe(200);
    expect(monitors.headers['cache-control']).toBe('public, max-age=600');
    expect(monitors.json<{ monitors: unknown[] }>().monitors).toHaveLength(4);

    const point = await app.inject({ method: 'GET', url: '/api/air-quality?lat=44.48&lon=-73.21' });
    expect(point.statusCode).toBe(200);
    const body = point.json<{ current: { name: string } | null; forecast: unknown[] }>();
    expect(body.current?.name).toBe('Underhill');
    expect(body.forecast).toHaveLength(2);
  });

  it('answers 502 when AirNow is down', async () => {
    server.use(
      http.get(`${AIRNOW}/data/`, () => new HttpResponse(null, { status: 500 })),
      http.get(`${AIRNOW}/forecast/current/`, () => new HttpResponse(null, { status: 500 })),
    );
    const app = await loadApp({ AIRNOW_API_KEY: 'KEY' });
    expect((await app.inject({ method: 'GET', url: '/api/air-quality/monitors' })).statusCode).toBe(
      502,
    );
    expect(
      (await app.inject({ method: 'GET', url: '/api/air-quality?lat=44.3&lon=-72.6' })).statusCode,
    ).toBe(502);
  });
});

describe('river gauges (VTL-81)', () => {
  const NWPS = 'https://api.water.noaa.gov/nwps/v1';
  const gaugesJson = JSON.parse(loadText('nwps/gauges.json')) as Record<string, unknown>;
  const gaugeJson = JSON.parse(loadText('nwps/gauge-MONV1.json')) as Record<string, unknown>;
  const stageflowJson = JSON.parse(loadText('nwps/stageflow-MONV1.json')) as Record<
    string,
    unknown
  >;

  const useNwps = (): void => {
    server.use(
      http.get(`${NWPS}/gauges`, () => HttpResponse.json(gaugesJson)),
      http.get(`${NWPS}/gauges/MONV1`, () => HttpResponse.json(gaugeJson)),
      http.get(`${NWPS}/gauges/MONV1/stageflow`, () => HttpResponse.json(stageflowJson)),
    );
  };

  it('lists gauges and serves one gauge in detail', async () => {
    useNwps();
    const app = await loadApp();
    const list = await app.inject({ method: 'GET', url: '/api/rivers' });
    expect(list.statusCode).toBe(200);
    expect(list.headers['cache-control']).toBe('public, max-age=300');
    expect(list.json<{ gauges: unknown[] }>().gauges).toHaveLength(6);

    const one = await app.inject({ method: 'GET', url: '/api/rivers/MONV1' });
    expect(one.statusCode).toBe(200);
    expect(one.json<{ floodStages: { minor: number } }>().floodStages.minor).toBe(15);
  });

  it('answers 400 for bad ids and 404 for gauges it does not list', async () => {
    useNwps();
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/rivers/a%2Fb' })).statusCode).toBe(400);
    // In the NWPS response, but not a Vermont gauge
    expect((await app.inject({ method: 'GET', url: '/api/rivers/ALLN3' })).statusCode).toBe(404);
  });

  it('answers 502 when NWPS is down', async () => {
    server.use(http.get(`${NWPS}/gauges`, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/rivers' })).statusCode).toBe(502);
    expect((await app.inject({ method: 'GET', url: '/api/rivers/MONV1' })).statusCode).toBe(502);
  });
});

describe('climate normals (VTL-81)', () => {
  const ACIS = 'https://data.rcc-acis.org/StnData';
  const normalsJson = JSON.parse(loadText('acis/normals-BTVthr.json')) as Record<string, unknown>;
  const recordsJson = JSON.parse(loadText('acis/records-BTVthr.json')) as Record<string, unknown>;

  it('serves normals and records for the nearest station', async () => {
    server.use(
      http.post(ACIS, async ({ request }) => {
        const body = (await request.json()) as { sdate?: string };
        return HttpResponse.json(body.sdate === 'por' ? recordsJson : normalsJson);
      }),
    );
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/climate/today?lat=44.48&lon=-73.21' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    expect(res.json()).toMatchObject({
      station: { name: 'Burlington' },
      normalHighF: 54,
      recordHigh: { tempF: 75, year: 1947 },
    });
  });

  it('rejects points outside the map area and answers 502 when ACIS is down', async () => {
    server.use(http.post(ACIS, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    for (const q of ['', '?lat=10&lon=-72']) {
      const res = await app.inject({ method: 'GET', url: `/api/climate/today${q}` });
      expect(res.statusCode, q).toBe(400);
    }
    const down = await app.inject({ method: 'GET', url: '/api/climate/today?lat=44.3&lon=-72.6' });
    expect(down.statusCode).toBe(502);
  });
});

describe('EV chargers (VTL-81)', () => {
  const AFDC = 'https://developer.nlr.gov/api/alt-fuel-stations/v1.json';
  const stationsJson = JSON.parse(loadText('afdc/stations-vt.json')) as Record<string, unknown>;

  it('lists stations with an hour of browser cache', async () => {
    server.use(http.get(AFDC, () => HttpResponse.json(stationsJson)));
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/ev-chargers' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    expect(res.json<{ stations: unknown[] }>().stations).toHaveLength(4);
  });

  it('answers 502 when the AFDC is down', async () => {
    server.use(http.get(AFDC, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/ev-chargers' })).statusCode).toBe(502);
  });
});

describe('fire danger (VTL-81)', () => {
  const SERVICE =
    'https://services5.arcgis.com/Uzks6LSde6r23wwG/arcgis/rest/services/Vermont_Fire_Danger_-_Public/FeatureServer/1/query';
  const dangerJson = JSON.parse(loadText('anr/fire-danger.geojson')) as Record<string, unknown>;

  it('serves the rating areas', async () => {
    server.use(http.get(SERVICE, () => HttpResponse.json(dangerJson)));
    const app = await loadApp();
    const res = await app.inject({ method: 'GET', url: '/api/fire-danger' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=900');
    expect(res.json<{ areas: unknown[] }>().areas).toHaveLength(5);
  });

  it('answers 502 when the service is down', async () => {
    server.use(http.get(SERVICE, () => new HttpResponse(null, { status: 503 })));
    const app = await loadApp();
    expect((await app.inject({ method: 'GET', url: '/api/fire-danger' })).statusCode).toBe(502);
  });
});

describe('ski webcams (VTL-88)', () => {
  it("serves each resort's checked camera, or its link", async () => {
    server.use(...skiWebcamHandlers);
    const app = await loadApp({ YOUTUBE_API_KEY: undefined });
    const res = await app.inject({ method: 'GET', url: '/api/ski-webcams' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=600');
    const body = res.json<{
      youtubeLookup: boolean;
      resorts: Record<string, { status: string; camera: { kind: string } | null; page: string }>;
    }>();
    expect(body.youtubeLookup).toBe(false);
    expect(body.resorts.sugarbush).toMatchObject({ status: 'ok', camera: { kind: 'live' } });
    expect(body.resorts['jay-peak']).toMatchObject({ status: 'ok', camera: { kind: 'still' } });
    expect(body.resorts.killington).toMatchObject({ camera: { kind: 'panorama' } });
    expect(body.resorts['burke-mountain']).toMatchObject({ camera: null });
  });

  it('falls back to the link when a still is refused', async () => {
    server.use(
      http.get('https://:sub.hdrelay.com/camera/*', () => new HttpResponse('no', { status: 403 })),
      ...skiWebcamHandlers,
    );
    const app = await loadApp();
    const body = (await app.inject({ method: 'GET', url: '/api/ski-webcams' })).json<{
      resorts: Record<string, { camera: unknown; reason?: string }>;
    }>();
    expect(body.resorts['pico-mountain']).toMatchObject({ camera: null, reason: 'image HTTP 403' });
  });
});

describe('point-to-point routing (/api/route)', () => {
  const TOMTOM = 'https://api.tomtom.com/routing/1/calculateRoute/:locations/json';
  const routeJson = JSON.parse(loadText('tomtom/route-btv-stowe.json')) as Record<string, unknown>;

  it('answers configured: false when TOMTOM_API_KEY is unset', async () => {
    const app = await loadApp({ TOMTOM_API_KEY: undefined });
    const res = await app.inject({
      method: 'GET',
      url: '/api/route?from=44.4759,-73.2121&to=44.5303,-72.7817',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ configured: false, route: null });
  });

  it('returns a traffic-aware route with 5-minute cache header', async () => {
    server.use(http.get(TOMTOM, () => HttpResponse.json(routeJson)));
    const app = await loadApp({ TOMTOM_API_KEY: 'test-tomtom-key' });
    const res = await app.inject({
      method: 'GET',
      url: '/api/route?from=44.4759,-73.2121&to=44.5303,-72.7817',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.json()).toMatchObject({
      configured: true,
      route: {
        distanceMi: 36.3,
        durationSec: 2940,
        trafficDelaySec: 180,
      },
    });
  });

  it('rejects missing, out-of-bounds, or identical coordinates with 400', async () => {
    const app = await loadApp({ TOMTOM_API_KEY: 'test-tomtom-key' });
    for (const q of [
      '',
      '?from=44.4759,-73.2121',
      '?from=10,-73&to=44.5,-72.8',
      '?from=44.4759,-73.2121&to=44.4759,-73.2121',
    ]) {
      const res = await app.inject({ method: 'GET', url: `/api/route${q}` });
      expect(res.statusCode, q).toBe(400);
    }
  });

  it('answers 404 when no drivable route exists and 502 when TomTom is down', async () => {
    server.use(http.get(TOMTOM, () => new HttpResponse(null, { status: 400 })));
    const app = await loadApp({ TOMTOM_API_KEY: 'test-tomtom-key' });
    const notFound = await app.inject({
      method: 'GET',
      url: '/api/route?from=44.4759,-73.2121&to=44.5303,-72.7817',
    });
    expect(notFound.statusCode).toBe(404);

    server.use(http.get(TOMTOM, () => new HttpResponse(null, { status: 503 })));
    const down = await app.inject({
      method: 'GET',
      url: '/api/route?from=44.2601,-72.5754&to=43.6106,-72.9726',
    });
    expect(down.statusCode).toBe(502);
  });
});

describe('camera snapshot history (/api/cameras/:id/history)', () => {
  const snapshotXml = loadText('c2c/cctvSnapshot.xml');

  it('lists historical frames and serves immutable frame JPEGs', async () => {
    server.use(http.get(VT511, () => HttpResponse.text(snapshotXml)));
    const app = await loadApp();

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/cameras/I-89%20SB%20BERLIN/history',
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.headers['cache-control']).toBe('public, max-age=60');
    const body = listRes.json<{ frames: { frameId: string; takenAt: string }[] }>();
    expect(body.frames).toHaveLength(1);
    const frame = body.frames[0]!;
    expect(frame.takenAt).toBe('2026-10-24T18:19:36.000Z');

    const imgRes = await app.inject({
      method: 'GET',
      url: `/api/cameras/I-89%20SB%20BERLIN/history/${frame.frameId}.jpg`,
    });
    expect(imgRes.statusCode).toBe(200);
    expect(imgRes.headers['content-type']).toBe('image/jpeg');
    expect(imgRes.headers['cache-control']).toBe('public, max-age=3600, immutable');
    expect(imgRes.rawPayload.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));

    const missing = await app.inject({
      method: 'GET',
      url: '/api/cameras/I-89%20SB%20BERLIN/history/9999999.jpg',
    });
    expect(missing.statusCode).toBe(404);

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/cameras/I-89%20SB%20BERLIN/history/not-a-number.jpg',
    });
    expect(invalid.statusCode).toBe(400);
  });
});
