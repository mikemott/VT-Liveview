/** /cameras: browsable VTrans traffic camera gallery, server-rendered for search (src/seo/) */
import { DEFAULT_API, loadCameras } from '../src/seo/data';
import { htmlResponse } from '../src/seo/page';
import { renderCamerasPage } from '../src/seo/cameraPage';

interface Context {
  request: Request;
  env: { API_URL?: string };
}

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const api = env.API_URL ?? DEFAULT_API;
  const url = new URL(request.url);
  const road = url.searchParams.get('road');
  const cameras = await loadCameras(api);
  return htmlResponse(renderCamerasPage({ cameras, road, api, fetchedAt: new Date() }));
}
