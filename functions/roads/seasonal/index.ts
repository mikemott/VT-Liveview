/** /roads/seasonal: roads that close for winter, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadVt511Events } from '../../../src/seo/data';
import { htmlResponse } from '../../../src/seo/page';
import { renderSeasonalIndex } from '../../../src/seo/seasonalPages';

interface Context {
  env: { API_URL?: string };
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const events = await loadVt511Events(env.API_URL ?? DEFAULT_API);
  return htmlResponse(renderSeasonalIndex({ events, fetchedAt: new Date() }));
}
