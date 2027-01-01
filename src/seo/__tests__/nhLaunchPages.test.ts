import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NH_PAGES, renderNhPage, writeNhSeo } from '../../../scripts/nhSeo';

describe('NH launch pages', () => {
  it('renders unique, indexable pages with map links and correct canonicals', () => {
    expect(new Set(NH_PAGES.map((page) => page.title)).size).toBe(NH_PAGES.length);
    for (const page of NH_PAGES) {
      const html = renderNhPage(page, true);
      expect(html).toContain(`<link rel="canonical" href="https://nhliveview.com${page.path}">`);
      expect(html).toContain(`<h1>${page.heading}</h1>`);
      expect(html).not.toContain('noindex');
      expect(html).toContain('href="/"');
      expect(renderNhPage(page, false)).toContain('noindex, nofollow');
      expect(renderNhPage(page, false)).not.toContain('rel="canonical"');
    }
  });

  it('writes only the NH pages into its sitemap and a state-specific error page', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nh-seo-'));
    try {
      writeNhSeo(dir, true);
      const sitemap = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
      expect(sitemap).toContain('<loc>https://nhliveview.com/</loc>');
      for (const page of NH_PAGES) {
        expect(sitemap).toContain(`<loc>https://nhliveview.com${page.path}</loc>`);
        expect(readFileSync(join(dir, page.path, 'index.html'), 'utf8')).toContain(page.heading);
      }
      expect(sitemap).not.toContain('vtliveview.com');
      expect(readFileSync(join(dir, 'robots.txt'), 'utf8')).toContain(
        'https://nhliveview.com/sitemap.xml',
      );
      expect(readFileSync(join(dir, '404.html'), 'utf8')).toContain('NH LiveView');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
