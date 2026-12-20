/** /plows: VTrans plow trucks by county, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadPlowTrucks } from '../src/seo/data';
import { htmlResponse } from '../src/seo/page';
import { renderPlowPage } from '../src/seo/plowPage';

interface Context {
  env: { API_URL?: string };
}

export async function onRequestGet({ env }: Context): Promise<Response> {
  const trucks = await loadPlowTrucks(env.API_URL ?? DEFAULT_API);
  return htmlResponse(renderPlowPage({ trucks, fetchedAt: new Date() }));
}
