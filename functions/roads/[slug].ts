/** /roads/<corridor>: one road's conditions, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadForecast, loadRoadData } from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';
import {
  corridorBySlug,
  forecastPointFor,
  renderCorridorPage,
  renderNotFound,
} from '../../src/seo/roadPages';

interface Context {
  env: { API_URL?: string };
  params: { slug?: string | string[] };
}

export async function onRequestGet({ env, params }: Context): Promise<Response> {
  const slug = typeof params.slug === 'string' ? params.slug.toLowerCase() : '';
  const corridor = corridorBySlug(slug);
  if (!corridor) return htmlResponse(renderNotFound(), 404);
  const api = env.API_URL ?? DEFAULT_API;
  const { lat, lng } = forecastPointFor(corridor);
  const [data, forecast] = await Promise.all([loadRoadData(api), loadForecast(lat, lng, api)]);
  return htmlResponse(renderCorridorPage(corridor, data, forecast));
}
