/** /ski/<area>: one ski area's conditions, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadForecast, loadSkiResorts } from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';
import { renderSkiArea, renderSkiNotFound, skiAreaBySlug } from '../../src/seo/skiPages';

interface Context {
  env: { API_URL?: string };
  params: { slug?: string | string[] };
}

export async function onRequestGet({ env, params }: Context): Promise<Response> {
  const slug = typeof params.slug === 'string' ? params.slug.toLowerCase() : '';
  const area = skiAreaBySlug(slug);
  if (!area) return htmlResponse(renderSkiNotFound(), 404);
  const api = env.API_URL ?? DEFAULT_API;
  const [resorts, forecast] = await Promise.all([
    loadSkiResorts(api),
    loadForecast(area.lat, area.lng, api, 4),
  ]);
  return htmlResponse(renderSkiArea(area, { resorts, fetchedAt: new Date() }, forecast));
}
