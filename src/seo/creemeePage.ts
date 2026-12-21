/** /creemees: Vermont's creemee stands by county, from the map's curated list */
import { CHIP_SEASONS } from '../config/seasonalLayers';
import { VT_COUNTIES, VT_TOWNS } from '../data/vtTowns';
import type { CreemeeStand } from '../services/creemeeApi';
import { nearestTown } from '../utils/geo';
import { esc, renderPage } from './page';
import { mapLink } from './roadPages';

export interface CreemeeData {
  /** null: the backend is down */
  stands: CreemeeStand[] | null;
  fetchedAt: Date;
}

/** The stand's county: by its town's name, else the town nearest the stand */
export function countyOf(s: Pick<CreemeeStand, 'town' | 'latitude' | 'longitude'>): string {
  // A few favourites sit just over the river, e.g. "Piermont, NH"
  if (/,\s*(NH|NY|MA)$/i.test(s.town)) return 'Just over the line';
  const row = VT_TOWNS.find((t) => t[0].toLowerCase() === s.town.toLowerCase());
  if (row) return VT_COUNTIES[row[1]] ?? 'Elsewhere';
  return nearestTown(s.latitude, s.longitude)?.county ?? 'Elsewhere';
}

/** Whether it's creemee season (the map's season for the Creemee Stands layer) */
export function inSeason(now: Date): boolean {
  const month = Number(
    now.toLocaleDateString('en-US', { month: 'numeric', timeZone: 'America/New_York' }),
  );
  return (CHIP_SEASONS.creemeeStands ?? []).includes(month);
}

const directions = (s: CreemeeStand): string =>
  `https://www.google.com/maps/search/?api=1&query=${s.latitude.toFixed(5)},${s.longitude.toFixed(5)}`;

function standItem(s: CreemeeStand): string {
  const specialties = s.specialties?.length
    ? `<br><span class="small">Known for: ${esc(s.specialties.join(', '))}</span>`
    : '';
  const about = s.description ? `<br>${esc(s.description)}` : '';
  return `<li id="${esc(s.id)}"><strong>${esc(s.name)}</strong>, ${esc(s.town)}${about}${specialties}<br><span class="small"><a href="${mapLink(`creemee:${s.id}`)}">On the map</a> · <a href="${esc(directions(s))}" rel="noopener">Directions</a></span></li>`;
}

const slug = (county: string): string => county.toLowerCase().replace(/\s+/g, '-');

export function renderCreemeePage(data: CreemeeData): string {
  const stands = [...(data.stands ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const byCounty = new Map<string, CreemeeStand[]>();
  for (const s of stands) {
    const c = countyOf(s);
    byCounty.set(c, [...(byCounty.get(c) ?? []), s]);
  }
  const LAST = 'Just over the line';
  const counties = [...byCounty.keys()].sort((a, b) =>
    a === LAST ? 1 : b === LAST ? -1 : a.localeCompare(b),
  );
  const featured = stands.filter((s) => s.featured);
  const season = inSeason(data.fetchedAt)
    ? 'It\u2019s creemee season: most stands are open, though hours vary with the weather.'
    : 'Most creemee stands close for the winter and reopen in spring. Check hours before you go.';

  const body = `<h1>Vermont creemee stands</h1>
<p>A creemee is what Vermonters call soft serve, and the maple creemee is the classic: soft serve made with Vermont maple syrup. These are ${stands.length} stands around the state, by county.</p>
<p>${esc(season)}</p>
<a class="cta" href="/#layers=creemee">See them on the live map</a>
${data.stands === null ? '<p class="small">The stand list isn\u2019t loading right now. Try again in a few minutes.</p>' : ''}
${
  featured.length
    ? `<h2>Well-known stands</h2><ul class="items">${featured.map(standItem).join('')}</ul>`
    : ''
}
${
  counties.length
    ? `<p class="small">By county: ${counties
        .map((c) => `<a href="#${slug(c)}">${esc(c)}</a>`)
        .join(' · ')}</p>`
    : ''
}
${counties
  .map(
    (c) =>
      `<h2 id="${slug(c)}">${esc(c === 'Just over the line' ? c : `${c} County`)}</h2><ul class="items">${byCounty
        .get(c)!
        .map(standItem)
        .join('')}</ul>`,
  )
  .join('\n')}`;

  return renderPage({
    title: 'Vermont creemee stands: where to get a maple creemee | VT LiveView',
    description: `${stands.length || 'Dozens of'} Vermont creemee stands by county, from maple creemees at sugarhouses to roadside dairy bars, with a live map and directions.`,
    path: '/creemees',
    crumbs: [{ name: 'Creemee stands', path: '/creemees' }],
    body,
    updated: data.fetchedAt,
  });
}
