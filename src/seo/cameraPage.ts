/** /cameras: browsable VTrans traffic camera gallery, filterable by highway */
import type { TrafficCamera } from '../services/cameraApi';
import { groupCameraSites, type CameraSite } from '../utils/cameraSites';
import { nearestTown } from '../utils/geo';
import { DEFAULT_API } from './data';
import { esc, renderPage } from './page';
import { updatedLine } from './roadPages';

export interface CameraPageData {
  /** null: the VTrans camera feed is down */
  cameras: TrafficCamera[] | null;
  /** Optional highway filter from ?road=I-89 */
  road?: string | null | undefined;
  /** Public API origin used for camera snapshot URLs */
  api?: string | undefined;
  fetchedAt: Date;
}

const OTHER_ROAD = 'Other roads';

function normalizeRoad(roadway: string | null | undefined): string {
  const clean = roadway?.trim().toUpperCase() ?? '';
  return clean || OTHER_ROAD;
}

/** Sort highways naturally: Interstates first (I-89, I-91), then US, then VT, then Other. */
export function sortRoadways(roads: Iterable<string>): string[] {
  const rank = (r: string): [number, number, string] => {
    if (r === OTHER_ROAD) return [9, 9999, r];
    const m = /^(I|US|VT)-?(\d+)/.exec(r);
    if (!m) return [4, 9999, r];
    const group = m[1] === 'I' ? 0 : m[1] === 'US' ? 1 : 2;
    return [group, parseInt(m[2]!, 10), r];
  };
  return [...new Set(roads)].sort((a, b) => {
    const [ga, na, sa] = rank(a);
    const [gb, nb, sb] = rank(b);
    return ga - gb || na - nb || sa.localeCompare(sb);
  });
}

function cameraMapUrl(camera: TrafficCamera): string {
  return `/?map=12/${camera.lat.toFixed(4)}/${camera.lng.toFixed(4)}&layers=cameras&sel=camera:${encodeURIComponent(camera.id)}`;
}

function renderSiteCard(site: CameraSite, api: string): string {
  const cam = site.primary;
  const town = nearestTown(cam.lat, cam.lng);
  const metaParts = [
    cam.roadway,
    town ? `${town.name}` : null,
    site.views.length > 1 ? `${site.views.length} views` : null,
  ].filter(Boolean);
  const imgUrl = `${api}/api/cameras/${encodeURIComponent(cam.id)}/snapshot.jpg`;
  return `<article class="cam-card">
<a href="${esc(cameraMapUrl(cam))}" class="cam-card-link">
<img src="${esc(imgUrl)}" alt="Live VTrans camera at ${esc(cam.name)}" loading="lazy" width="320" height="180">
<div class="cam-card-body">
<strong class="cam-card-name">${esc(cam.name)}</strong>
${metaParts.length ? `<span class="small">${esc(metaParts.join(' · '))}</span>` : ''}
</div>
</a>
</article>`;
}

export function renderCamerasPage(data: CameraPageData): string {
  const api = data.api ?? DEFAULT_API;
  const sites = groupCameraSites(data.cameras ?? []);
  const onlineSites = sites.filter((s) => s.primary.online);
  const offlineSites = sites.filter((s) => !s.primary.online);

  const byRoad = new Map<string, CameraSite[]>();
  for (const site of onlineSites) {
    const road = normalizeRoad(site.primary.roadway);
    byRoad.set(road, [...(byRoad.get(road) ?? []), site]);
  }
  const roadways = sortRoadways(byRoad.keys());

  const requestedRoad = data.road ? normalizeRoad(data.road) : null;
  const activeRoad = requestedRoad && byRoad.has(requestedRoad) ? requestedRoad : null;

  const filterBar =
    roadways.length > 1
      ? `<nav class="filter-pills" aria-label="Filter cameras by highway">
<a href="/cameras"${activeRoad === null ? ' aria-current="true"' : ''}>All (${onlineSites.length})</a>
${roadways
  .map((road) => {
    const count = byRoad.get(road)?.length ?? 0;
    const isCurrent = activeRoad === road;
    return `<a href="/cameras?road=${encodeURIComponent(road)}"${isCurrent ? ' aria-current="true"' : ''}>${esc(road)} (${count})</a>`;
  })
  .join('')}
</nav>`
      : '';

  let content: string;
  if (data.cameras === null) {
    content = `<p>The VTrans traffic camera list isn't answering right now. Try again in a few minutes, or open the live map.</p>`;
  } else if (onlineSites.length === 0) {
    content = `<p>No VTrans traffic cameras are reporting online right now.</p>`;
  } else {
    const visibleRoads = activeRoad ? [activeRoad] : roadways;
    const sections = visibleRoads
      .map((road) => {
        const roadSites = (byRoad.get(road) ?? []).sort((a, b) =>
          a.primary.name.localeCompare(b.primary.name),
        );
        return `<h2>${esc(road)} <span class="small">(${roadSites.length} ${roadSites.length === 1 ? 'location' : 'locations'})</span></h2>
<div class="cam-grid">${roadSites.map((site) => renderSiteCard(site, api)).join('')}</div>`;
      })
      .join('\n');

    const offlineSection =
      !activeRoad && offlineSites.length > 0
        ? `<h2>Currently offline (${offlineSites.length})</h2>
<p class="small">${esc(offlineSites.map((s) => s.primary.name).join(' · '))}</p>`
        : '';

    content = `${filterBar}${sections}${offlineSection}`;
  }

  const countLine =
    data.cameras === null
      ? 'Live VTrans highway cameras across Vermont.'
      : activeRoad
        ? `Showing ${byRoad.get(activeRoad)?.length ?? 0} live VTrans camera locations along ${activeRoad}.`
        : `${onlineSites.length} live VTrans camera locations online across Vermont (${data.cameras.length} total feeds).`;

  const body = `<h1>Vermont live traffic cameras${activeRoad ? `: ${esc(activeRoad)}` : ''}</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(countLine)} Click any camera to open it on the live map alongside road temperatures, alerts and radar.</p>
<a class="cta" href="/#layers=cameras,roadwx">Open cameras on the live map</a>
${content}`;

  return renderPage({
    title: activeRoad
      ? `${activeRoad} Vermont live traffic cameras | VT LiveView`
      : 'Vermont live traffic cameras (VTrans) | VT LiveView',
    description:
      onlineSites.length > 0
        ? `Browse ${onlineSites.length} live VTrans traffic camera locations across I-89, I-91, US-4, US-7 and Vermont mountain passes.`
        : 'Live VTrans traffic cameras along Vermont interstates, highways and mountain passes.',
    path: '/cameras',
    crumbs: [{ name: 'Traffic cameras', path: '/cameras' }],
    body,
    updated: data.fetchedAt,
  });
}
