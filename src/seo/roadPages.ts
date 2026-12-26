/**
 * /roads and /roads/<corridor>: road conditions pages for search engines and
 * for people who land from a search. Built from the same corridor report as
 * "Check a road" on the map, so the two always agree.
 */
import { CORRIDORS, type Corridor } from '../data/corridors';
import {
  buildCorridorReport,
  dedupeIncidents,
  type CorridorReport,
  type CorridorTone,
} from '../utils/corridors';
import { describeFriction, describeRoadRisk, getRoadRisk } from '../utils/roadWeather';
import { cToF } from '../utils/temperature';
import { signMessage } from '../utils/highwaySigns';
import { isFullClosure } from '../utils/seasonalRoads';
import type { TravelIncident } from '../services/travelApi';
import type { ForecastPeriod, RoadData } from './data';
import { esc, renderPage, vermontDate, vermontTime } from './page';

/** "I-89", "Burlington – Montpelier" → "i-89-burlington-montpelier" */
export function corridorSlug(c: Pick<Corridor, 'route' | 'name'>): string {
  return `${c.route} ${c.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function corridorBySlug(slug: string): Corridor | null {
  return CORRIDORS.find((c) => corridorSlug(c) === slug) ?? null;
}

export const corridorPath = (c: Corridor): string => `/roads/${corridorSlug(c)}`;

/** Every page this module serves, for the sitemap */
export const ROAD_PAGE_PATHS = ['/roads', ...CORRIDORS.map(corridorPath)];

/** Where the corridor's forecast is taken (its high or exposed part) */
export function forecastPointFor(c: Corridor): { lat: number; lng: number } {
  return buildCorridorReport(c, {
    alerts: [],
    roadWeather: [],
    cameras: [],
    signs: [],
    incidents: [],
  }).forecastPoint;
}

export const mapLink = (sel: string): string =>
  `/#sel=${encodeURIComponent(sel).replace('%3A', ':')}`;

const TONE_WORD: Record<CorridorTone, string> = {
  bad: 'Problem',
  warn: 'Caution',
  ok: 'Nothing reported',
};

export function updatedLine(at: Date): string {
  return `<p class="updated">Updated ${esc(vermontTime(at))} on ${esc(vermontDate(at))}. Conditions change quickly; reload for the latest.</p>`;
}

function unavailableLine(unavailable: string[]): string {
  return unavailable.length
    ? `<p class="small">Not available right now: ${esc(unavailable.join(', '))}. Missing reports don't mean the road is clear.</p>`
    : '';
}

/** Don't treat a failed feed as evidence that no problems exist. */
function pageStatus(r: CorridorReport, data: RoadData): CorridorReport['status'] {
  if (r.status.tone !== 'ok' || !data.unavailable.length) return r.status;
  return {
    tone: 'warn',
    headline: 'Limited information — some reports are unavailable',
    reasons: r.status.reasons,
  };
}

function statusBox(r: CorridorReport, data: RoadData): string {
  const { tone, headline, reasons } = pageStatus(r, data);
  const list = reasons.length
    ? `<ul>${reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
    : '';
  return `<div class="status ${tone}"><strong>${esc(headline)}</strong>${list}</div>`;
}

function incidentKind(i: TravelIncident): string {
  if (i.type === 'FLOODING') return 'Flooding';
  if (isFullClosure(i)) return 'Closed';
  if (i.type === 'ACCIDENT') return 'Collision';
  if (i.type === 'CONSTRUCTION') return 'Construction';
  if (i.type === 'CLOSURE') return 'Closure';
  return 'Hazard';
}

export function incidentList(incidents: readonly TravelIncident[]): string {
  return `<ul class="items">${dedupeIncidents(incidents)
    .map((i) => {
      const extra = i.description && i.description !== i.title ? `<br>${esc(i.description)}` : '';
      return `<li><strong>${esc(incidentKind(i))}:</strong> ${esc(i.title)}<br><span class="small">${esc(i.roadName)} · ${esc(i.source)}</span>${extra ? `<span class="small">${extra}</span>` : ''}</li>`;
    })
    .join('')}</ul>`;
}

const tempF = (c: number | null): string => (c === null ? '–' : `${cToF(c)}°F`);

function stationTable(r: CorridorReport): string {
  const rows = r.stations
    .map(
      (s) =>
        `<tr><td>${esc(s.name)}</td><td>${tempF(s.pavementTempC)}</td><td>${tempF(s.airTempC)}</td><td>${esc(
          [
            describeRoadRisk(s),
            s.surface,
            s.friction !== null && s.friction > 0 ? describeFriction(s.friction) : null,
          ]
            .filter(Boolean)
            .join(' · '),
        )}</td></tr>`,
    )
    .join('');
  return `<table><thead><tr><th>Station</th><th>Pavement</th><th>Air</th><th>Surface</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function forecastList(town: string, periods: ForecastPeriod[]): string {
  if (!periods.length) return '';
  return `<h2>Forecast near ${esc(town)}</h2><ul class="items">${periods
    .map(
      (p) =>
        `<li><strong>${esc(p.name)}:</strong> ${esc(p.shortForecast)}, ${esc(String(p.temperature))}°${esc(p.temperatureUnit)}<br><span class="small">${esc(p.detailedForecast)}</span></li>`,
    )
    .join('')}</ul><p class="small">Forecast from the National Weather Service.</p>`;
}

function otherRoads(current: Corridor | null): string {
  const links = CORRIDORS.filter((c) => c !== current)
    .map((c) => `<li><a href="${corridorPath(c)}">${esc(c.route)} ${esc(c.name)}</a></li>`)
    .join('');
  return `<h2>${current ? 'Other roads' : 'Roads'}</h2><ul>${links}</ul>`;
}

/** VT 511 down: "none reported" would read as all clear */
const no511 = (data: RoadData): boolean => data.unavailable.some((u) => u.startsWith('VT 511'));
const NO_511 = 'VT 511 reports are unavailable right now, so crashes and closures may be missing.';

const title = (c: Corridor): string => `${c.route} ${c.name}`;

/** How people search for the road: "Route 103 Vermont", but "I-89" and "US-4" as they are */
export function searchName(c: Pick<Corridor, 'route'>): string {
  const vt = /^VT-(.+)$/.exec(c.route);
  return vt ? `Route ${vt[1]} Vermont` : c.route;
}

/** "VT-103 (Route 103)": the feeds' name, with the everyday one for state routes */
const headingName = (c: Corridor): string => {
  const vt = /^VT-(.+)$/.exec(c.route);
  return vt ? `${c.route} (Route ${vt[1]})` : c.route;
};

/** "VT-103 MOUNT HOLLY" → "Mount Holly": the route is already in the sentence */
function stationPlace(name: string, route: string): string {
  const place = name.replace(route, '').trim() || name;
  if (place !== place.toUpperCase()) return place;
  return place.toLowerCase().replace(/(^|[\s.-])([a-z])/g, (m) => m.toUpperCase());
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * The answer first, in sentences that still make sense when a search or AI
 * tool quotes them alone: dated, and never "none" when VT 511 is down.
 */
export function currentConditions(r: CorridorReport, data: RoadData): string {
  const { corridor } = r;
  const stretch = corridor.name.includes(' – ')
    ? `between ${corridor.name.replace(' – ', ' and ')}`
    : `over ${corridor.name}`;
  const kinds = dedupeIncidents(r.incidents).map(incidentKind);
  const n = (...k: string[]): number => kinds.filter((x) => k.includes(x)).length;
  const problems = [
    [n('Closed'), 'full closure'],
    [n('Collision'), 'crash report'],
    [n('Flooding'), 'flooding report'],
    [n('Hazard'), 'hazard report'],
  ] as const;
  const listed = problems.filter(([x]) => x > 0).map(([x, label]) => count(x, label));
  const roadwork = n('Construction', 'Closure');
  if (!listed.length && !no511(data)) listed.push('no crash, full-closure or hazard reports');
  if (roadwork) listed.push(count(roadwork, 'construction or lane-closure report'));

  const when = `As of ${vermontTime(data.fetchedAt)} on ${vermontDate(data.fetchedAt)}`;
  const sentences = [
    listed.length
      ? `${when}, ${headingName(corridor)} ${stretch} has ${
          listed.length > 1 ? `${listed.slice(0, -1).join(', ')} and ${listed.at(-1)}` : listed[0]
        }.`
      : `${when}, there is limited information for ${headingName(corridor)} ${stretch}.`,
  ];
  if (no511(data)) sentences.push(NO_511);
  for (const s of r.stations.filter((x) => getRoadRisk(x) === 'hazard')) {
    sentences.push(`${describeRoadRisk(s)} at ${stationPlace(s.name, corridor.route)}.`);
  }
  if (r.coldest) {
    const several = r.stations.filter((s) => s.pavementTempC !== null).length > 1;
    sentences.push(
      `${several ? 'The coldest pavement is' : 'Pavement is'} ${tempF(r.coldest.pavementTempC)} at ${stationPlace(r.coldest.name, corridor.route)}.`,
    );
  }
  const alerts = [...new Set(r.alerts.map((a) => a.properties.event))];
  if (alerts.length) sentences.push(`Weather alerts along the route: ${alerts.join(', ')}.`);
  return sentences.join(' ');
}

export function renderCorridorPage(
  corridor: Corridor,
  data: RoadData,
  forecast: ForecastPeriod[],
): string {
  const r = buildCorridorReport(corridor, data.sources);
  const kind = corridor.kind === 'pass' ? 'mountain pass' : 'road';
  const via = corridor.note ? ` via ${corridor.note}` : '';
  const sections: string[] = [];

  sections.push(
    r.stations.length
      ? `<h2>Pavement temperatures</h2>${stationTable(r)}<p class="small">From VTrans road weather stations along ${esc(corridor.route)}.${
          r.coldest?.pavementTempC != null
            ? ` Coldest pavement: ${tempF(r.coldest.pavementTempC)} at ${esc(r.coldest.name)}.`
            : ''
        }</p>`
      : `<h2>Pavement temperatures</h2><p>No VTrans road weather station is reporting on this stretch right now.</p>`,
  );
  sections.push(
    `<h2>Accidents, closures and roadwork today</h2>${
      r.incidents.length
        ? incidentList(r.incidents)
        : no511(data)
          ? `<p>${NO_511}</p>`
          : `<p>No VT 511 reports on ${esc(corridor.route)} between ${esc(corridor.name)}.</p>`
    }<p class="small">These are the reports active on VT 511 now. An accident that has been cleared may no longer be listed.</p>`,
  );
  if (r.signs.length) {
    sections.push(
      `<h2>Highway messages</h2><ul class="items">${r.signs
        .map(
          (s) =>
            `<li><span class="sign">${esc(signMessage(s))}</span><br><span class="small">${esc(s.name)}</span></li>`,
        )
        .join('')}</ul>`,
    );
  }
  if (r.alerts.length) {
    sections.push(
      `<h2>Weather alerts</h2><ul class="items">${r.alerts
        .map(
          (a) =>
            `<li><strong>${esc(a.properties.event)}</strong>${a.properties.headline ? `<br><span class="small">${esc(a.properties.headline)}</span>` : ''}</li>`,
        )
        .join('')}</ul>`,
    );
  }
  if (r.cameras.length) {
    sections.push(
      `<h2>Traffic cameras</h2><ul>${r.cameras
        .map(
          ({ camera }) =>
            `<li><a href="${mapLink(`camera:${camera.id}`)}">${esc(camera.name)}</a></li>`,
        )
        .join('')}</ul><p class="small">Camera images open on the live map.</p>`,
    );
  }
  sections.push(forecastList(corridor.forecastTown, forecast));

  const body = `<h1>${esc(headingName(corridor))} road conditions and accidents: ${esc(corridor.name)}</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(currentConditions(r, data))}</p>
${statusBox(r, data)}
<a class="cta" href="${mapLink(`corridor:${corridor.id}`)}">See ${esc(corridor.route)} on the live map</a>
<p>Live conditions on the ${esc(corridor.route)} ${kind} between ${esc(corridor.name)}${esc(via)}: pavement temperatures, crashes and closures, highway messages, cameras and weather alerts.</p>
${unavailableLine(data.unavailable)}
${sections.join('\n')}
${otherRoads(corridor)}`;

  return renderPage({
    title: `${searchName(corridor)} accidents and road conditions today: ${corridor.name} | VT LiveView`,
    description: `Live ${title(corridor)} road conditions in Vermont: accidents, closures and roadwork from VT 511, pavement temperatures, traffic cameras and the forecast.`,
    path: corridorPath(corridor),
    crumbs: [
      { name: 'Road conditions', path: '/roads' },
      { name: title(corridor), path: corridorPath(corridor) },
    ],
    body,
    updated: data.fetchedAt,
  });
}

/** Statewide reports worth listing on /roads: everything but routine roadwork */
function notableIncidents(incidents: readonly TravelIncident[]): TravelIncident[] {
  return incidents.filter((i) => i.type !== 'CONSTRUCTION' || isFullClosure(i));
}

export function renderRoadsIndex(data: RoadData): string {
  const reports = CORRIDORS.map((c) => buildCorridorReport(c, data.sources));
  const rows = reports
    .map((r) => {
      const status = pageStatus(r, data);
      const label =
        r.status.tone === 'ok' && data.unavailable.length ? 'Limited' : TONE_WORD[status.tone];
      return `<li><span class="tone ${status.tone}">${label}</span> <a href="${corridorPath(r.corridor)}">${esc(title(r.corridor))}</a><br><span class="small">${esc(status.headline)}</span></li>`;
    })
    .join('');
  const notable = notableIncidents(data.sources.incidents);
  const roadwork = data.sources.incidents.length - notable.length;
  const stations = data.sources.roadWeather.filter((s) => s.pavementTempC !== null);
  const freezing = stations.filter((s) => s.pavementTempC! <= 0).length;

  const summary = [
    stations.length
      ? `Pavement is at or below freezing at ${freezing} of ${stations.length} VTrans road weather stations.`
      : null,
    no511(data)
      ? NO_511
      : `${notable.length} crash, closure, hazard or flooding report${notable.length === 1 ? '' : 's'} statewide, plus ${roadwork} construction or lane-closure report${roadwork === 1 ? '' : 's'}.`,
  ]
    .filter(Boolean)
    .join(' ');

  const body = `<h1>Vermont road conditions right now</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(summary)}</p>
<a class="cta" href="/">Open the live map</a>
${unavailableLine(data.unavailable)}
<h2>Main roads and mountain passes</h2>
<ul class="items">${rows}</ul>
<h2>Crashes, closures and hazards</h2>
${notable.length ? incidentList(notable) : no511(data) ? `<p>${NO_511}</p>` : '<p>None reported on VT 511 right now.</p>'}
<h2>More</h2>
<ul><li><a href="/roads/seasonal">Seasonal road closures</a>: Smugglers' Notch, Lincoln Gap and other roads that close for winter</li><li><a href="/plows">Plow tracker</a>: where VTrans plow trucks are now</li><li><a href="/ski">Ski conditions</a>: new snow, base and trails open at every Vermont ski area</li></ul>
<h2>VT 511 reports, plows and cameras in one place</h2>
<p>VT LiveView shows VT 511 crash and closure reports on one map with <a href="/plows">plow trucks</a>, <a href="/cameras">traffic cameras</a> and pavement temperatures. It's an independent site, not run by VTrans or VT 511. The official service is <a href="https://newengland511.org">New England 511</a>.</p>
<h2>About these reports</h2>
<p>Road temperatures and surface readings come from VTrans road weather stations, reports from VT 511, highway messages from VTrans message signs, and alerts and forecasts from the National Weather Service. Each road page lists what's on that route within a few miles of the road.</p>`;

  return renderPage({
    title: 'Vermont road conditions now: VT 511 reports and cameras | VT LiveView',
    description:
      'Live Vermont road conditions on I-89, I-91, major highways and mountain passes: VT 511 crash and closure reports, plows, pavement temperatures and cameras.',
    path: '/roads',
    crumbs: [{ name: 'Road conditions', path: '/roads' }],
    body,
    updated: data.fetchedAt,
  });
}

export function renderNotFound(): string {
  return renderPage({
    title: 'Road not found | VT LiveView',
    description: 'That road page does not exist.',
    path: '/roads',
    crumbs: [{ name: 'Road conditions', path: '/roads' }],
    body: `<h1>We don't have a page for that road</h1><p>Try one of these, or open the live map.</p>${otherRoads(null)}`,
    updated: new Date(),
    noindex: true,
  });
}
