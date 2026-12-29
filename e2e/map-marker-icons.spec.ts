import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const markerCss = readFileSync(new URL('../src/utils/mapMarker.css', import.meta.url), 'utf8');

test('statewide condition and place markers retain readable icons', async ({ page }) => {
  await page.setContent(`
    <style>${markerCss}</style>
    <div class="map-far">
      <div class="map-marker map-marker--circle map-marker--tier-3" data-testid="gauge"
           style="--layer-color: #2563eb">
        <span class="map-marker-body"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg></span>
      </div>
      <div class="map-marker map-marker--circle map-marker--tier-4" data-testid="ski"
           style="--layer-color: #0891b2">
        <span class="map-marker-body"><svg viewBox="0 0 24 24"><path d="M2 21L12 3L22 21Z"/></svg></span>
      </div>
      <div class="map-marker map-marker--circle map-marker--tier-3 map-marker--notable"
           data-testid="warning" style="--layer-color: #ea580c">
        <span class="map-marker-body"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg></span>
      </div>
    </div>
  `);

  for (const layer of ['gauge', 'ski', 'warning']) {
    const icon = page.getByTestId(layer).locator('svg');
    await expect(icon).toHaveCSS('opacity', '1');
    const bounds = await icon.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(12);
  }

  const warning = page.getByTestId('warning').locator('.map-marker-body');
  expect((await warning.boundingBox())?.width).toBeCloseTo(32, 2);
});
