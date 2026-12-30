/**
 * The plain HTML shell for the search pages (functions/): server-rendered,
 * no JavaScript, readable by search engines and on any phone. Every string
 * from a feed goes through esc().
 */
import { getMapSeason } from '../config/seasons';
import { escapeHTML } from '../utils/sanitize';

export const SITE_URL = 'https://vtliveview.com';
export const SITE_NAME = 'VT LiveView';

export const esc = escapeHTML;

export interface PageInput {
  /** <title>, also the og:title */
  title: string;
  description: string;
  /** Path from the site root, e.g. /roads/i-89-burlington-montpelier */
  path: string;
  /** Already-escaped HTML for <main> */
  body: string;
  /** Breadcrumb trail below Home, last item is this page */
  crumbs: { name: string; path: string }[];
  /** When the data on the page was gathered */
  updated: Date;
  /** Keep this page out of search results (error pages) */
  noindex?: boolean;
}

/** "3:05 PM" in Vermont */
export function vermontTime(d: Date): string {
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });
}

/** "Saturday, December 19" in Vermont */
export function vermontDate(d: Date): string {
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/New_York',
  });
}

/** JSON for a <script> block: no "</script>" can close it early */
const scriptJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

const THEME_KEY = 'vtl:theme';

const THEME_INIT_SCRIPT = `(function(){try{var r=document.documentElement;var t=localStorage.getItem('${THEME_KEY}');if(t==='dark'||t==='light')r.classList.add(t);var s=new URLSearchParams(location.search).get('season');if(s&&/^(winter|spring|summer|fall)$/i.test(s))r.setAttribute('data-season',s.toLowerCase());}catch(e){}})();`;

const THEME_TOGGLE_SCRIPT = `(function(){var btn=document.getElementById('theme-toggle');if(!btn)return;var root=document.documentElement;var darkMedia=window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)');function isDark(){return root.classList.contains('dark')||(!root.classList.contains('light')&&darkMedia&&darkMedia.matches);}function sync(){var d=isDark();btn.textContent=d?'Light':'Dark';btn.setAttribute('aria-pressed',String(d));btn.setAttribute('aria-label',d?'Switch to light mode':'Switch to dark mode');}sync();btn.addEventListener('click',function(){var next=isDark()?'light':'dark';root.classList.remove('light','dark');root.classList.add(next);try{localStorage.setItem('${THEME_KEY}',next);}catch(e){}sync();});if(darkMedia&&darkMedia.addEventListener)darkMedia.addEventListener('change',sync);})();`;

const STYLE = `
:root{color-scheme:light dark;--bg:#f8faf0;--surface:#fbfdf4;--surface-2:#f2f5e8;--text:#1a1a1a;--muted:#4b5563;
--border:rgba(93,124,90,.18);--border-subtle:rgba(0,0,0,.08);--green:#5d7c5a;--green-soft:rgba(93,124,90,.12);
--link:#3f6f92;--bad:#b91c1c;--bad-bg:rgba(220,38,38,.09);--warn:#b45309;--warn-bg:rgba(217,119,6,.1);
--ok:#3f6f92;--ok-bg:rgba(63,111,146,.1)}
@media (prefers-color-scheme:dark){:root:not(.light){--bg:#161a1e;--surface:#1e2328;--surface-2:#252c32;--text:#d4cfc4;--muted:#a5adb5;
--border:rgba(137,165,124,.22);--border-subtle:rgba(255,255,255,.1);--green:#b8cdb0;--green-soft:rgba(137,165,124,.16);
--link:#8fbbe0;--bad:#fca5a5;--bad-bg:rgba(220,38,38,.18);--warn:#f5d580;--warn-bg:rgba(245,213,128,.16);
--ok:#93c5fd;--ok-bg:rgba(147,197,253,.14)}}
:root.dark{color-scheme:dark;--bg:#161a1e;--surface:#1e2328;--surface-2:#252c32;--text:#d4cfc4;--muted:#a5adb5;
--border:rgba(137,165,124,.22);--border-subtle:rgba(255,255,255,.1);--green:#b8cdb0;--green-soft:rgba(137,165,124,.16);
--link:#8fbbe0;--bad:#fca5a5;--bad-bg:rgba(220,38,38,.18);--warn:#f5d580;--warn-bg:rgba(245,213,128,.16);
--ok:#93c5fd;--ok-bg:rgba(147,197,253,.14)}
:root.light{color-scheme:light}
:root[data-season="winter"]{--bg:#f4f7f9;--surface:#fbfdfe;--surface-2:#eef3f6;--text:#172026;--muted:#4c5c68;--border:rgba(59,93,107,.2);--green:#3b5d6b;--green-soft:rgba(59,93,107,.12);--link:#2b6cb0}
@media (prefers-color-scheme:dark){:root[data-season="winter"]:not(.light){--bg:#161b20;--surface:#1e252c;--surface-2:#24303a;--text:#dce3e8;--muted:#9aa7b2;--border:rgba(130,170,192,.24);--green:#9ec5d4;--green-soft:rgba(158,197,212,.16);--link:#7ec4e8}}
:root.dark[data-season="winter"]{--bg:#161b20;--surface:#1e252c;--surface-2:#24303a;--text:#dce3e8;--muted:#9aa7b2;--border:rgba(130,170,192,.24);--green:#9ec5d4;--green-soft:rgba(158,197,212,.16);--link:#7ec4e8}
:root[data-season="spring"]{--bg:#f5f8f2;--surface:#fcfdf9;--surface-2:#eff4eb;--text:#18211c;--muted:#4d5e54;--border:rgba(63,107,82,.2);--green:#3f6b52;--green-soft:rgba(63,107,82,.12);--link:#2d6f7d}
@media (prefers-color-scheme:dark){:root[data-season="spring"]:not(.light){--bg:#151c19;--surface:#1d2622;--surface-2:#23312b;--text:#d8e0da;--muted:#99aaa0;--border:rgba(126,176,146,.24);--green:#9fd0b0;--green-soft:rgba(159,208,176,.16);--link:#7cc7c4}}
:root.dark[data-season="spring"]{--bg:#151c19;--surface:#1d2622;--surface-2:#23312b;--text:#d8e0da;--muted:#99aaa0;--border:rgba(126,176,146,.24);--green:#9fd0b0;--green-soft:rgba(159,208,176,.16);--link:#7cc7c4}
:root[data-season="fall"]{--bg:#faf6ee;--surface:#fefcf7;--surface-2:#f5efe2;--text:#221b15;--muted:#5c4f42;--border:rgba(125,78,45,.2);--green:#7d4e2d;--green-soft:rgba(125,78,45,.12);--link:#3f6659}
@media (prefers-color-scheme:dark){:root[data-season="fall"]:not(.light){--bg:#1b1815;--surface:#24201c;--surface-2:#2e2720;--text:#e2dad0;--muted:#aa9e91;--border:rgba(184,146,102,.26);--green:#ddb484;--green-soft:rgba(221,180,132,.16);--link:#8cb5a5}}
:root.dark[data-season="fall"]{--bg:#1b1815;--surface:#24201c;--surface-2:#2e2720;--text:#e2dad0;--muted:#aa9e91;--border:rgba(184,146,102,.26);--green:#ddb484;--green-soft:rgba(221,180,132,.16);--link:#8cb5a5}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 "Public Sans",system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--link);text-underline-offset:2px}
header.site,footer.site,main{max-width:48rem;margin:0 auto;padding:0 1rem}
header.site{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.6rem 1rem;padding-top:.85rem;padding-bottom:.85rem;border-bottom:1px solid var(--border)}
header.site a.brand{font-weight:700;font-size:1.05rem;color:var(--green);text-decoration:none;letter-spacing:.01em}
header.site .site-nav{display:flex;flex-wrap:wrap;align-items:center;gap:.35rem .85rem;font-size:.9rem}
header.site .site-nav a{color:var(--text);text-decoration:none;padding:.2rem 0}
header.site .site-nav a:hover{color:var(--green);text-decoration:underline}
header.site .site-nav a[aria-current="page"]{color:var(--green);font-weight:600}
header.site .site-actions{display:flex;align-items:center;gap:.5rem;margin-left:auto}
header.site a.map-pill{display:inline-flex;align-items:center;padding:.35rem .8rem;border-radius:999px;background:var(--green-soft);border:1px solid var(--border);color:var(--green);font-size:.86rem;font-weight:600;text-decoration:none}
header.site a.map-pill:hover{filter:brightness(.96)}
.theme-btn{padding:.35rem .65rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--muted);font:inherit;font-size:.82rem;font-weight:600;cursor:pointer}
.theme-btn:hover{color:var(--text);border-color:var(--green)}
.theme-btn:focus-visible,header.site a:focus-visible,footer.site a:focus-visible,.cta:focus-visible{outline:2px solid var(--green);outline-offset:2px}
nav.crumbs{font-size:.85rem;color:var(--muted);margin:1rem 0 0}
nav.crumbs a{color:var(--muted)}
h1{font-size:1.6rem;line-height:1.25;margin:.4rem 0 .3rem;color:var(--text)}
h3{font-size:1rem;margin:1.2rem 0 .4rem;color:var(--green)}
h2{font-size:1.15rem;margin:1.8rem 0 .6rem;padding-bottom:.3rem;border-bottom:1px solid var(--border);color:var(--green)}
.updated{color:var(--muted);font-size:.9rem;margin:0 0 1rem}
.status{border:1px solid var(--border);border-left:5px solid var(--ok);background:var(--surface);border-radius:10px;padding:.85rem 1rem;margin:1rem 0}
.status.bad{border-left-color:var(--bad)}.status.warn{border-left-color:var(--warn)}
.status strong{display:block;font-size:1.05rem}
.status ul{margin:.4rem 0 0;padding-left:1.2rem}
.cta{display:inline-block;margin:.4rem 0;padding:.55rem 1.05rem;border-radius:999px;background:var(--green);color:#fff;text-decoration:none;font-weight:600}
@media (prefers-color-scheme:dark){:root:not(.light) .cta{color:#161a1e}}
:root.dark .cta{color:#161a1e}
table{width:100%;border-collapse:collapse;font-size:.93rem;font-variant-numeric:tabular-nums;background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:.5rem .65rem;border-bottom:1px solid var(--border-subtle);vertical-align:top}
tr:last-child td,tr:last-child th{border-bottom:none}
th{font-weight:600;color:var(--muted);background:var(--surface-2)}
td.num,th.num{white-space:nowrap}
ul.items{list-style:none;padding:0;margin:0}
ul.items li{padding:.65rem 0;border-bottom:1px solid var(--border-subtle)}
.small{font-size:.88rem;color:var(--muted)}
.tone{display:inline-block;min-width:5.2rem;padding:.12rem .5rem;margin-right:.35rem;border-radius:999px;font-size:.72rem;font-weight:700;text-align:center;text-transform:uppercase;letter-spacing:.04em}
.tone.bad{color:var(--bad);background:var(--bad-bg)}
.tone.warn{color:var(--warn);background:var(--warn-bg)}
.tone.ok{color:var(--ok);background:var(--ok-bg)}
.sign{font-family:ui-monospace,Menlo,monospace;text-transform:uppercase;font-size:.88rem}
footer.site{margin-top:2.5rem;padding-top:1.1rem;padding-bottom:2rem;border-top:1px solid var(--border);font-size:.85rem;color:var(--muted)}
footer.site nav{display:flex;flex-wrap:wrap;gap:.35rem .75rem;margin:.75rem 0}
footer.site .contact{margin:.5rem 0 0}
.filter-pills{display:flex;flex-wrap:wrap;gap:.4rem;margin:1rem 0 1.2rem}
.filter-pills a{display:inline-flex;align-items:center;padding:.28rem .7rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:.85rem;font-weight:500;text-decoration:none}
.filter-pills a:hover{border-color:var(--green);color:var(--green)}
.filter-pills a[aria-current="true"]{background:var(--green);border-color:var(--green);color:#fff;font-weight:600}
@media (prefers-color-scheme:dark){:root:not(.light) .filter-pills a[aria-current="true"]{color:#161a1e}}
:root.dark .filter-pills a[aria-current="true"]{color:#161a1e}
.cam-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:.85rem;margin:.75rem 0 1.4rem}
.cam-card{border:1px solid var(--border);border-radius:10px;background:var(--surface);overflow:hidden}
.cam-card-link{display:block;color:inherit;text-decoration:none}
.cam-card-link:hover .cam-card-name{color:var(--green);text-decoration:underline}
.cam-card img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:var(--surface-2)}
.cam-card-body{padding:.55rem .7rem;display:flex;flex-direction:column;gap:.15rem}
.cam-card-name{font-size:.92rem;line-height:1.3;color:var(--text)}
.cam-card-actions{display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:0 .7rem .6rem}
.cam-tl-btn{padding:.22rem .6rem;border-radius:999px;border:1px solid var(--border);background:var(--surface-2);color:var(--text);font:inherit;font-size:.78rem;font-weight:600;cursor:pointer}
.cam-tl-btn:hover{border-color:var(--green);color:var(--green)}
.cam-map-btn{font-size:.78rem;font-weight:600;text-decoration:none}
.cam-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:1rem 0 .4rem}
.cam-search-input{flex:1 1 13rem;padding:.4rem .75rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit;font-size:.9rem}
.cam-search-input:focus{outline:2px solid var(--green);outline-offset:1px}
.cam-tl-dialog{width:min(38rem,calc(100vw - 2rem));padding:1rem;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text)}
.cam-tl-dialog::backdrop{background:rgba(15,23,42,.6)}
.cam-tl-head{display:flex;justify-content:space-between;align-items:center;gap:.75rem;margin-bottom:.75rem}
.cam-tl-img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#000;border-radius:8px;margin-bottom:.75rem}
.cam-tl-controls{display:flex;align-items:center;gap:.65rem;margin-bottom:.5rem}
.cam-tl-controls input[type="range"]{flex:1;accent-color:var(--green)}
.cam-tl-foot{display:flex;justify-content:space-between;align-items:center;gap:.75rem}
@media (max-width:600px){header.site .site-nav{order:3;width:100%;padding-top:.35rem;border-top:1px solid var(--border-subtle)}th,td{padding:.42rem .45rem;font-size:.88rem}}
`;

const HEADER_LINKS = [
  { href: '/roads', label: 'Roads' },
  { href: '/cameras', label: 'Cameras' },
  { href: '/ski', label: 'Ski' },
  { href: '/plows', label: 'Plows' },
  { href: '/towns', label: 'Towns' },
  { href: '/about', label: 'About' },
] as const;

export function renderPage(p: PageInput): string {
  const url = `${SITE_URL}${p.path}`;
  const trail = [{ name: SITE_NAME, path: '/' }, ...p.crumbs];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: p.title,
    description: p.description,
    url,
    dateModified: p.updated.toISOString(),
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: `${SITE_URL}${c.path}`,
      })),
    },
  };
  const crumbs = trail
    .map((c, i) =>
      i === trail.length - 1 ? esc(c.name) : `<a href="${esc(c.path)}">${esc(c.name)}</a>`,
    )
    .join(' › ');
  const headerNav = HEADER_LINKS.map(({ href, label }) => {
    const active = p.path === href || p.path.startsWith(`${href}/`);
    return `<a href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a>`;
  }).join('');

  const season = getMapSeason(p.updated);

  return `<!doctype html>
<html lang="en" data-season="${season}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
${p.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE_URL}/og-image.jpg">
<meta property="og:image:alt" content="VT LiveView: live Vermont roads, weather and alerts">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.description)}">
<meta name="twitter:image" content="${SITE_URL}/og-image.jpg">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script type="application/ld+json">${scriptJson(jsonLd)}</script>
<script>${THEME_INIT_SCRIPT}</script>
<style>${STYLE}</style>
</head>
<body>
<header class="site"><a class="brand" href="/">${SITE_NAME}</a><nav class="site-nav" aria-label="Sections">${headerNav}</nav><div class="site-actions"><a class="map-pill" href="/">Open the live map</a><button type="button" id="theme-toggle" class="theme-btn" aria-label="Toggle color theme">Theme</button></div></header>
<main>
<nav class="crumbs" aria-label="Breadcrumb">${crumbs}</nav>
${p.body}
</main>
<footer class="site">
<p>${SITE_NAME} is a free, live map of Vermont built from public data: VTrans road weather stations, cameras and highway message signs, VT 511, and the National Weather Service. Compass transportation data are provided by <a href="https://nec-por.ne-compass.com/DeveloperPortal/">Tri-State</a> (Vermont, New Hampshire and Maine). Always check conditions before you travel, and follow posted signs and closures.</p>
<nav aria-label="Vermont conditions"><a href="/roads">Road conditions</a><a href="/cameras">Traffic cameras</a><a href="/roads/seasonal">Seasonal closures</a><a href="/plows">Plow tracker</a><a href="/ski">Ski conditions</a><a href="/towns">Town weather</a><a href="/creemees">Creemee stands</a><a href="/about">About</a><a href="/">Live map</a></nav>
<p class="contact">Contact: <a href="mailto:hello@vtliveview.com">hello@vtliveview.com</a></p>
</footer>
<script>${THEME_TOGGLE_SCRIPT}</script>
</body>
</html>`;
}

export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Live data: short browser cache; upstream fetches are edge-cached
      'cache-control': status === 200 ? 'public, max-age=120' : 'no-store',
    },
  });
}
