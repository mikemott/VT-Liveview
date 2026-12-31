/**
 * VT-Liveview Backend App
 * Fastify + Apollo GraphQL server for weather data APIs.
 */

import Fastify, { type FastifyInstance, type FastifyRequest, type FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { timingSafeEqual } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { fastifyApolloDrainPlugin, fastifyApolloHandler } from '@as-integrations/fastify';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { resolvers } from './resolvers/index.js';
import { clearStationsCache } from './services/noaa.js';
import { fetchSkiConditions } from './services/skiConditions.js';
import {
  createTrafficCameraService,
  FRAME_ID_PATTERN,
  HISTORY_POLL_INTERVAL_MS,
} from './services/trafficCameras.js';
import { createCameraLocationService } from './services/cameraLocations.js';
import { createRoadWeatherService } from './services/roadWeather.js';
import { createHighwaySignService } from './services/highwaySigns.js';
import { createPlowTruckService } from './services/plowTrucks.js';
import { createSnowService } from './services/snow.js';
import { parseIncidentData, parseLaneClosureData } from './services/vt511Events.js';
import { createAirQualityService } from './services/airQuality.js';
import { createSkiWebcamService } from './services/skiWebcams.js';
import { createRiverService, GAUGE_ID } from './services/rivers.js';
import { createClimateService } from './services/climate.js';
import { createEvChargerService } from './services/evChargers.js';
import { createFireDangerService } from './services/fireDanger.js';
import { createPowerOutageService } from './services/powerOutages.js';
import { createRoutingService, type LatLng } from './services/routing.js';
import { cachedLoader } from './services/c2c.js';
import { validateEnv, isProd } from './types/index.js';
import { getDb, checkDatabaseHealth, isDatabaseEnabled } from './db/index.js';
import { getCollectorStatus } from './scheduler/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read GraphQL schema - handle both development (src/) and production (dist/) paths
function loadSchema(): string {
  const possiblePaths = [
    join(__dirname, 'schema.graphql'), // Development: running from src/
    join(__dirname, '..', 'src', 'schema.graphql'), // Production: running from dist/
  ];

  for (const schemaPath of possiblePaths) {
    try {
      return readFileSync(schemaPath, 'utf-8');
    } catch {
      // Try next path
    }
  }

  throw new Error(`Could not find schema.graphql. Searched: ${possiblePaths.join(', ')}`);
}

const typeDefs = loadSchema();

/**
 * Health check response type
 */
interface HealthResponse {
  status: string;
  timestamp: string;
  database?: {
    enabled: boolean;
    connected: boolean;
    latencyMs: number | null;
    error?: string;
  };
  collector?: {
    enabled: boolean;
    collectors: Record<
      string,
      {
        lastRun: Date | null;
        lastResult: number | null;
        lastError: string | null;
        nextRun: Date | null;
      }
    >;
  };
}

/**
 * Cache clear response type
 */
interface CacheClearResponse {
  cleared: boolean;
  timestamp: string;
  message: string;
}

/**
 * Error response type
 */
interface ErrorResponse {
  error: string;
}

export interface BuildServerOptions {
  /** Fastify logger setting; tests pass false */
  logger?: boolean;
  /** Run the 15-minute background camera snapshot history recorder (true in server.ts, false in tests) */
  enableCameraHistoryRecorder?: boolean;
}

/**
 * Build the Fastify app (plugins, GraphQL, routes) without listening or starting
 * the scheduler. Used by server.ts and by integration tests via fastify.inject().
 */
export async function buildServer(options: BuildServerOptions = {}): Promise<FastifyInstance> {
  // Validate environment variables at startup
  const env = validateEnv();
  const compassNetwork = env.LIVEVIEW_STATE === 'NH' ? 'NewHampshire' : 'Vermont';

  const fastify = Fastify({
    logger: options.logger ?? true,
  });

  // These services use Vermont-only upstreams. Do not return their data from
  // the NH deployment until state-appropriate providers are implemented.
  if (env.LIVEVIEW_STATE === 'NH') {
    const unavailable = new Set([
      '/api/plow-trucks',
      '/api/fire-danger',
      '/api/power-outages',
      '/api/ev-chargers',
      '/api/snow/reports',
      '/api/snow/depth',
      '/api/climate/today',
      '/api/ski-webcams',
      '/api/ski-conditions/refresh',
      '/api/air-quality/monitors',
    ]);
    fastify.addHook('onRequest', async (request, reply) => {
      const path = request.url.split('?')[0] ?? '';
      if (unavailable.has(path) || /^\/api\/cameras\/[^/]+\/location$/.test(path)) {
        return reply.code(503).send({ error: 'This source is not available for New Hampshire' });
      }
    });
  }

  // Parse allowed origins from environment
  const allowedOrigins = new Set(
    (env.ALLOWED_ORIGINS ?? 'https://vtliveview.com')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  // Keep the existing production allowlist intact. Only the configured stable
  // staging origin is added; other branch and hash previews are not trusted.
  if (env.STAGING_ORIGIN) allowedOrigins.add(env.STAGING_ORIGIN);

  // Enable CORS with origin validation callback
  await fastify.register(cors, {
    origin: isProd()
      ? (origin, callback) => {
          // Allow requests with no origin (same-origin, curl, etc.)
          if (!origin) {
            callback(null, true);
            return;
          }
          // Validate against allowlist
          if (allowedOrigins.has(origin)) {
            callback(null, true);
          } else {
            fastify.log.warn(`CORS blocked request from origin: ${origin}`);
            callback(new Error('Not allowed by CORS'), false);
          }
        }
      : true, // Allow all origins in development
    methods: ['GET', 'POST', 'OPTIONS'],
    exposedHeaders: ['X-Camera-Frozen'],
    maxAge: 86400, // Cache preflight responses for 24 hours
  });

  // Rate limiting for proxy endpoints (RATE_LIMIT_MAX per minute, default 300)
  await fastify.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    // Behind Fly every request comes from the proxy, so request.ip would put all
    // visitors in one bucket. Fly's proxy sets Fly-Client-IP to the real client
    // (FINDINGS H3). Off Fly the header isn't trusted: anyone could send it.
    keyGenerator: (request) => {
      const flyClientIp = request.headers['fly-client-ip'];
      return env.FLY_APP_NAME && typeof flyClientIp === 'string' && flyClientIp
        ? flyClientIp
        : request.ip;
    },
    // Only apply to API routes, not GraphQL or health
    allowList: (request) => {
      // Path only: GET /graphql carries its query in the query string
      const path = request.url.split('?')[0];
      return path === '/health' || path === '/graphql';
    },
  });

  // Create Apollo Server
  const apollo = new ApolloServer({
    typeDefs,
    resolvers,
    plugins: [fastifyApolloDrainPlugin(fastify)],
    introspection: true, // Enable GraphQL playground
  });

  await apollo.start();

  // Register Apollo handler
  fastify.post('/graphql', fastifyApolloHandler(apollo));
  fastify.get('/graphql', fastifyApolloHandler(apollo));

  // Health check endpoint
  // Returns 503 when degraded so Fly's HTTP check (top-level [checks] in fly.toml:
  // monitoring/deploy gating, not routing) reflects a database outage.
  fastify.get('/health', async (_request, reply): Promise<HealthResponse> => {
    const response: HealthResponse = {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };

    // Add database status if configured
    if (isDatabaseEnabled()) {
      const dbHealth = await checkDatabaseHealth();
      response.database = {
        enabled: true,
        connected: dbHealth.connected,
        latencyMs: dbHealth.latencyMs,
        ...(dbHealth.error && { error: dbHealth.error }),
      };

      // Mark as degraded if database is down
      if (!dbHealth.connected) {
        response.status = 'degraded';
      }
    } else {
      response.database = {
        enabled: false,
        connected: false,
        latencyMs: null,
      };
    }

    // Add collector status
    response.collector = getCollectorStatus();

    if (response.status !== 'ok') {
      reply.code(503);
    }
    return response;
  });

  // Admin endpoint to clear weather station cache
  fastify.post(
    '/admin/clear-cache',
    async (
      request: FastifyRequest,
      reply: FastifyReply,
    ): Promise<CacheClearResponse | ErrorResponse> => {
      // Require auth token in production
      if (isProd()) {
        const adminToken = request.headers['x-admin-token'];

        // Check if admin token is configured
        if (!env.ADMIN_TOKEN) {
          fastify.log.error('Admin endpoint accessed but ADMIN_TOKEN not configured');
          reply.code(401);
          return { error: 'Unauthorized' };
        }

        // Use timing-safe comparison to prevent timing attacks
        const tokenValid =
          typeof adminToken === 'string' &&
          adminToken.length === env.ADMIN_TOKEN.length &&
          timingSafeEqual(Buffer.from(adminToken), Buffer.from(env.ADMIN_TOKEN));

        if (!tokenValid) {
          // Log failed access attempts with IP (but not the attempted token)
          // Note: Only use request.ip (derived from socket) since trustProxy is not enabled.
          // x-forwarded-for can be spoofed without a trusted proxy configuration.
          fastify.log.warn(`Failed admin access attempt from IP: ${request.ip}`);
          reply.code(401);
          return { error: 'Unauthorized' };
        }
      }
      const result = clearStationsCache();
      return { ...result, message: 'Weather station cache cleared' };
    },
  );

  // VT 511 proxy endpoints
  const VT_511_BASE = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
  const vt511FetchOptions: RequestInit = {
    headers: {
      'User-Agent': `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
    },
  };

  // Relay upstream XML; a non-2xx upstream is reported as 502 instead of a 200 XML body.
  // Each feed is cached for a minute (every open page polls every 2 minutes) and
  // a failed refresh serves the last copy (VTL-89).
  const VT511_TTL_MS = 60_000;
  const VT511_TIMEOUT_MS = 10_000;
  class Vt511UpstreamError extends Error {}
  const proxyVt511 = (path: string, dataType: string, label: string): (() => Promise<string>) => {
    const feed = cachedLoader(
      VT511_TTL_MS,
      async (): Promise<string> => {
        const response = await fetch(
          `${VT_511_BASE}?networks=${compassNetwork}&dataTypes=${dataType}`,
          {
            ...vt511FetchOptions,
            signal: AbortSignal.timeout(VT511_TIMEOUT_MS),
          },
        );
        if (!response.ok) {
          throw new Vt511UpstreamError(`VT 511 upstream returned ${response.status}`);
        }
        return response.text();
      },
      env.LIVEVIEW_STATE === 'VT',
    );
    fastify.get(path, async (_request: FastifyRequest, reply: FastifyReply): Promise<void> => {
      try {
        const xml = await feed.get();
        reply.type('text/xml').send(xml);
      } catch (error) {
        if (error instanceof Vt511UpstreamError) {
          reply.code(502).send({ error: error.message });
          return;
        }
        reply.code(500).send({ error: `Failed to fetch VT 511 ${label} data` });
      }
    });
    return () => feed.get();
  };

  const incidentXml = proxyVt511('/api/vt511/incidents', 'incidentData', 'incident');
  const closureXml = proxyVt511('/api/vt511/closures', 'laneClosureData', 'lane closure');

  // The same two feeds parsed here, for the search pages (functions/), which
  // run where there's no XML parser. One feed down still returns the other,
  // and says which is missing; both down is a 502.
  fastify.get('/api/vt511/events', async (_request: FastifyRequest, reply: FastifyReply) => {
    const [incidents, closures] = await Promise.allSettled([incidentXml(), closureXml()]);
    if (incidents.status === 'rejected' && closures.status === 'rejected') {
      reply.code(502);
      return { error: 'VT 511 is unavailable' };
    }
    const unavailable = [
      incidents.status === 'rejected' && 'VT 511 incidents',
      closures.status === 'rejected' && 'VT 511 lane closures',
    ].filter((x): x is string => Boolean(x));
    reply.header('Cache-Control', 'public, max-age=60');
    return {
      events: [
        ...(incidents.status === 'fulfilled' ? parseIncidentData(incidents.value) : []),
        ...(closures.status === 'fulfilled' ? parseLaneClosureData(closures.value) : []),
      ],
      unavailable,
    };
  });
  // Traffic flow data endpoints
  proxyVt511('/api/vt511/traffic-conditions', 'trafficCondData', 'traffic condition');
  proxyVt511('/api/vt511/network', 'networkData', 'network');

  // Traffic cameras (VTL-56) + rolling snapshot history for time-lapse playback.
  // One service per server instance: its caches are per-process, and tests get a
  // fresh one with each buildServer().
  const cameras = createTrafficCameraService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
    Date.now,
    {},
    compassNetwork,
  );
  if (options.enableCameraHistoryRecorder) {
    const capture = (): void => {
      cameras.captureHistoryNow().catch((err: unknown) => {
        fastify.log.warn({ err }, 'Background camera history capture failed');
      });
    };
    const initialTimer = setTimeout(capture, 15_000);
    initialTimer.unref();
    const interval = setInterval(capture, HISTORY_POLL_INTERVAL_MS);
    interval.unref();
    fastify.addHook('onClose', () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    });
  }
  const cameraLocations = createCameraLocationService();

  // Road weather stations (VTL-61): pavement temperature, surface condition
  const roadWeather = createRoadWeatherService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
    compassNetwork,
  );

  fastify.get('/api/road-weather', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const stations = await roadWeather.getStations();
      reply.header('Cache-Control', 'public, max-age=120');
      return { stations };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Road weather fetch failed');
      reply.code(502);
      return { error: 'Road weather stations are unavailable' };
    }
  });

  // Highway message signs: chain-up rules, low-grip warnings, closures
  const highwaySigns = createHighwaySignService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
    compassNetwork,
  );

  fastify.get('/api/highway-signs', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const signs = await highwaySigns.getSigns();
      reply.header('Cache-Control', 'public, max-age=60');
      return { signs };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Highway sign fetch failed');
      reply.code(502);
      return { error: 'Highway message signs are unavailable' };
    }
  });

  // VTrans plow trucks with AVL units, from the Plow Finder map's data file
  const plowTrucks = createPlowTruckService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
  );

  fastify.get('/api/plow-trucks', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const trucks = await plowTrucks.getTrucks();
      reply.header('Cache-Control', 'public, max-age=30');
      return { trucks };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Plow truck fetch failed');
      reply.code(502);
      return { error: 'Plow trucks are unavailable' };
    }
  });

  // Snow at a point: NOHRSC depth, and NWS snowfall reports nearby
  const snow = createSnowService(`VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`);

  fastify.get('/api/snow/reports', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const reports = await snow.getReports();
      reply.header('Cache-Control', 'public, max-age=300');
      return { reports };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Snowfall reports fetch failed');
      reply.code(502);
      return { error: 'Snowfall reports are unavailable' };
    }
  });

  fastify.get<{ Querystring: { lat?: string; lon?: string } }>(
    '/api/snow/depth',
    async (request, reply) => {
      const lat = Number(request.query.lat);
      const lon = Number(request.query.lon);
      // The Vermont map area (src/utils/urlState.ts)
      if (!(lat >= 40.5 && lat <= 47.5 && lon >= -77.5 && lon <= -68.5)) {
        reply.code(400);
        return { error: 'lat and lon must be within the Vermont map area' };
      }
      try {
        const depth = await snow.getDepth(lat, lon);
        reply.header('Cache-Control', 'public, max-age=1800');
        return depth;
      } catch (error) {
        fastify.log.warn({ err: error }, 'Snow depth fetch failed');
        reply.code(502);
        return { error: 'Snow depth is unavailable' };
      }
    },
  );

  // Air quality from EPA AirNow (VTL-75)
  const airQuality = createAirQualityService(env.AIRNOW_API_KEY);

  fastify.get(
    '/api/air-quality/monitors',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      // Not configured is a normal empty answer, not an error: browsers log
      // every 4xx/5xx to the console
      if (!airQuality.configured) return { configured: false, monitors: [] };
      try {
        const monitors = await airQuality.getMonitors();
        reply.header('Cache-Control', 'public, max-age=600');
        return { monitors };
      } catch (error) {
        fastify.log.warn({ err: error }, 'Air quality monitors fetch failed');
        reply.code(502);
        return { error: 'Air quality monitors are unavailable' };
      }
    },
  );

  fastify.get<{ Querystring: { lat?: string; lon?: string } }>(
    '/api/air-quality',
    async (request, reply) => {
      const lat = Number(request.query.lat);
      const lon = Number(request.query.lon);
      // Same bounds the map allows (src/utils/urlState.ts)
      if (!(lat >= 40.5 && lat <= 47.5 && lon >= -77.5 && lon <= -68.5)) {
        reply.code(400);
        return { error: 'lat and lon must be within the Vermont map area' };
      }
      if (!airQuality.configured) return { configured: false, current: null, forecast: [] };
      try {
        const result = await airQuality.getPoint(lat, lon);
        reply.header('Cache-Control', 'public, max-age=600');
        return result;
      } catch (error) {
        fastify.log.warn({ err: error }, 'Air quality fetch failed');
        reply.code(502);
        return { error: 'Air quality is unavailable' };
      }
    },
  );

  // Ski resort base cameras, checked and resolved (VTL-87/88)
  const skiWebcams = createSkiWebcamService(env.YOUTUBE_API_KEY);

  fastify.get('/api/ski-webcams', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = await skiWebcams.get();
      reply.header('Cache-Control', 'public, max-age=600');
      return result;
    } catch (error) {
      fastify.log.warn({ err: error }, 'Ski webcam check failed');
      reply.code(502);
      return { error: 'Ski webcams are unavailable' };
    }
  });

  // River and lake levels from NWPS (VTL-81)
  const rivers = createRiverService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
    Date.now,
    env.LIVEVIEW_STATE,
  );

  fastify.get('/api/rivers', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const gauges = await rivers.getGauges();
      reply.header('Cache-Control', 'public, max-age=300');
      return { gauges };
    } catch (error) {
      fastify.log.warn({ err: error }, 'River gauges fetch failed');
      reply.code(502);
      return { error: 'River gauges are unavailable' };
    }
  });

  fastify.get<{ Params: { id: string } }>('/api/rivers/:id', async (request, reply) => {
    const { id } = request.params;
    if (!GAUGE_ID.test(id)) {
      reply.code(400);
      return { error: 'Not a gauge id' };
    }
    try {
      // Only gauges we list: the detail route is not a general NWPS proxy
      const known = (await rivers.getGauges()).some((g) => g.id === id);
      const detail = known ? await rivers.getGauge(id) : null;
      if (!detail) {
        reply.code(404);
        return { error: 'No such gauge' };
      }
      reply.header('Cache-Control', 'public, max-age=300');
      return detail;
    } catch (error) {
      fastify.log.warn({ err: error }, 'River gauge fetch failed');
      reply.code(502);
      return { error: 'River gauge is unavailable' };
    }
  });

  // Today's normals and records for the weather card (VTL-81)
  const climate = createClimateService();

  fastify.get<{ Querystring: { lat?: string; lon?: string } }>(
    '/api/climate/today',
    async (request, reply) => {
      const lat = Number(request.query.lat);
      const lon = Number(request.query.lon);
      // Same bounds the map allows (src/utils/urlState.ts)
      if (!(lat >= 40.5 && lat <= 47.5 && lon >= -77.5 && lon <= -68.5)) {
        reply.code(400);
        return { error: 'lat and lon must be within the Vermont map area' };
      }
      try {
        const day = await climate.getDay(lat, lon);
        reply.header('Cache-Control', 'public, max-age=3600');
        return day;
      } catch (error) {
        fastify.log.warn({ err: error }, 'Climate normals fetch failed');
        reply.code(502);
        return { error: 'Climate normals are unavailable' };
      }
    },
  );

  // Public EV charging stations from the DOE AFDC (VTL-81)
  const evChargers = createEvChargerService(env.AFDC_API_KEY);

  fastify.get('/api/ev-chargers', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const stations = await evChargers.getStations();
      reply.header('Cache-Control', 'public, max-age=3600');
      return { stations };
    } catch (error) {
      fastify.log.warn({ err: error }, 'EV charger fetch failed');
      reply.code(502);
      return { error: 'EV chargers are unavailable' };
    }
  });

  // Fire danger ratings from Vermont FPR (VTL-81)
  const fireDanger = createFireDangerService();

  fastify.get('/api/fire-danger', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const danger = await fireDanger.get();
      reply.header('Cache-Control', 'public, max-age=900');
      return danger;
    } catch (error) {
      fastify.log.warn({ err: error }, 'Fire danger fetch failed');
      reply.code(502);
      return { error: 'Fire danger ratings are unavailable' };
    }
  });

  // Statewide power outages (vtoutages.org) enriched with GMP GeoJSON incidents
  const powerOutages = createPowerOutageService(
    `VT-Liveview/1.0 (${env.CONTACT_EMAIL ?? 'weather-app'})`,
  );

  fastify.get('/api/power-outages', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const snapshot = await powerOutages.get();
      reply.header('Cache-Control', 'public, max-age=180');
      return snapshot;
    } catch (error) {
      fastify.log.warn({ err: error }, 'Power outage fetch failed');
      reply.code(502);
      return { error: 'Power outage data is unavailable' };
    }
  });

  // Point-to-point driving routes from TomTom ("Check a drive")
  const routing = createRoutingService(env.TOMTOM_API_KEY);
  const parseRouteCoord = (raw: string | undefined): LatLng | null => {
    if (!raw) return null;
    const parts = raw.split(',');
    if (parts.length !== 2) return null;
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    // Same bounds the map allows (src/utils/urlState.ts)
    if (!(lat >= 40.5 && lat <= 47.5 && lng >= -77.5 && lng <= -68.5)) return null;
    return [lat, lng];
  };

  fastify.get<{ Querystring: { from?: string; to?: string } }>(
    '/api/route',
    async (request, reply) => {
      const from = parseRouteCoord(request.query.from);
      const to = parseRouteCoord(request.query.to);
      if (!from || !to) {
        reply.code(400);
        return { error: 'from and to must be lat,lng coordinates within the Vermont map area' };
      }
      if (Math.hypot(from[0] - to[0], from[1] - to[1]) < 0.0005) {
        reply.code(400);
        return { error: 'from and to must be different locations' };
      }
      // Not configured is a normal empty answer, not an error: browsers log
      // every 4xx/5xx to the console
      if (!routing.configured) return { configured: false, route: null };
      try {
        const route = await routing.getRoute(from, to);
        if (!route) {
          reply.code(404);
          return { error: 'No driving route found between these locations' };
        }
        reply.header('Cache-Control', 'public, max-age=300');
        return { configured: true, route };
      } catch (error) {
        fastify.log.warn({ err: error }, 'Routing fetch failed');
        reply.code(502);
        return { error: 'Driving route is temporarily unavailable' };
      }
    },
  );

  fastify.get('/api/cameras', async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const list = await cameras.getCameras();
      reply.header('Cache-Control', 'public, max-age=300');
      return { cameras: list };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Traffic camera list fetch failed');
      reply.code(502);
      return { error: 'Traffic camera list is unavailable' };
    }
  });

  // Where a camera is, in words: town, mile marker, nearest exit… (VTL-94)
  fastify.get<{ Params: { id: string } }>(
    '/api/cameras/:id/location',
    async (request, reply): Promise<void> => {
      let camera;
      try {
        camera = (await cameras.getCameras()).find((c) => c.id === request.params.id);
      } catch (error) {
        fastify.log.warn({ err: error }, 'Traffic camera list fetch failed');
        reply.code(502).send({ error: 'Traffic camera list is unavailable' });
        return;
      }
      if (!camera) {
        reply.code(404).send({ error: 'Unknown camera' });
        return;
      }
      try {
        const location = await cameraLocations.get(camera.id, camera);
        reply.header('Cache-Control', 'public, max-age=86400').send({ location });
      } catch (error) {
        fastify.log.warn({ err: error }, 'Camera location lookup failed');
        reply.code(502).send({ error: 'Camera location is unavailable' });
      }
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/api/cameras/:id/snapshot.jpg',
    async (request, reply): Promise<void> => {
      try {
        const snapshot = await cameras.getSnapshot(request.params.id);
        if (!snapshot) {
          reply.code(404).send({ error: 'No current image for this camera' });
          return;
        }
        reply.type('image/jpeg').header('Cache-Control', 'public, max-age=60');
        if (snapshot.frozen) reply.header('X-Camera-Frozen', 'true');
        // Provider timestamp is not proof that the visual scene changed.
        if (snapshot.takenAt) {
          reply.header('Last-Modified', new Date(snapshot.takenAt).toUTCString());
        }
        reply.send(snapshot.jpeg);
      } catch (error) {
        fastify.log.warn({ err: error }, 'Traffic camera snapshot fetch failed');
        reply.code(502).send({ error: 'Traffic camera images are unavailable' });
      }
    },
  );

  // Rolling snapshot history for camera time-lapse playback
  fastify.get<{ Params: { id: string } }>('/api/cameras/:id/history', async (request, reply) => {
    try {
      const frames = await cameras.getHistory(request.params.id);
      reply.header('Cache-Control', 'public, max-age=60');
      return { frames };
    } catch (error) {
      fastify.log.warn({ err: error }, 'Traffic camera history fetch failed');
      reply.code(502);
      return { error: 'Traffic camera history is unavailable' };
    }
  });

  fastify.get<{ Params: { id: string; frameId: string } }>(
    '/api/cameras/:id/history/:frameId.jpg',
    async (request, reply): Promise<void> => {
      const { id, frameId } = request.params;
      if (!FRAME_ID_PATTERN.test(frameId)) {
        reply.code(400).send({ error: 'Invalid frame id' });
        return;
      }
      const frame = cameras.getHistoryFrame(id, frameId);
      if (!frame) {
        reply.code(404).send({ error: 'Historical camera frame not found' });
        return;
      }
      reply.type('image/jpeg').header('Cache-Control', 'public, max-age=3600, immutable');
      if (frame.takenAt) {
        reply.header('Last-Modified', new Date(frame.takenAt).toUTCString());
      }
      reply.send(frame.jpeg);
    },
  );

  // Ski conditions cache refresh endpoint
  fastify.post(
    '/api/ski-conditions/refresh',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      try {
        const resorts = await fetchSkiConditions();
        return {
          success: true,
          updated: new Date().toISOString(),
          resortCount: resorts.length,
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        reply.code(500);
        return {
          success: false,
          error: errorMessage,
        };
      }
    },
  );

  // Initialize database connection (if configured)
  if (isDatabaseEnabled()) {
    const db = getDb();
    if (db) {
      fastify.log.info('Database connection established');
    }
  } else {
    fastify.log.info('Database not configured, historical data features disabled');
  }

  // Start server
  return fastify;
}
