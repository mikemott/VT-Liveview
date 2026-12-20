/** /roads: statewide road conditions, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadRoadData } from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';
import { renderRoadsIndex } from '../../src/seo/roadPages';

interface Context {
  env: { API_URL?: string };
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const data = await loadRoadData(env.API_URL ?? DEFAULT_API);
  return htmlResponse(renderRoadsIndex(data));
}
