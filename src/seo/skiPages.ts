/**
 * /ski and /ski/<area>: today's conditions at each Vermont ski area, from the
 * same Ski Vermont feed as the map's Ski layer, with the NWS forecast for the
 * mountain and the road that gets you there.
 */
import { CORRIDORS, type Corridor } from '../data/corridors';
import { SKI_AREAS, type SkiArea } from '../data/skiAreas';
import type { SkiResort } from '../services/skiApi';
import { distanceMiles } from '../utils/geo';
import { isSkiReporting } from '../utils/skiStatus';
import type { ForecastPeriod } from './data';
import { esc, renderPage, vermontDate, vermontTime } from './page';
import { corridorPath, forecastList, mapLink, updatedLine } from './roadPages';

export const skiPath = (a: SkiArea): string => `/ski/${a.id}`;
export const SKI_PAGE_PATHS = ['/ski', ...SKI_AREAS.map(skiPath)];

export function skiAreaBySlug(slug: string): SkiArea | null {
  return SKI_AREAS.find((a) => a.id === slug) ?? null;
}

export interface SkiData {
  /** null: the conditions feed is down */
  resorts: SkiResort[] | null;
  fetchedAt: Date;
}

const reportFor = (a: SkiArea, data: SkiData): SkiResort | null =>
  data.resorts?.find((r) => r.id === a.id) ?? null;

const reporting = (r: SkiResort | null): r is SkiResort => r !== null && isSkiReporting(r);

const inches = (v: number | null): string => (v === null ? '–' : `${v}"`);
const counts = (open: number, total: number): string =>
  total > 1 || open > 0 ? `${open} of ${total}` : '–';
const compactCounts = (open: number, total: number): string =>
  total > 1 || open > 0 ? `${open}/${total}` : '–';
const seasonSnowfall = (r: SkiResort): number | null =>
  r.snowfallCumulative === 0 && ((r.lastSnowfall ?? 0) > 0 || (r.snowfall24hr ?? 0) > 0)
    ? null
    : r.snowfallCumulative;

const TONE = { green: 'ok', yellow: 'warn', red: 'bad' } as const;
const toneOf = (r: SkiResort): 'ok' | 'warn' | 'bad' => TONE[r.color as keyof typeof TONE] ?? 'bad';
const TONE_WORD = { ok: 'Good conditions', warn: 'Decent conditions', bad: 'Limited conditions' };

/** The road page for the usual way to the mountain */
export function roadTo(a: SkiArea): Corridor | null {
  return CORRIDORS.find((c) => c.id === a.road) ?? null;
}

function nearbyAreas(a: SkiArea, n = 3): SkiArea[] {
  return SKI_AREAS.filter((o) => o !== a)
    .map((o) => ({ o, d: distanceMiles(a.lat, a.lng, o.lat, o.lng) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, n)
    .map(({ o }) => o);
}

const feedDown = (data: SkiData): string =>
  data.resorts === null
    ? '<p class="small">Ski Vermont\'s conditions aren\'t loading right now. Try again in a few minutes.</p>'
    : '';

/** Order for the list: most new snow, then most terrain open; not reporting last */
function rank(a: SkiResort | null, b: SkiResort | null): number {
  const ra = reporting(a);
  const rb = reporting(b);
  if (ra !== rb) return ra ? -1 : 1;
  if (!ra || !rb) return 0;
  return (
    (b.snowfall24hr ?? 0) - (a.snowfall24hr ?? 0) ||
    b.trailsOpen / Math.max(b.trailsTotal, 1) - a.trailsOpen / Math.max(a.trailsTotal, 1)
  );
}

export function renderSkiIndex(data: SkiData): string {
  const rows = SKI_AREAS.map((a) => ({ a, r: reportFor(a, data) })).sort((x, y) => rank(x.r, y.r));
  const open = rows.filter(({ r }) => reporting(r));
  const snowiest = open
    .filter(({ r }) => (r?.snowfall24hr ?? 0) > 0)
    .sort((x, y) => (y.r?.snowfall24hr ?? 0) - (x.r?.snowfall24hr ?? 0))[0];

  const summary =
    data.resorts === null
      ? ''
      : `${open.length} of ${SKI_AREAS.length} Vermont ski areas are reporting conditions.${
          snowiest
            ? ` Most new snow in the last 24 hours: ${snowiest.r!.snowfall24hr}" at ${snowiest.a.name}.`
            : ' No new snow reported in the last 24 hours.'
        }`;

  const showBase = open.some(({ r }) => r?.baseDepth !== null);
  const colSpan = showBase ? 4 : 3;
  const table = `<table><thead><tr><th>Ski area</th><th class="num">24 h snow</th>${showBase ? '<th class="num">Base</th>' : ''}<th class="num">Trails</th><th class="num">Lifts</th></tr></thead><tbody>${rows
    .map(({ a, r }) =>
      reporting(r)
        ? `<tr><td><a href="${skiPath(a)}">${esc(a.name)}</a></td><td class="num">${inches(r.snowfall24hr)}</td>${showBase ? `<td class="num">${inches(r.baseDepth)}</td>` : ''}<td class="num">${compactCounts(r.trailsOpen, r.trailsTotal)}</td><td class="num">${compactCounts(r.liftsOpen, r.liftsTotal)}</td></tr>`
        : `<tr><td><a href="${skiPath(a)}">${esc(a.name)}</a></td><td colspan="${colSpan}" class="small">Not reporting conditions</td></tr>`,
    )
    .join('')}</tbody></table>`;

  const body = `<h1>Vermont ski conditions today</h1>
${updatedLine(data.fetchedAt)}
${summary ? `<p>${esc(summary)}</p>` : ''}
<a class="cta" href="/#layers=ski">See the ski areas on the live map</a>
${feedDown(data)}
${table}
<p class="small">Conditions as reported to Ski Vermont. Check the ski area's own report before you go.</p>
<h2>Getting there</h2>
<p>Pavement temperatures, crashes and closures on the roads to the mountains: <a href="/roads">Vermont road conditions</a>. Heading over a gap? Smugglers' Notch and other mountain roads close for winter: <a href="/roads/seasonal">seasonal road closures</a>.</p>`;

  return renderPage({
    title: 'Vermont ski conditions today: new snow, base and trails | VT LiveView',
    description: `${summary || 'Live conditions at Vermont ski areas.'} New snow, base depth, trails and lifts open at every Vermont ski area.`,
    path: '/ski',
    crumbs: [{ name: 'Ski conditions', path: '/ski' }],
    body,
    updated: data.fetchedAt,
  });
}

export function renderSkiArea(area: SkiArea, data: SkiData, forecast: ForecastPeriod[]): string {
  const r = reportFor(area, data);
  const road = roadTo(area);
  let status: string;
  let headline: string;
  if (reporting(r)) {
    const tone = toneOf(r);
    const fresh = r.snowfall24hr ? `${r.snowfall24hr}" of new snow` : 'No new snow';
    headline = `${TONE_WORD[tone]}: ${fresh}, ${counts(r.trailsOpen, r.trailsTotal)} trails open`;
    status = `<div class="status ${tone}"><strong>${esc(headline)}</strong></div>
<table><tbody>
<tr><th>New snow (24 h)</th><td>${inches(r.snowfall24hr)}</td></tr>
<tr><th>Base depth</th><td>${inches(r.baseDepth)}</td></tr>
<tr><th>Last snowfall</th><td>${inches(r.lastSnowfall)}</td></tr>
<tr><th>Season snowfall</th><td>${inches(seasonSnowfall(r))}</td></tr>
<tr><th>Trails open</th><td>${counts(r.trailsOpen, r.trailsTotal)}</td></tr>
<tr><th>Lifts open</th><td>${counts(r.liftsOpen, r.liftsTotal)}</td></tr>
<tr><th>Temperature</th><td>${r.tempCurrent === null ? '–' : `${r.tempCurrent}°F`}</td></tr>
</tbody></table>
<p class="small">As reported to Ski Vermont${
      Number.isNaN(Date.parse(r.lastUpdated))
        ? ''
        : `, checked ${esc(vermontTime(new Date(r.lastUpdated)))} on ${esc(vermontDate(new Date(r.lastUpdated)))}`
    }. Check ${esc(area.name)}'s own report before you go.</p>`;
  } else if (data.resorts === null) {
    headline = 'Conditions unavailable right now';
    status = feedDown(data);
  } else {
    headline = 'Not reporting conditions';
    status = `<div class="status"><strong>${esc(area.name)} isn't reporting conditions right now.</strong> It may not be open yet for the season; check its website for opening dates.</div>`;
  }

  const body = `<h1>${esc(area.name)} ski conditions today</h1>
${updatedLine(data.fetchedAt)}
${status}
<a class="cta" href="${mapLink(`ski:${area.id}`)}">See ${esc(area.name)} on the live map</a>
${forecastList(`${area.name}`, forecast)}
${
  road
    ? `<h2>Getting there</h2><p>Road conditions on the way: <a href="${corridorPath(road)}">${esc(road.route)} ${esc(road.name)}</a>, or <a href="/roads">all Vermont roads</a>.</p>`
    : `<h2>Getting there</h2><p>See <a href="/roads">Vermont road conditions</a> for the main routes.</p>`
}
<h2>Nearby ski areas</h2>
<ul>${nearbyAreas(area)
    .map((o) => `<li><a href="${skiPath(o)}">${esc(o.name)}</a></li>`)
    .join('')}</ul>
<p><a href="/ski">All Vermont ski conditions</a></p>`;

  return renderPage({
    title: `${area.name} ski conditions today: snow report | VT LiveView`,
    description: `${area.name} today: ${headline}. New snow, base depth, trails and lifts open, the mountain forecast and road conditions on the way.`,
    path: skiPath(area),
    crumbs: [
      { name: 'Ski conditions', path: '/ski' },
      { name: area.name, path: skiPath(area) },
    ],
    body,
    updated: data.fetchedAt,
  });
}

export function renderSkiNotFound(): string {
  return renderPage({
    title: 'Ski area not found | VT LiveView',
    description: 'That ski area page does not exist.',
    path: '/ski',
    crumbs: [{ name: 'Ski conditions', path: '/ski' }],
    body: `<h1>We don't have a page for that ski area</h1><ul>${SKI_AREAS.map(
      (a) => `<li><a href="${skiPath(a)}">${esc(a.name)}</a></li>`,
    ).join('')}</ul>`,
    updated: new Date(),
    noindex: true,
  });
}
