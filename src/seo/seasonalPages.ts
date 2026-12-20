/**
 * /roads/seasonal and /roads/seasonal/<road>: the roads that close for winter
 * (notches, gaps, toll roads), with today's status from the same logic as the
 * map's Seasonal roads layer.
 */
import { SEASONAL_ROADS, type SeasonalRoad } from '../data/seasonalRoads';
import {
  closurePoints,
  distanceToLinesMeters,
  getRoadStatus,
  roadCenter,
  type RoadStatus,
  type SeasonalStatus,
} from '../utils/seasonalRoads';
import type { VT511ParsedIncident } from '../services/vt511Api';
import type { ForecastPeriod } from './data';
import { esc, renderPage } from './page';
import { forecastList, incidentList, mapLink, updatedLine } from './roadPages';

/** 511 reports this close to a road are listed on its page */
const NEARBY_METERS = 1500;

export const seasonalPath = (r: SeasonalRoad): string => `/roads/seasonal/${r.id}`;
export const SEASONAL_PAGE_PATHS = ['/roads/seasonal', ...SEASONAL_ROADS.map(seasonalPath)];

export function seasonalRoadBySlug(slug: string): SeasonalRoad | null {
  return SEASONAL_ROADS.find((r) => r.id === slug) ?? null;
}

/** Where the forecast is taken: the middle of the road */
export function seasonalForecastPoint(r: SeasonalRoad): { lat: number; lng: number } {
  const [lng, lat] = roadCenter(r);
  return { lat, lng };
}

const TONE: Record<SeasonalStatus, 'bad' | 'warn' | 'ok'> = {
  closed511: 'bad',
  seasonal: 'bad',
  closingSoon: 'warn',
  open: 'ok',
};
const WORD: Record<SeasonalStatus, string> = {
  closed511: 'Closed',
  seasonal: 'Closed',
  closingSoon: 'Closing',
  open: 'Open',
};

export interface SeasonalData {
  /** null: VT 511 is down, so status comes from the calendar alone */
  events: VT511ParsedIncident[] | null;
  fetchedAt: Date;
}

function status(r: SeasonalRoad, data: SeasonalData): RoadStatus {
  return getRoadStatus(r, data.fetchedAt, closurePoints(data.events ?? []));
}

const no511Line = (data: SeasonalData): string =>
  data.events === null
    ? '<p class="small">VT 511 is unavailable right now, so this status comes from the usual closing season only. An unplanned closure would not show here.</p>'
    : '';

const name = (r: SeasonalRoad): string => r.name;

function otherRoads(current: SeasonalRoad | null): string {
  return `<h2>${current ? 'Other seasonal roads' : 'Seasonal roads'}</h2><ul>${SEASONAL_ROADS.filter(
    (r) => r !== current,
  )
    .map((r) => `<li><a href="${seasonalPath(r)}">${esc(name(r))}</a></li>`)
    .join('')}</ul>`;
}

export function renderSeasonalIndex(data: SeasonalData): string {
  const rows = SEASONAL_ROADS.map((r) => {
    const s = status(r, data);
    return `<li><span class="tone ${TONE[s.status]}">${WORD[s.status]}</span> <a href="${seasonalPath(r)}">${esc(name(r))}</a><br><span class="small">${esc(s.label)}. Between ${esc(r.between)}.</span></li>`;
  }).join('');
  const closed = SEASONAL_ROADS.filter((r) => TONE[status(r, data).status] === 'bad').length;

  const body = `<h1>Vermont seasonal road closures</h1>
${updatedLine(data.fetchedAt)}
<p>Some of Vermont's mountain roads close for winter: notch and gap roads that aren't plowed, and toll roads up the mountains. ${closed} of ${SEASONAL_ROADS.length} are closed right now.</p>
<a class="cta" href="/#layers=seasonal">See them on the live map</a>
${no511Line(data)}
<ul class="items">${rows}</ul>
<h2>About these closures</h2>
<p>Closing and opening dates change every year with the snow and mud. The status here combines each road's usual season with any closure reported on VT 511. Gates and signs on the road are what count: check them before you go.</p>
<p class="small">Crossing the Greens in winter? See <a href="/roads/vt-17-appalachian-gap">Appalachian Gap (VT-17)</a> and <a href="/roads/vt-125-middlebury-gap">Middlebury Gap (VT-125)</a>, which stay open, and <a href="/roads">all road conditions</a>.</p>`;

  return renderPage({
    title: "Vermont seasonal road closures: Smugglers' Notch, Lincoln Gap | VT LiveView",
    description: `Which Vermont mountain roads are closed for winter right now: ${closed} of ${SEASONAL_ROADS.length} closed. Smugglers' Notch, Lincoln Gap, Hazen's Notch, Kelley Stand and the mountain toll roads.`,
    path: '/roads/seasonal',
    crumbs: [
      { name: 'Road conditions', path: '/roads' },
      { name: 'Seasonal roads', path: '/roads/seasonal' },
    ],
    body,
    updated: data.fetchedAt,
  });
}

export function renderSeasonalRoad(
  road: SeasonalRoad,
  data: SeasonalData,
  forecast: ForecastPeriod[],
): string {
  const s = status(road, data);
  const nearby = (data.events ?? []).filter(
    (i) =>
      !(i.location.lat === 0 && i.location.lng === 0) &&
      distanceToLinesMeters(i.location.lat, i.location.lng, road.lines) <= NEARBY_METERS,
  );
  const sources = road.sources
    .map((src) => `<a href="${esc(src.url)}" rel="noopener">${esc(src.label)}</a>`)
    .join(', ');
  const answer =
    TONE[s.status] === 'bad' ? 'Closed.' : s.status === 'closingSoon' ? 'Open for now.' : 'Open.';

  const body = `<h1>Is ${esc(name(road))} open?</h1>
${updatedLine(data.fetchedAt)}
<div class="status ${TONE[s.status]}"><strong>${esc(answer)} ${esc(s.label)}.</strong></div>
<a class="cta" href="${mapLink(`road:${road.id}`)}">See it on the live map</a>
${no511Line(data)}
<h2>About this road</h2>
<table><tbody>
<tr><th>Between</th><td>${esc(road.between)}</td></tr>
<tr><th>Maintained by</th><td>${esc(road.owner)}</td></tr>
<tr><th>Usually closed</th><td>${esc(road.seasonText)}</td></tr>
</tbody></table>
<p>${esc(road.note)}</p>
<p class="small">Dates vary by year with the snow and mud. Sources: ${sources}.</p>
<h2>VT 511 reports nearby</h2>
${
  nearby.length
    ? incidentList(nearby)
    : data.events === null
      ? '<p>VT 511 is unavailable right now.</p>'
      : '<p>None reported right now.</p>'
}
${forecastList('this road', forecast)}
${otherRoads(road)}`;

  return renderPage({
    title: `Is ${name(road)} open? Status now | VT LiveView`,
    description: `${name(road)} right now: ${s.label}. Between ${road.between}; usually closed ${road.seasonText}. Live VT 511 reports and forecast.`,
    path: seasonalPath(road),
    crumbs: [
      { name: 'Road conditions', path: '/roads' },
      { name: 'Seasonal roads', path: '/roads/seasonal' },
      { name: name(road), path: seasonalPath(road) },
    ],
    body,
    updated: data.fetchedAt,
  });
}

export function renderSeasonalNotFound(): string {
  return renderPage({
    title: 'Road not found | VT LiveView',
    description: 'That seasonal road page does not exist.',
    path: '/roads/seasonal',
    crumbs: [{ name: 'Seasonal roads', path: '/roads/seasonal' }],
    body: `<h1>We don't have a page for that road</h1>${otherRoads(null)}`,
    updated: new Date(),
    noindex: true,
  });
}
