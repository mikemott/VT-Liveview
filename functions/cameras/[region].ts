/** /cameras/<region>: webcams in one part of Vermont, server-rendered for search (src/seo/) */
import { cameraRegionBySlug } from '../../src/seo/cameraRegions';
import { renderCamerasNotFound, renderCamerasPage } from '../../src/seo/cameraPage';
import { DEFAULT_API, loadCameras } from '../../src/seo/data';
import { htmlResponse } from '../../src/seo/page';

interface Context {
  env: { API_URL?: string };
  params: { region?: string | string[] };
}

export async function onRequestGet({ env, params }: Context): Promise<Response> {
  const slug = typeof params.region === 'string' ? params.region.toLowerCase() : '';
  const region = cameraRegionBySlug(slug);
  if (!region) return htmlResponse(renderCamerasNotFound(), 404);
  const api = env.API_URL ?? DEFAULT_API;
  const cameras = await loadCameras(api);
  return htmlResponse(renderCamerasPage({ cameras, region, api, fetchedAt: new Date() }));
}
