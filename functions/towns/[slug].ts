/** /towns/<town>: weather, alerts and roads around a town, server-rendered for search (src/seo/) */
import {
  DEFAULT_API,
  loadCreemeeStands,
  loadCurrentWeather,
  loadForecast,
  loadRoadData,
  loadSkiResorts,
  loadWinterOutlook,
} from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';
import { placeOf, renderTownNotFound, renderTownPage, townBySlug } from '../../src/seo/townPages';

interface Context {
  env: { API_URL?: string };
  params: { slug?: string | string[] };
}

export async function onRequestGet({ env, params }: Context): Promise<Response> {
  const slug = typeof params.slug === 'string' ? params.slug.toLowerCase() : '';
  const page = townBySlug(slug);
  if (!page) return htmlResponse(renderTownNotFound(), 404);
  const api = env.API_URL ?? DEFAULT_API;
  const { lat, lng } = placeOf(page);
  const [road, current, outlook, forecast, ski, creemees] = await Promise.all([
    loadRoadData(api),
    loadCurrentWeather(lat, lng, api),
    loadWinterOutlook(lat, lng, api),
    loadForecast(lat, lng, api, 4),
    loadSkiResorts(api),
    loadCreemeeStands(api),
  ]);
  return htmlResponse(renderTownPage(page, { road, current, outlook, forecast, ski, creemees }));
}
