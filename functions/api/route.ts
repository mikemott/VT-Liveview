/**
 * Cloudflare Pages Function for GET /api/route ("Check a drive").
 *
 * Uses the project's TOMTOM_API_KEY or existing VITE_TOMTOM_API_KEY with
 * 5-minute Cloudflare edge caching so point-to-point routing works immediately
 * on vtliveview.com and preview deployments without extra Fly.io configuration.
 */
import {
  parseRouteCoord,
  parseTomTomRoute,
  TOMTOM_ROUTING_BASE,
} from '../../src/utils/tomtomRoute';

interface Env {
  TOMTOM_API_KEY?: string;
  VITE_TOMTOM_API_KEY?: string;
}

interface Context {
  request: Request;
  env: Env;
}

const REQUEST_TIMEOUT_MS = 10_000;
const EDGE_CACHE_S = 300;

function json(
  body: unknown,
  status = 200,
  cacheControl = 'no-store',
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
      ...extraHeaders,
    },
  });
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const url = new URL(request.url);
  const from = parseRouteCoord(url.searchParams.get('from'));
  const to = parseRouteCoord(url.searchParams.get('to'));

  if (!from || !to) {
    return json(
      { error: 'from and to must be lat,lng coordinates within the Vermont map area' },
      400,
    );
  }
  if (Math.hypot(from[0] - to[0], from[1] - to[1]) < 0.0005) {
    return json({ error: 'from and to must be different locations' }, 400);
  }

  const apiKey = env.TOMTOM_API_KEY || env.VITE_TOMTOM_API_KEY;
  if (!apiKey) {
    return json({ configured: false, route: null }, 200);
  }

  // Round to 3 decimals (~110 m) for TomTom URL so Cloudflare edge caches repeat routes
  const locations = `${from[0].toFixed(3)},${from[1].toFixed(3)}:${to[0].toFixed(3)},${to[1].toFixed(3)}`;
  const upstream = new URL(`${TOMTOM_ROUTING_BASE}/${locations}/json`);
  upstream.searchParams.set('key', apiKey);
  upstream.searchParams.set('traffic', 'true');
  upstream.searchParams.set('travelMode', 'car');
  upstream.searchParams.set('routeType', 'fastest');

  try {
    const res = await fetch(upstream.toString(), {
      headers: {
        Referer: 'https://vtliveview.com/',
        Origin: 'https://vtliveview.com',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cf: { cacheTtl: EDGE_CACHE_S, cacheEverything: true },
    } as RequestInit);

    if (res.status === 400) {
      return json({ error: 'No driving route found between these locations' }, 404);
    }
    if (!res.ok) {
      return json({ error: 'Driving route is temporarily unavailable' }, 502, 'no-store', {
        'x-route-upstream-status': String(res.status),
      });
    }

    const route = parseTomTomRoute(await res.json());
    if (!route) {
      return json({ error: 'No driving route found between these locations' }, 404);
    }
    return json({ configured: true, route }, 200, `public, max-age=${EDGE_CACHE_S}`);
  } catch {
    return json({ error: 'Driving route is temporarily unavailable' }, 502);
  }
}
