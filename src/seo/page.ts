/**
 * The plain HTML shell for the search pages (functions/): server-rendered,
 * no JavaScript, readable by search engines and on any phone. Every string
 * from a feed goes through esc().
 */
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

const STYLE = `
:root{color-scheme:light dark;--bg:#f8faf0;--surface:#fbfdf4;--text:#1a1a1a;--muted:#4b5563;
--border:rgba(0,0,0,.12);--green:#5d7c5a;--link:#3f6f92;--bad:#b91c1c;--warn:#b45309;--ok:#3f6f92}
@media (prefers-color-scheme:dark){:root{--bg:#16181a;--surface:#1f2225;--text:#f1f3ee;--muted:#b4bac2;
--border:rgba(255,255,255,.14);--green:#9dbb98;--link:#8fbbe0;--bad:#f2a49c;--warn:#f0b866;--ok:#8fbbe0}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--link)}
header.site,footer.site,main{max-width:46rem;margin:0 auto;padding:0 1rem}
header.site{display:flex;justify-content:space-between;align-items:center;padding-top:.9rem;padding-bottom:.9rem;border-bottom:1px solid var(--border)}
header.site a.brand{font-weight:700;color:var(--green);text-decoration:none;letter-spacing:.02em}
nav.crumbs{font-size:.85rem;color:var(--muted);margin:1rem 0 0}
nav.crumbs a{color:var(--muted)}
h1{font-size:1.6rem;line-height:1.25;margin:.4rem 0 .3rem}
h3{font-size:1rem;margin:1.2rem 0 .4rem}
h2{font-size:1.15rem;margin:1.8rem 0 .5rem;padding-bottom:.25rem;border-bottom:1px solid var(--border)}
.updated{color:var(--muted);font-size:.9rem;margin:0 0 1rem}
.status{border:1px solid var(--border);border-left:5px solid var(--ok);background:var(--surface);border-radius:8px;padding:.8rem 1rem;margin:1rem 0}
.status.bad{border-left-color:var(--bad)}.status.warn{border-left-color:var(--warn)}
.status strong{display:block;font-size:1.05rem}
.status ul{margin:.4rem 0 0;padding-left:1.2rem}
.cta{display:inline-block;margin:.4rem 0;padding:.55rem 1rem;border-radius:999px;background:var(--green);color:#fff;text-decoration:none;font-weight:600}
@media (prefers-color-scheme:dark){.cta{color:#111}}
table{width:100%;border-collapse:collapse;font-size:.93rem}
th,td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid var(--border);vertical-align:top}
th{font-weight:600;color:var(--muted)}
ul.items{list-style:none;padding:0;margin:0}
ul.items li{padding:.55rem 0;border-bottom:1px solid var(--border)}
.small{font-size:.88rem;color:var(--muted)}
.tone{display:inline-block;min-width:4.5rem;font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.tone.bad{color:var(--bad)}.tone.warn{color:var(--warn)}.tone.ok{color:var(--ok)}
.sign{font-family:ui-monospace,Menlo,monospace;text-transform:uppercase;font-size:.88rem}
footer.site{margin-top:2.5rem;padding-top:1rem;padding-bottom:2rem;border-top:1px solid var(--border);font-size:.85rem;color:var(--muted)}
`;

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

  return `<!doctype html>
<html lang="en">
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
<style>${STYLE}</style>
</head>
<body>
<header class="site"><a class="brand" href="/">${SITE_NAME}</a><a href="/">Open the live map</a></header>
<main>
<nav class="crumbs" aria-label="Breadcrumb">${crumbs}</nav>
${p.body}
</main>
<footer class="site">
<p>${SITE_NAME} is a free, live map of Vermont built from public data: VTrans road weather stations, cameras and highway message signs, VT 511, and the National Weather Service. Always check conditions before you travel, and follow posted signs and closures.</p>
<nav aria-label="Vermont conditions"><a href="/roads">Road conditions</a> · <a href="/roads/seasonal">Seasonal road closures</a> · <a href="/plows">Plow tracker</a> · <a href="/ski">Ski conditions</a> · <a href="/creemees">Creemee stands</a> · <a href="/towns">Towns</a> · <a href="/">Live map</a></nav>
</footer>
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
