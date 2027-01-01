import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = 'https://nhliveview.com';
const MAP_CAMERAS = '/#layers=cameras,traffic,stations';
const MAP_ROADS = '/#layers=roadwx,signs,traffic,stations';
const MAP_WEATHER = '/#layers=stations,roadwx,traffic';

interface NhPage {
  path: string;
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  body: string;
}

export const NH_PAGES: NhPage[] = [
  {
    path: '/cameras/',
    title: 'New Hampshire Traffic Cameras | NH LiveView',
    description:
      'Explore New Hampshire traffic camera images on an interactive map, including I-93, I-89, I-95 and other state roads.',
    eyebrow: 'See the road',
    heading: 'New Hampshire traffic cameras',
    intro:
      'See available camera views across New Hampshire before you leave, from the Merrimack Valley and Seacoast to the Lakes Region and White Mountains.',
    body: `<p><a class="button" href="${MAP_CAMERAS}">Open the camera map</a></p>
<h2>Find a camera</h2><p>Open the map and select a camera marker to see its latest available image. Search for a town, a road or a camera name to move to the area you need. Use <strong>Check a drive</strong> to see cameras near a route between two New Hampshire locations.</p>
<h2>Explore key corridors</h2><div class="cards"><a href="/#map=9/42.9956/-71.4548&layers=cameras,traffic">I-93 near Manchester <span>Open map →</span></a><a href="/#map=9/43.2081/-71.5376&layers=cameras,traffic">I-89 and I-93 near Concord <span>Open map →</span></a><a href="/#map=10/43.0718/-70.7626&layers=cameras,traffic">I-95 near Portsmouth <span>Open map →</span></a></div>
<h2>How to use the images</h2><p>Images come through New England 511 and Tri-State. A camera may be unavailable or delayed, and NH LiveView cannot currently verify every image's capture time. A clear-looking image does not establish that a road is open or safe; check reported incidents and official road information too.</p>`,
  },
  {
    path: '/road-conditions/',
    title: 'New Hampshire Road Conditions & Traffic | NH LiveView',
    description:
      'Check New Hampshire traffic, reported closures, road-weather stations and highway messages on one interactive map.',
    eyebrow: 'Plan your drive',
    heading: 'New Hampshire road conditions',
    intro:
      'Check available road reports, traffic, pavement temperatures and highway messages together before traveling in New Hampshire.',
    body: `<p><a class="button" href="${MAP_ROADS}">Open the road conditions map</a></p>
<h2>What you can check</h2><div class="cards"><div><strong>Road reports</strong><p>Look for reported closures, incidents, construction and hazards on the map.</p></div><div><strong>Road weather</strong><p>See available pavement temperature and surface observations from road-weather stations.</p></div><div><strong>Highway messages</strong><p>Read available messages from electronic signs on New Hampshire roads.</p></div></div>
<h2>Check conditions along a drive</h2><p>Choose <strong>Check a drive</strong> on the map, then select a New Hampshire starting point and destination. The trip view brings available cameras, reports, road-weather sensors and weather near the route together. Cross-state trip planning is not yet available.</p>
<h2>Read reports with care</h2><p>Road-weather observation times are not always verifiable, reports can be delayed or incomplete, and hazards can occur between sensors. Follow posted signs and road closures. For official traveler information, visit <a href="https://newengland511.org/">New England 511</a>.</p>`,
  },
  {
    path: '/weather/',
    title: 'New Hampshire Weather, Radar & Alerts | NH LiveView',
    description:
      'Explore New Hampshire weather observations, radar and National Weather Service alerts alongside road conditions.',
    eyebrow: 'Weather and travel',
    heading: 'New Hampshire weather and alerts',
    intro:
      'See weather observations and radar alongside travel information on one map, then check the forecast for your destination.',
    body: `<p><a class="button" href="${MAP_WEATHER}">Open the weather map</a></p>
<h2>Weather on the map</h2><p>Weather station markers show available observations from the National Weather Service. Move the map to another location to update the weather widget; select the widget for the forecast and hourly details. The nearest reporting station may be some distance away or in a neighboring state.</p>
<h2>Radar and alerts</h2><p>Use the weather radar control to show or hide the radar overlay. Available weather alerts and flood information appear on the map when reported. Forecasts, observations and radar have different update schedules and may be delayed or unavailable.</p>
<h2>Before you travel</h2><p>Combine weather with <a href="/road-conditions/">road reports</a> and <a href="/cameras/">camera images</a>. Follow the <a href="https://www.weather.gov/">National Weather Service</a> and local officials for official warnings and instructions.</p>`,
  },
  {
    path: '/about/',
    title: 'About NH LiveView & Data Sources',
    description:
      'Learn how NH LiveView brings together New Hampshire road, traffic camera and weather data, and understand its limitations.',
    eyebrow: 'About the project',
    heading: 'About NH LiveView',
    intro:
      'NH LiveView is an independent companion to VT LiveView. It brings available New Hampshire road and weather information together on a map to help people plan a trip.',
    body: `<p><a class="button" href="/">Open the live map</a></p>
<h2>Where the information comes from</h2><p>New Hampshire road-weather, camera, highway sign and road-report information is provided through <a href="https://newengland511.org/">New England 511</a> and <a href="https://nec-por.ne-compass.com/DeveloperPortal/">Tri-State / New England Compass</a>. Forecasts, observations and weather alerts come from the <a href="https://www.weather.gov/">National Weather Service</a>; river information is provided by federal water services. Routing and traffic information use TomTom. The map uses Protomaps and OpenStreetMap data.</p>
<h2>Independent and informational</h2><p>NH LiveView is not operated by NHDOT, New England 511 or the National Weather Service. Data may be incomplete, delayed or unavailable; some camera capture and road-weather observation times cannot currently be verified. A lack of a report is not proof that a road is clear. Always follow posted signs, closures and official guidance.</p>
<h2>Contact and Vermont</h2><p>Questions or corrections? Email <a href="mailto:hello@vtliveview.com">hello@vtliveview.com</a>. For Vermont conditions, visit <a href="https://vtliveview.com/">VT LiveView</a>.</p>`,
  },
];

const nav = `<a href="/">Live map</a><a href="/cameras/">Cameras</a><a href="/road-conditions/">Road conditions</a><a href="/weather/">Weather</a><a href="/about/">About</a>`;

export function renderNhPage(page: NhPage, indexable: boolean): string {
  const url = `${ORIGIN}${page.path}`;
  const robots = indexable ? '' : '<meta name="robots" content="noindex, nofollow">';
  const canonical = indexable ? `<link rel="canonical" href="${url}">` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${page.title}</title><meta name="description" content="${page.description}">${robots}${canonical}<meta name="theme-color" content="#264c60"><meta property="og:type" content="website"><meta property="og:site_name" content="NH LiveView"><meta property="og:title" content="${page.title}"><meta property="og:description" content="${page.description}"><meta property="og:url" content="${url}"><meta name="twitter:card" content="summary"><link rel="icon" type="image/svg+xml" href="/assets/nh-liveview-winter-light.svg"><style>
  :root{color-scheme:light dark;--bg:#f0f5f7;--panel:#fff;--ink:#1c303b;--muted:#4a6470;--line:#d5e2e7;--accent:#164c60}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,-apple-system,sans-serif}a{color:var(--accent)}header{background:var(--panel);border-bottom:1px solid var(--line)}.shell{width:min(1080px,calc(100% - 40px));margin:auto}.header-inner{display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap;padding:18px 0}.brand img{display:block;width:210px;max-width:100%;height:auto}nav{display:flex;gap:18px;flex-wrap:wrap}nav a{text-decoration:none;font-weight:650;font-size:.92rem}main{max-width:860px;padding:56px 0 70px}.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:.75rem;font-weight:750;color:var(--muted)}h1{font-size:clamp(2.1rem,5vw,3.5rem);letter-spacing:-.035em;line-height:1.08;margin:12px 0 18px}h2{font-size:1.35rem;line-height:1.25;margin:42px 0 12px}.intro{font-size:1.18rem;color:var(--muted);max-width:700px}.button{display:inline-block;background:var(--accent);color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;margin-top:12px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.cards>a,.cards>div{display:block;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px;text-decoration:none;color:var(--ink);font-weight:650}.cards span{display:block;color:var(--accent);font-size:.9rem;margin-top:8px}.cards p{font-weight:400;margin-bottom:0}footer{border-top:1px solid var(--line);padding:25px 0 40px;color:var(--muted);font-size:.88rem}footer nav{margin-bottom:14px}a:focus-visible{outline:3px solid #e38f28;outline-offset:3px}@media(max-width:600px){.header-inner{align-items:flex-start;flex-direction:column}nav{gap:10px 15px}main{padding-top:38px}}@media(prefers-color-scheme:dark){:root{--bg:#101a20;--panel:#1a2931;--ink:#edf5f7;--muted:#bbccd2;--line:#354c56;--accent:#a9d7e8}.button{background:#a9d7e8;color:#11242d}}
  </style></head><body><header><div class="shell header-inner"><a class="brand" href="/" aria-label="NH LiveView home"><picture><source media="(prefers-color-scheme: dark)" srcset="/assets/nh-liveview-winter-dark.svg"><img src="/assets/nh-liveview-winter-light.svg" alt="NH LiveView" width="280" height="55"></picture></a><nav aria-label="Main navigation">${nav}</nav></div></header><main class="shell"><p class="eyebrow">${page.eyebrow}</p><h1>${page.heading}</h1><p class="intro">${page.intro}</p>${page.body}</main><footer><div class="shell"><nav aria-label="Footer navigation">${nav}</nav><p>Road and camera data: <a href="https://newengland511.org/">New England 511</a> and <a href="https://nec-por.ne-compass.com/DeveloperPortal/">Tri-State</a>. NH LiveView is independent and not an official agency service.</p><p><a href="mailto:hello@vtliveview.com">Contact us</a> · <a href="https://vtliveview.com/">Visit VT LiveView</a></p></div></footer></body></html>`;
}

export function writeNhSeo(output: string, indexable: boolean): void {
  const urls = ['/', ...NH_PAGES.map((page) => page.path)];
  for (const page of NH_PAGES) {
    const directory = join(output, page.path.slice(1));
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'index.html'), renderNhPage(page, indexable));
  }
  writeFileSync(
    join(output, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`,
  );
  writeFileSync(
    join(output, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${ORIGIN}${url}</loc></url>`).join('')}</urlset>\n`,
  );
  writeFileSync(
    join(output, '404.html'),
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found — NH LiveView</title></head><body><main><h1>Page not found</h1><p>That page could not be found. <a href="/">Open the NH LiveView map</a>.</p></main></body></html>',
  );
}
