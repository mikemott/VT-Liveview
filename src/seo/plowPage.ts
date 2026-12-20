/** /plows: where VTrans plow trucks are working, by county */
import type { PlowTruck } from '../services/plowApi';
import { nearestTown } from '../utils/geo';
import {
  minutesSinceReport,
  PLOW_GONE_MINUTES,
  PLOW_QUIET_MINUTES,
  trailMiles,
} from '../utils/plows';
import { esc, renderPage } from './page';
import { updatedLine } from './roadPages';

export interface PlowData {
  /** null: the VTrans feed is down */
  trucks: PlowTruck[] | null;
  fetchedAt: Date;
}

interface CountyRow {
  county: string;
  active: number;
  quiet: number;
  miles: number;
  towns: Set<string>;
}

export function plowsByCounty(trucks: readonly PlowTruck[], now: Date): CountyRow[] {
  const rows = new Map<string, CountyRow>();
  for (const t of trucks) {
    const minutes = minutesSinceReport(t, now);
    if (minutes > PLOW_GONE_MINUTES) continue;
    const town = nearestTown(t.lat, t.lng);
    if (!town) continue;
    const row = rows.get(town.county) ?? {
      county: town.county,
      active: 0,
      quiet: 0,
      miles: 0,
      towns: new Set<string>(),
    };
    if (minutes <= PLOW_QUIET_MINUTES) {
      row.active++;
      row.miles += trailMiles(t.trail);
      row.towns.add(town.name);
    } else {
      row.quiet++;
    }
    rows.set(town.county, row);
  }
  return [...rows.values()].sort(
    (a, b) => b.active - a.active || b.quiet - a.quiet || a.county.localeCompare(b.county),
  );
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function renderPlowPage(data: PlowData): string {
  const rows = plowsByCounty(data.trucks ?? [], data.fetchedAt);
  const active = rows.reduce((n, r) => n + r.active, 0);
  const quiet = rows.reduce((n, r) => n + r.quiet, 0);

  let summary: string;
  if (data.trucks === null) {
    summary =
      "The VTrans plow feed isn't answering right now. Try again in a few minutes, or watch the live map.";
  } else if (active + quiet === 0) {
    summary =
      'No VTrans plow trucks have reported in the last three hours. Trucks show up here when they are out on the road.';
  } else {
    summary = `${plural(active, 'VTrans plow truck')} reported in the last ${PLOW_QUIET_MINUTES} minutes${
      quiet ? `, and ${quiet} more earlier in the last three hours` : ''
    }.`;
  }

  const table = rows.length
    ? `<h2>By county</h2><table><thead><tr><th>County</th><th>Out now</th><th>Earlier</th><th>Miles plowed, last hour</th></tr></thead><tbody>${rows
        .map(
          (r) =>
            `<tr><td>${esc(r.county)}${
              r.towns.size
                ? `<br><span class="small">Near ${esc([...r.towns].sort().slice(0, 4).join(', '))}${r.towns.size > 4 ? ' and others' : ''}</span>`
                : ''
            }</td><td>${r.active}</td><td>${r.quiet}</td><td>${r.active ? Math.round(r.miles) : '–'}</td></tr>`,
        )
        .join('')}</tbody></table>
<p class="small">"Out now" reported in the last ${PLOW_QUIET_MINUTES} minutes. "Earlier" reported in the last three hours but not since, usually parked or out of signal. Counties with no trucks aren't listed.</p>`
    : '';

  const body = `<h1>Vermont plow tracker: where the plows are now</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(summary)}</p>
<a class="cta" href="/#layers=plows,roadwx">Watch the plows on the live map</a>
${table}
<h2>About the plow tracker</h2>
<p>VTrans plow trucks report their position by GPS. The live map shows each truck and the road it covered in the last hour, next to pavement temperatures from VTrans road weather stations. These are state trucks on state highways and interstates; town roads are plowed by each town's own crews and aren't shown.</p>
<p class="small">See <a href="/roads">road conditions</a> on the main routes and passes.</p>`;

  return renderPage({
    title: 'Vermont plow tracker: VTrans plows live now | VT LiveView',
    description:
      data.trucks && active
        ? `${plural(active, 'VTrans plow truck')} out right now. See where Vermont's state plows are working, by county and on a live map.`
        : "Where Vermont's VTrans plow trucks are working, by county and on a live map, with road temperatures and conditions.",
    path: '/plows',
    crumbs: [{ name: 'Plow tracker', path: '/plows' }],
    body,
    updated: data.fetchedAt,
  });
}
