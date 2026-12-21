/**
 * /towns and /towns/<town>: weather, alerts and roads around a Vermont town,
 * for searches like "Stowe weather" or "Rutland road conditions". Built from
 * the same feeds and helpers as the map's "What's here?".
 */
import { CORRIDORS } from '../data/corridors';
import { SEASONAL_ROADS } from '../data/seasonalRoads';
import { SKI_AREAS } from '../data/skiAreas';
import { VT_COUNTIES, VT_TOWNS } from '../data/vtTowns';
import type { CreemeeStand } from '../services/creemeeApi';
import type { CurrentWeatherData, WinterOutlookData } from '../services/graphqlClient';
import type { SkiResort } from '../services/skiApi';
import {
  buildCorridorReport,
  corridorPath as corridorPoints,
  projectOntoPath,
} from '../utils/corridors';
import { distanceMiles, pointInGeometry } from '../utils/geo';
import { formatMiles } from '../utils/locationContext';
import { nearbyCameras } from '../utils/nearbyCameras';
import { describeRoadRisk } from '../utils/roadWeather';
import { closurePoints, distanceToLinesMeters, getRoadStatus } from '../utils/seasonalRoads';
import { isSkiReporting } from '../utils/skiStatus';
import { bothUnits, cToF } from '../utils/temperature';
import { describeWinterOutlook } from '../utils/winterOutlook';
import { countyOf } from './creemeePage';
import type { ForecastPeriod, RoadData } from './data';
import { esc, renderPage, vermontTime } from './page';
import { corridorPath, forecastList, incidentList, mapLink, updatedLine } from './roadPages';
import { seasonalPath } from './seasonalPages';
import { skiPath } from './skiPages';

export interface TownPage {
  slug: string;
  /** Heading name: "St. Albans" */
  name: string;
  /** Row name in VT_TOWNS: "Saint Albans City" */
  row: string;
  /** Extra words people search with: "White River Junction" */
  aka?: string;
}

/** The towns with pages: the biggest places and the ones visitors look up */
export const TOWN_PAGES: TownPage[] = [
  { slug: 'burlington', name: 'Burlington', row: 'Burlington' },
  { slug: 'south-burlington', name: 'South Burlington', row: 'South Burlington' },
  { slug: 'essex', name: 'Essex', row: 'Essex', aka: 'Essex Junction' },
  { slug: 'colchester', name: 'Colchester', row: 'Colchester' },
  { slug: 'williston', name: 'Williston', row: 'Williston' },
  { slug: 'shelburne', name: 'Shelburne', row: 'Shelburne' },
  { slug: 'st-albans', name: 'St. Albans', row: 'Saint Albans City' },
  { slug: 'montpelier', name: 'Montpelier', row: 'Montpelier' },
  { slug: 'barre', name: 'Barre', row: 'Barre City' },
  { slug: 'waterbury', name: 'Waterbury', row: 'Waterbury' },
  { slug: 'stowe', name: 'Stowe', row: 'Stowe' },
  { slug: 'morrisville', name: 'Morrisville', row: 'Morristown', aka: 'Morristown' },
  { slug: 'waitsfield', name: 'Waitsfield', row: 'Waitsfield', aka: 'Mad River Valley' },
  { slug: 'warren', name: 'Warren', row: 'Warren', aka: 'Sugarbush' },
  { slug: 'middlebury', name: 'Middlebury', row: 'Middlebury' },
  { slug: 'vergennes', name: 'Vergennes', row: 'Vergennes' },
  { slug: 'bristol', name: 'Bristol', row: 'Bristol' },
  { slug: 'rutland', name: 'Rutland', row: 'Rutland City' },
  { slug: 'killington', name: 'Killington', row: 'Killington' },
  { slug: 'ludlow', name: 'Ludlow', row: 'Ludlow', aka: 'Okemo' },
  { slug: 'woodstock', name: 'Woodstock', row: 'Woodstock' },
  {
    slug: 'white-river-junction',
    name: 'White River Junction',
    row: 'Hartford',
    aka: 'Hartford',
  },
  { slug: 'springfield', name: 'Springfield', row: 'Springfield' },
  { slug: 'brattleboro', name: 'Brattleboro', row: 'Brattleboro' },
  { slug: 'wilmington', name: 'Wilmington', row: 'Wilmington', aka: 'Mount Snow' },
  { slug: 'bennington', name: 'Bennington', row: 'Bennington' },
  { slug: 'manchester', name: 'Manchester', row: 'Manchester' },
  { slug: 'st-johnsbury', name: 'St. Johnsbury', row: 'Saint Johnsbury' },
  { slug: 'lyndonville', name: 'Lyndonville', row: 'Lyndon', aka: 'Lyndon' },
  { slug: 'newport', name: 'Newport', row: 'Newport City' },
];

/** A road page counts as "through town" within this distance */
const ROAD_MI = 6;
const STATION_MI = 12;
const INCIDENT_MI = 10;
const SKI_MI = 25;
const SEASONAL_MI = 20;
const CREEMEE_MI = 8;

export interface Place {
  page: TownPage;
  lat: number;
  lng: number;
  county: string;
}

export function placeOf(page: TownPage): Place {
  const row = VT_TOWNS.find((t) => t[0] === page.row);
  if (!row) throw new Error(`No town row ${page.row}`);
  return { page, lat: row[2], lng: row[3], county: VT_COUNTIES[row[1]] ?? '' };
}

export const townPath = (t: TownPage): string => `/towns/${t.slug}`;
export const TOWN_PAGE_PATHS = ['/towns', ...TOWN_PAGES.map(townPath)];

export function townBySlug(slug: string): TownPage | null {
  return TOWN_PAGES.find((t) => t.slug === slug) ?? null;
}

export interface TownData {
  road: RoadData;
  current: CurrentWeatherData | null;
  outlook: WinterOutlookData | null;
  forecast: ForecastPeriod[];
  ski: SkiResort[] | null;
  creemees: CreemeeStand[] | null;
}

function currentLine(c: CurrentWeatherData | null): string {
  if (!c || c.temperature === null) return '';
  const { f } = bothUnits(c.temperature, c.temperatureUnit);
  const wind =
    c.windSpeed && !/^0\b/.test(c.windSpeed)
      ? `, wind ${[c.windDirection, c.windSpeed].filter(Boolean).join(' ')}`
      : '';
  const at = Number.isNaN(Date.parse(c.timestamp))
    ? ''
    : ` at ${vermontTime(new Date(c.timestamp))}`;
  const where = c.stationName ? ` (${c.stationName}${at})` : at ? ` (${at.trim()})` : '';
  return `<h2>Right now</h2><p><strong>${f}°F, ${esc(c.description || 'conditions not reported')}</strong>${esc(wind)}${
    c.humidity !== null ? `, humidity ${Math.round(c.humidity)}%` : ''
  }.<br><span class="small">Latest National Weather Service observation${esc(where)}.</span></p>`;
}

function outlookLine(o: WinterOutlookData | null, now: Date): string {
  if (!o) return '';
  const text = describeWinterOutlook(o, now.getTime());
  if (!text) return '';
  const parts = [text.headline, ...text.details].filter(Boolean).join(', ');
  return `<h2>Next 24 hours</h2><p>${esc(parts.charAt(0).toUpperCase() + parts.slice(1))}.</p>`;
}

function roadsSection(place: Place, data: TownData): string {
  const { sources } = data.road;
  const here: [number, number] = [place.lat, place.lng];

  const roads = CORRIDORS.map((c) => ({
    c,
    d: projectOntoPath(here, corridorPoints(c)).distanceMi,
  }))
    .filter(({ d }) => d <= ROAD_MI)
    .map(({ c }) => ({ c, r: buildCorridorReport(c, sources) }));
  const roadList = roads.length
    ? `<ul class="items">${roads
        .map(
          ({ c, r }) =>
            `<li><span class="tone ${r.status.tone}">${r.status.tone === 'ok' ? 'Clear' : r.status.tone === 'warn' ? 'Caution' : 'Problem'}</span> <a href="${corridorPath(c)}">${esc(c.route)} ${esc(c.name)}</a><br><span class="small">${esc(r.status.headline)}</span></li>`,
        )
        .join('')}</ul>`
    : '';

  const stations = sources.roadWeather
    .filter((s) => s.pavementTempC !== null)
    .map((s) => ({ s, d: distanceMiles(place.lat, place.lng, s.lat, s.lng) }))
    .filter(({ d }) => d <= STATION_MI)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4);
  const stationTable = stations.length
    ? `<table><thead><tr><th>Road weather station</th><th>Pavement</th><th>Away</th></tr></thead><tbody>${stations
        .map(
          ({ s, d }) =>
            `<tr><td>${esc(s.name)}<br><span class="small">${esc(describeRoadRisk(s))}</span></td><td>${cToF(s.pavementTempC!)}°F</td><td>${formatMiles(d)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '';

  const incidents = sources.incidents
    .filter((i) => i.location.lat && i.location.lng)
    .map((i) => ({ i, d: distanceMiles(place.lat, place.lng, i.location.lat, i.location.lng) }))
    .filter(({ d }) => d <= INCIDENT_MI)
    .sort((a, b) => a.d - b.d)
    .map(({ i }) => i);
  const no511 = data.road.unavailable.some((u) => u.startsWith('VT 511'));

  const closures = closurePoints(sources.incidents);
  const seasonal = SEASONAL_ROADS.filter(
    (r) => distanceToLinesMeters(place.lat, place.lng, r.lines) <= SEASONAL_MI * 1609,
  );

  return `<h2>Roads around ${esc(place.page.name)}</h2>
${roadList}
${stationTable}
<h3>Crashes, closures and roadwork within ${INCIDENT_MI} miles</h3>
${
  incidents.length
    ? incidentList(incidents)
    : no511
      ? '<p>VT 511 reports are unavailable right now.</p>'
      : '<p>None reported on VT 511 right now.</p>'
}
${
  seasonal.length
    ? `<h3>Seasonal roads nearby</h3><ul>${seasonal
        .map((r) => {
          const s = getRoadStatus(r, data.road.fetchedAt, closures);
          return `<li><a href="${seasonalPath(r)}">${esc(r.name)}</a>: ${esc(s.label)}</li>`;
        })
        .join('')}</ul>`
    : ''
}`;
}

function camerasSection(place: Place, data: TownData): string {
  const cams = nearbyCameras(place.lat, place.lng, data.road.sources.cameras, {
    max: 6,
    maxMi: 12,
  });
  if (!cams.length) return '';
  return `<h2>Traffic cameras nearby</h2><ul>${cams
    .map(
      (c) =>
        `<li><a href="${mapLink(`camera:${c.camera.id}`)}">${esc(c.camera.name)}</a> <span class="small">${formatMiles(c.distanceMi)}</span></li>`,
    )
    .join('')}</ul>`;
}

function nearbySection(place: Place, data: TownData): string {
  const ski = SKI_AREAS.map((a) => ({ a, d: distanceMiles(place.lat, place.lng, a.lat, a.lng) }))
    .filter(({ d }) => d <= SKI_MI)
    .sort((x, y) => x.d - y.d)
    .slice(0, 4)
    .map(({ a, d }) => {
      const r = data.ski?.find((x) => x.id === a.id);
      const note =
        r && isSkiReporting(r)
          ? `${r.snowfall24hr ? `${r.snowfall24hr}" new` : 'no new snow'}, ${r.trailsOpen} of ${r.trailsTotal} trails open`
          : 'not reporting';
      return `<li><a href="${skiPath(a)}">${esc(a.name)}</a> <span class="small">${formatMiles(d)} · ${esc(note)}</span></li>`;
    });
  const creemees = (data.creemees ?? [])
    .map((s) => ({ s, d: distanceMiles(place.lat, place.lng, s.latitude, s.longitude) }))
    .filter(({ d }) => d <= CREEMEE_MI)
    .sort((x, y) => x.d - y.d)
    .slice(0, 4)
    .map(
      ({ s }) =>
        `<li><a href="/creemees#${esc(s.id)}">${esc(s.name)}</a>, ${esc(s.town)} <span class="small">(${esc(countyOf(s))} County)</span></li>`,
    );
  if (!ski.length && !creemees.length) return '';
  return `${ski.length ? `<h2>Ski areas nearby</h2><ul>${ski.join('')}</ul>` : ''}${
    creemees.length ? `<h2>Creemee stands nearby</h2><ul>${creemees.join('')}</ul>` : ''
  }`;
}

function otherTowns(place: Place): string {
  const others = TOWN_PAGES.filter((t) => t !== place.page)
    .map((t) => {
      const p = placeOf(t);
      return { t, d: distanceMiles(place.lat, place.lng, p.lat, p.lng) };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, 6);
  return `<h2>Nearby towns</h2><ul>${others
    .map(({ t }) => `<li><a href="${townPath(t)}">${esc(t.name)}</a></li>`)
    .join('')}</ul><p><a href="/towns">All towns</a></p>`;
}

export function renderTownPage(page: TownPage, data: TownData): string {
  const place = placeOf(page);
  const now = data.road.fetchedAt;
  const alerts = data.road.sources.alerts.filter((a) =>
    pointInGeometry([place.lng, place.lat], a.geometry),
  );
  const alertBox = alerts.length
    ? `<div class="status bad"><strong>${esc(
        alerts.map((a) => a.properties.event).join(', '),
      )} in effect</strong><ul>${alerts
        .filter((a) => a.properties.headline)
        .map((a) => `<li>${esc(a.properties.headline)}</li>`)
        .join('')}</ul></div>`
    : `<div class="status ok"><strong>No weather alerts for ${esc(page.name)} right now.</strong></div>`;

  const aka = page.aka ? ` (${page.aka})` : '';
  const temp =
    data.current && data.current.temperature !== null
      ? `${bothUnits(data.current.temperature, data.current.temperatureUnit).f}°F and ${data.current.description.toLowerCase()}`
      : null;

  const body = `<h1>${esc(page.name)}, Vermont: weather, roads and alerts now</h1>
${updatedLine(now)}
<p>What's happening in and around ${esc(page.name)}${esc(aka)}, ${esc(place.county)} County: the latest weather, any National Weather Service alerts, the forecast, and conditions on the roads nearby.</p>
${alertBox}
<a class="cta" href="/#map=11/${place.lat.toFixed(4)}/${place.lng.toFixed(4)}">See ${esc(page.name)} on the live map</a>
${currentLine(data.current)}
${outlookLine(data.outlook, now)}
${forecastList(page.name, data.forecast)}
${roadsSection(place, data)}
${camerasSection(place, data)}
${nearbySection(place, data)}
${otherTowns(place)}`;

  const lead = alerts.length
    ? `${alerts[0]!.properties.event} in effect.`
    : temp
      ? `Now ${temp}.`
      : 'Live conditions.';
  return renderPage({
    title: `${page.name}, VT weather and road conditions now | VT LiveView`,
    description: `${page.name}, Vermont: ${lead} Forecast, weather alerts, road temperatures, VT 511 reports and cameras nearby, updated every few minutes.`,
    path: townPath(page),
    crumbs: [
      { name: 'Towns', path: '/towns' },
      { name: page.name, path: townPath(page) },
    ],
    body,
    updated: now,
  });
}

export function renderTownIndex(): string {
  const byCounty = new Map<string, TownPage[]>();
  for (const t of TOWN_PAGES) {
    const c = placeOf(t).county;
    byCounty.set(c, [...(byCounty.get(c) ?? []), t]);
  }
  const body = `<h1>Vermont towns: weather and roads now</h1>
<p>Live weather, alerts, forecasts and road conditions around ${TOWN_PAGES.length} Vermont towns. Anywhere else, tap the live map for "What's here?".</p>
<a class="cta" href="/">Open the live map</a>
${[...byCounty.keys()]
  .sort()
  .map(
    (c) =>
      `<h2>${esc(c)} County</h2><ul>${byCounty
        .get(c)!
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((t) => `<li><a href="${townPath(t)}">${esc(t.name)}</a></li>`)
        .join('')}</ul>`,
  )
  .join('\n')}`;
  return renderPage({
    title: 'Vermont towns: weather and road conditions now | VT LiveView',
    description: `Live weather, alerts and road conditions for ${TOWN_PAGES.length} Vermont towns, from Burlington and Stowe to Brattleboro and Newport.`,
    path: '/towns',
    crumbs: [{ name: 'Towns', path: '/towns' }],
    body,
    updated: new Date(),
  });
}

export function renderTownNotFound(): string {
  return renderPage({
    title: 'Town not found | VT LiveView',
    description: 'That town page does not exist.',
    path: '/towns',
    crumbs: [{ name: 'Towns', path: '/towns' }],
    body: `<h1>We don't have a page for that town yet</h1><p>See <a href="/towns">the towns we cover</a>, or tap anywhere on <a href="/">the live map</a> for "What's here?".</p>`,
    updated: new Date(),
    noindex: true,
  });
}
