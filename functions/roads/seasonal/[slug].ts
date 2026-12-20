/** /roads/seasonal/<road>: one seasonal road, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadForecast, loadVt511Events } from '../../../src/seo/data';
import { htmlResponse } from '../../../src/seo/page';
import {
  renderSeasonalNotFound,
  renderSeasonalRoad,
  seasonalForecastPoint,
  seasonalRoadBySlug,
} from '../../../src/seo/seasonalPages';

interface Context {
  env: { API_URL?: string };
  params: { slug?: string | string[] };
}

export async function onRequestGet({ env, params }: Context): Promise<Response> {
  const slug = typeof params.slug === 'string' ? params.slug.toLowerCase() : '';
  const road = seasonalRoadBySlug(slug);
  if (!road) return htmlResponse(renderSeasonalNotFound(), 404);
  const api = env.API_URL ?? DEFAULT_API;
  const { lat, lng } = seasonalForecastPoint(road);
  const [events, forecast] = await Promise.all([loadVt511Events(api), loadForecast(lat, lng, api)]);
  return htmlResponse(renderSeasonalRoad(road, { events, fetchedAt: new Date() }, forecast));
}
