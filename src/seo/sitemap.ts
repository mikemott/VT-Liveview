/**
 * Every page for search engines. public/sitemap.xml is this, written out; a
 * test fails if they drift (regenerate with: npx tsx -e "import('./src/seo/sitemap').then(m => process.stdout.write(m.renderSitemap()))" > public/sitemap.xml).
 */
import { CAMERA_REGION_PATHS } from './cameraRegions';
import { SITE_URL } from './page';
import { ROAD_PAGE_PATHS } from './roadPages';
import { SEASONAL_PAGE_PATHS } from './seasonalPages';
import { SKI_PAGE_PATHS } from './skiPages';
import { TOWN_PAGE_PATHS } from './townPages';

export const SITE_PAGE_PATHS = [
  '/',
  ...ROAD_PAGE_PATHS,
  '/cameras',
  ...CAMERA_REGION_PATHS,
  ...SEASONAL_PAGE_PATHS,
  '/plows',
  ...SKI_PAGE_PATHS,
  '/creemees',
  ...TOWN_PAGE_PATHS,
  '/about',
];

export function renderSitemap(): string {
  const urls = SITE_PAGE_PATHS.map((p) => {
    const freq = p === '/' ? 'always' : p === '/about' ? 'monthly' : 'hourly';
    return `  <url>\n    <loc>${SITE_URL}${p}</loc>\n    <changefreq>${freq}</changefreq>\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
