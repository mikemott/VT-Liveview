/** /creemees: Vermont creemee stands by county, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadCreemeeStands } from '../src/seo/data';
import { htmlResponse } from '../src/seo/page';
import { renderCreemeePage } from '../src/seo/creemeePage';

interface Context {
  env: { API_URL?: string };
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const stands = await loadCreemeeStands(env.API_URL ?? DEFAULT_API);
  return htmlResponse(renderCreemeePage({ stands, fetchedAt: new Date() }));
}
