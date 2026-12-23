import { expect, openApp, test } from './fixtures';

test.describe('mobile layout', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile viewport only');

  const sheet = (page: import('@playwright/test').Page) =>
    page.getByRole('region', { name: 'Map controls' });

  test('the bottom sheet rests low, with search and the layers that are on', async ({ page }) => {
    await openApp(page);
    await expect(sheet(page)).toHaveClass(/\bpeek\b/);

    const viewport = page.viewportSize();
    const box = await sheet(page).boundingBox();
    const search = await page.getByRole('combobox', { name: 'Search places' }).boundingBox();
    if (!viewport || !box || !search) throw new Error('no bounding box');
    // Most of the screen is map
    expect(box.height).toBeLessThan(viewport.height * 0.3);
    expect(box.y + box.height).toBeCloseTo(viewport.height, 0);
    expect(search.y).toBeGreaterThan(box.y);

    // Cameras always lead the quick layers, and All layers stays reachable.
    const row = page.getByRole('toolbar', { name: 'Layers' });
    await expect(row.locator('button.filter-chip').first()).toBeVisible();
    const pressed = await row
      .locator('button[data-chip-type]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed')));
    // (A layer that turns itself on later, like rivers in a flood, keeps its
    // place or joins at the end: the row never reshuffles under a finger)
    await expect(row.locator('button[data-chip-type]').first()).toHaveAttribute(
      'data-chip-type',
      'cameras',
    );
    expect(pressed).toContain('false');
    await expect(row.getByRole('button', { name: 'All layers' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Check a drive' })).toBeInViewport();

    // No menu button, no zoom buttons
    await expect(page.locator('.mobile-menu-toggle')).toHaveCount(0);
    await expect(page.locator('.maplibregl-ctrl-zoom-in')).toHaveCount(0);
    await expect(page.locator('.maplibregl-ctrl-compass')).toBeHidden();
  });

  test('"All layers" raises the sheet to the layer list, and moving the map lowers it', async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'All layers' }).click();
    await expect(sheet(page)).toHaveClass(/\bhalf\b/);
    await expect(page.getByRole('group', { name: 'Roads' })).toBeVisible();

    // Half height leaves the top of the map in view
    const viewport = page.viewportSize();
    const box = await sheet(page).boundingBox();
    if (!viewport || !box) throw new Error('no bounding box');
    expect(box.y).toBeGreaterThan(viewport.height * 0.3);

    // A pan on the map hands the screen back to it
    const canvas = page.locator('.maplibregl-canvas');
    const c = await canvas.boundingBox();
    if (!c) throw new Error('no canvas');
    await page.mouse.move(c.x + c.width / 2, c.y + 80);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + 60, c.y + 140, { steps: 8 });
    await page.mouse.up();
    await expect(sheet(page)).toHaveClass(/\bpeek\b/);
  });

  test('dragging the handle moves the sheet between heights', async ({ page }) => {
    await openApp(page);
    // The header grows when "Right now" loads; measure the handle after that
    await page.waitForLoadState('networkidle');
    const handle = page.getByRole('button', { name: 'Expand map controls' });
    const h = await handle.boundingBox();
    const viewport = page.viewportSize();
    if (!h || !viewport) throw new Error('no bounding box');
    const x = h.x + h.width / 2;
    const y = h.y + h.height / 2;

    // A long, slow drag up lands at the top
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(x, y - (i * (y - 40)) / 20);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(sheet(page)).toHaveClass(/\bfull\b/);

    // Tapping the handle at the top brings it back down
    await page.getByRole('button', { name: 'Collapse map controls' }).click();
    await expect(sheet(page)).toHaveClass(/\bpeek\b/);
  });

  test('focusing search raises the sheet so results have room', async ({ page }) => {
    await openApp(page);
    const search = page.getByRole('combobox', { name: 'Search places' });
    await search.click();
    await expect(sheet(page)).toHaveClass(/\bfull\b/);
    await search.fill('stowe');
    await expect(page.getByRole('option').first()).toBeVisible();
  });

  test('a chip in the row toggles the same layer as the list', async ({ page }) => {
    await openApp(page);
    const row = page.getByRole('toolbar', { name: 'Layers' });
    const rowChip = row.locator('button.filter-chip[data-chip-type="traffic"]');
    await expect(rowChip).toHaveAttribute('aria-pressed', 'true');
    await rowChip.scrollIntoViewIfNeeded();
    const place = await rowChip.boundingBox();
    await rowChip.click();
    // Turned off: it stays where it was, and the list agrees
    await expect(rowChip).toHaveAttribute('aria-pressed', 'false');
    expect((await rowChip.boundingBox())?.x).toBe(place?.x);
    await page.getByRole('button', { name: 'All layers' }).click();
    const listChip = page.locator(
      '.bottom-sheet-body button.filter-chip[data-chip-type="traffic"]',
    );
    await expect(listChip).toHaveAttribute('aria-pressed', 'false');
    await listChip.click();
    await expect(rowChip).toHaveAttribute('aria-pressed', 'true');
  });

  test('expanded forecast fits all day and night periods without horizontal scrolling', async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole('button', { name: /^Weather forecast:/ }).click();
    const periods = page.locator('.forecast-cards');
    await expect(periods.locator('button').first()).toBeVisible();
    expect(await periods.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const widths = await periods
      .locator('button')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(1);
    expect(widths.every((width) => width > 150)).toBe(true);
  });

  test('Check a drive opens directly from the resting sheet', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Check a drive' }).click();
    await expect(page.getByRole('region', { name: 'Details' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Details' })).toContainText('Check a drive');
  });

  test('a detail card opens at half height with the map in view, and closes back to the controls', async ({
    page,
  }) => {
    await openApp(page);
    const marker = page.locator('.weather-station-marker').first();
    await expect(marker).toBeAttached({ timeout: 15_000 });
    await marker.dispatchEvent('click');

    const card = page.getByRole('region', { name: 'Details' });
    await expect(card).toHaveClass(/\bhalf\b/);
    const viewport = page.viewportSize();
    const box = await card.boundingBox();
    if (!viewport || !box) throw new Error('no bounding box');
    // The top of the screen is still map, and it still pans
    expect(box.y).toBeGreaterThan(viewport.height * 0.3);
    await expect(page.locator('.detail-panel-backdrop')).toHaveCount(0);

    // Down to its title, then closed: the controls sheet is back
    await page.getByRole('button', { name: 'Expand details' }).click();
    await expect(card).toHaveClass(/\bfull\b/);
    await page.getByRole('button', { name: 'Collapse details' }).click();
    await expect(card).toHaveClass(/\bpeek\b/);
    await page.getByRole('button', { name: 'Close detail panel' }).click();
    await expect(card).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
  });
});
