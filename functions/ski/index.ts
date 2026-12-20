/** /ski: conditions at every Vermont ski area, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadSkiResorts } from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';
import { renderSkiIndex } from '../../src/seo/skiPages';

interface Context {
  env: { API_URL?: string };
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const resorts = await loadSkiResorts(env.API_URL ?? DEFAULT_API);
  return htmlResponse(renderSkiIndex({ resorts, fetchedAt: new Date() }));
}
