// The edge request path is counted in Cloudflare HTTP analytics. No database,
// cookies, request body, identifiers, third-party analytics SDK, or logs here.
import { isUsageEvent } from '../../../src/utils/featureUsage';

interface Context {
  request: Request;
  params: { event: string | string[] };
}

export function onRequest({ request, params }: Context): Response {
  const url = new URL(request.url);
  const valid =
    request.method === 'POST' &&
    typeof params.event === 'string' &&
    isUsageEvent(params.event) &&
    !url.search &&
    request.body === null &&
    request.headers.get('sec-fetch-site') !== 'cross-site';
  return new Response(null, {
    status: valid ? 204 : 404,
    headers: { 'Cache-Control': 'no-store' },
  });
}
