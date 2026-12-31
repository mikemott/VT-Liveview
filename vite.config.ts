import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { writeFileSync } from 'node:fs';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'nh-index',
      closeBundle() {
        if (process.env.VITE_LIVEVIEW_STATE !== 'NH') return;
        writeFileSync(
          'dist/robots.txt',
          'User-agent: *\nAllow: /\n\nSitemap: https://nhliveview.com/sitemap.xml\n',
        );
        writeFileSync(
          'dist/sitemap.xml',
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://nhliveview.com/</loc></url></urlset>\n',
        );
      },
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          if (process.env.VITE_LIVEVIEW_STATE !== 'NH') return html;
          return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>NH LiveView — New Hampshire Roads, Weather &amp; Alerts</title>
<meta name="description" content="Explore New Hampshire traffic cameras, road conditions, weather and alerts on one map.">
${process.env.VITE_NH_INDEXABLE === 'true' ? '' : '<meta name="robots" content="noindex, nofollow">'}
<meta name="theme-color" content="#264c60">
${process.env.VITE_NH_INDEXABLE === 'true' ? '<link rel="canonical" href="https://nhliveview.com/">' : ''}
</head><body><div id="root"><main><h1>NH LiveView</h1><p>New Hampshire roads, weather and alerts.</p><p>JavaScript is required to use the interactive map.</p></main></div>
<script type="module" src="/src/main.tsx"></script></body></html>`;
        },
      },
    },
  ],
  build: {
    // Small files are normally inlined into the JS as data URLs. For the ~240
    // weather icons that put ~400 KB of SVG text in the main chunk, though only a
    // few are ever shown, so they stay separate files (VTL-95).
    assetsInlineLimit: (filePath) =>
      filePath.includes('@bybas/weather-icons') ? false : undefined,
    rollupOptions: {
      output: {
        // Libraries change far less often than the app, so they get their own
        // chunks and stay cached across releases (VTL-95)
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('maplibre-gl')) return 'maplibre';
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          return 'vendor';
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@/types': fileURLToPath(new URL('./src/types', import.meta.url)),
      '@/components': fileURLToPath(new URL('./src/components', import.meta.url)),
      '@/hooks': fileURLToPath(new URL('./src/hooks', import.meta.url)),
      '@/services': fileURLToPath(new URL('./src/services', import.meta.url)),
      '@/utils': fileURLToPath(new URL('./src/utils', import.meta.url)),
    },
  },
});
