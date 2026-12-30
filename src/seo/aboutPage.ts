/** /about: what VT LiveView is, its public data sources, refresh cadence, privacy & contact */
import { esc, renderPage, SITE_NAME } from './page';

interface DataSourceRow {
  source: string;
  href: string;
  provides: string;
  refresh: string;
}

export const ABOUT_DATA_SOURCES: readonly DataSourceRow[] = [
  {
    source: 'VTrans Road Weather (RWIS)',
    href: 'https://vtrans.vermont.gov/',
    provides: 'Pavement temperatures, surface condition, and road grip/friction',
    refresh: 'Every 5 min',
  },
  {
    source: 'VTrans Traffic Cameras & Signs',
    href: 'https://newengland511.org/',
    provides: 'Live highway camera snapshots and overhead highway message signs',
    refresh: 'Every 1–5 min',
  },
  {
    source: 'VTrans Plow Finder',
    href: 'https://plowtrucks.vtrans.vermont.gov/',
    provides: 'GPS-equipped state plow truck locations and last-hour trails',
    refresh: 'Every 1 min',
  },
  {
    source: 'New England 511 (Vermont)',
    href: 'https://newengland511.org/',
    provides: 'Road closures, collisions, hazards, lane closures, and construction',
    refresh: 'Every 1–2 min',
  },
  {
    source: 'National Weather Service (NOAA)',
    href: 'https://www.weather.gov/',
    provides:
      'Active weather alerts, observations, hourly forecasts, winter outlook, and river gauges',
    refresh: 'Every 1–15 min',
  },
  {
    source: 'RainViewer & Iowa Mesonet (IEM)',
    href: 'https://www.rainviewer.com/',
    provides: 'Animated composite weather radar overlays',
    refresh: 'Every 5–10 min',
  },
  {
    source: 'TomTom',
    href: 'https://www.tomtom.com/',
    provides: 'Live traffic flow tiles and traffic-aware routing for Check a drive',
    refresh: 'Every 5 min',
  },
  {
    source: 'EPA AirNow',
    href: 'https://www.airnow.gov/',
    provides: 'Air quality (AQI) monitors and daily smoke/ozone forecasts',
    refresh: 'Every 20 min',
  },
  {
    source: 'USGS Water Services',
    href: 'https://waterdata.usgs.gov/',
    provides: 'Lake Champlain water temperature and river/stream measurements',
    refresh: 'Every 15 min',
  },
  {
    source: 'Ski Vermont, VT ANR/FPR, DOE AFDC & LCT',
    href: 'https://skivermont.com/conditions',
    provides:
      'Ski reports, campgrounds, fire danger, public EV chargers, and Lake Champlain ferries',
    refresh: 'Hourly to daily',
  },
];

export function renderAboutPage(now: Date = new Date()): string {
  const rows = ABOUT_DATA_SOURCES.map(
    (s) =>
      `<tr><td><a href="${esc(s.href)}" rel="noopener noreferrer">${esc(s.source)}</a></td><td>${esc(s.provides)}</td><td class="num">${esc(s.refresh)}</td></tr>`,
  ).join('');

  const body = `<h1>About ${SITE_NAME}</h1>
<p>${SITE_NAME} is a free, live map of Vermont road conditions, weather, alerts, traffic cameras, plow trucks, and outdoor info — built so Vermonters and visitors can check a drive or storm in one place without ads or clutter.</p>
<a class="cta" href="/">Open the live map</a>

<h2>Who runs it</h2>
<p>I'm Mike Mott, and I live in Franklin County, Vermont. I built ${SITE_NAME} to make planning safe travel easier. It's an independent project, not run by VTrans, VT 511 or any other agency.</p>

<h2>How conditions are reported</h2>
<p>Every pavement temperature, closure, alert, camera image, and plow position on ${SITE_NAME} comes directly from public agency feeds. When nothing is reported on a route, the site says <em>“No problems reported right now”</em> rather than claiming a road is clear — conditions between sensors and cameras can change quickly on bridges, in shade, and at higher elevations. Always follow posted signs and VTrans closures.</p>

<h2>Data sources &amp; refresh intervals</h2>
<p>Road weather, traffic camera, highway sign and road report data are provided through New England Compass by <a href="https://nec-por.ne-compass.com/DeveloperPortal/">Tri-State</a>, the transportation agencies of Vermont, New Hampshire and Maine.</p>
<table>
<thead><tr><th>Source</th><th>What it provides</th><th class="num">Refresh</th></tr></thead>
<tbody>${rows}</tbody>
</table>

<h2>Privacy</h2>
<p>${SITE_NAME} has no accounts, no ads, and no tracking cookies. If you use <strong>Conditions near me</strong> or <strong>Use my location</strong> in Check a drive, your coordinates stay in your browser — they are never saved to a server or included in shared links.</p>

<h2>Contact &amp; feedback</h2>
<p>Spot a broken camera, a missing Vermont spot, or a bug? Have an idea for a new layer or feature? Send a note anytime to <a href="mailto:hello@vtliveview.com">hello@vtliveview.com</a>.</p>`;

  return renderPage({
    title: `About ${SITE_NAME} — Data Sources & How It Works`,
    description:
      'How VT LiveView works, public Vermont data sources (VTrans, VT 511, NWS, USGS, EPA AirNow), refresh intervals, privacy, and contact info.',
    path: '/about',
    crumbs: [{ name: 'About', path: '/about' }],
    body,
    updated: now,
  });
}
