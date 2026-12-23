/**
 * On-screen layout across screen sizes (VTL-93). The floating controls must sit
 * fully inside the visible area and must not overlap each other. The bottom
 * search bar was once cut off on phones whose browser toolbar was showing, so
 * each phone size is also checked 80px shorter, the room a toolbar takes.
 *
 * Runs in every project at that project's own screen size, and in the desktop
 * Chromium project across a list of extra sizes (landscape phone, tablet).
 */
import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

/** Floating controls that must stay on screen whenever they are shown */
const CONTROLS: Record<string, string> = {
  'bottom sheet': '.bottom-sheet',
  // The button groups only: the credit (i) can expand left across the bottom
  'map controls': '.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group',
  'map credit': '.maplibregl-ctrl-attrib',
  'weather card': '.current-weather',
  'theme and share buttons': '.standalone-theme-toggle',
  'side panel': '.controls-panel',
};

/** Pairs that share a corner or an edge and so could collide */
const MUST_NOT_OVERLAP: [string, string][] = [
  ['bottom sheet', 'map controls'],
  ['bottom sheet', 'map credit'],
  ['bottom sheet', 'weather card'],
  ['weather card', 'theme and share buttons'],
  ['weather card', 'map controls'],
  ['side panel', 'weather card'],
  ['side panel', 'map controls'],
];

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The smallest box covering both */
function merge(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

async function visibleBoxes(page: Page): Promise<Map<string, Box>> {
  const boxes = new Map<string, Box>();
  for (const [name, selector] of Object.entries(CONTROLS)) {
    let union: Box | null = null;
    for (const el of await page.locator(selector).all()) {
      if (!(await el.isVisible())) continue;
      const box = await el.boundingBox();
      if (!box || box.width === 0 || box.height === 0) continue;
      union = union ? merge(union, box) : box;
    }
    if (union) boxes.set(name, union);
  }
  return boxes;
}

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width - 1 &&
  b.x < a.x + a.width - 1 &&
  a.y < b.y + b.height - 1 &&
  b.y < a.y + a.height - 1;

async function expectTidyLayout(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('no viewport');
  // The bottom bar appears only once the map has loaded
  await expect(
    page.locator('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group').first(),
  ).toBeVisible();
  const boxes = await visibleBoxes(page);

  const offScreen = [...boxes]
    .filter(
      ([, b]) =>
        b.x < -1 ||
        b.y < -1 ||
        b.x + b.width > viewport.width + 1 ||
        b.y + b.height > viewport.height + 1,
    )
    .map(
      ([name, b]) =>
        `${name} at ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}×${Math.round(b.height)}`,
    );
  expect(offScreen, `off screen at ${viewport.width}×${viewport.height}`).toEqual([]);

  const collisions = MUST_NOT_OVERLAP.filter(([a, b]) => {
    const boxA = boxes.get(a);
    const boxB = boxes.get(b);
    return boxA && boxB && overlaps(boxA, boxB);
  }).map(([a, b]) => `${a} / ${b}`);
  expect(collisions, `overlapping at ${viewport.width}×${viewport.height}`).toEqual([]);
}

test.describe('layout', () => {
  test("controls fit this project's screen", async ({ page }) => {
    await openApp(page);
    await expectTidyLayout(page);
  });

  test('controls fit with a browser toolbar showing', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('no viewport');
    await page.setViewportSize({ width: viewport.width, height: viewport.height - 80 });
    await openApp(page);
    await expectTidyLayout(page);
  });

  test('the raised sheet fits on phones', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    await openApp(page);
    await page.getByRole('button', { name: 'All layers' }).click();
    await expect(page.locator('.bottom-sheet')).toHaveClass(/\bhalf\b/);
    const sheet = await page.locator('.bottom-sheet').boundingBox();
    const viewport = page.viewportSize();
    if (!sheet || !viewport) throw new Error('no bounding box');
    expect(sheet.y).toBeGreaterThanOrEqual(0);
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(sheet.width).toBeLessThanOrEqual(viewport.width);
  });
});

/** Extra sizes, checked in desktop Chromium only (layout, not touch behaviour) */
const EXTRA_SIZES: [name: string, width: number, height: number][] = [
  ['smallest iPhone', 320, 568],
  ['smallest iPhone with toolbar', 320, 488],
  ['phone in landscape', 863, 360],
  ['small tablet', 768, 1024],
  ['tablet', 810, 1080],
  ['small laptop', 1280, 720],
  ['compact desktop', 1366, 768],
];

test.describe('layout at other sizes', () => {
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'desktop Chromium only',
  );

  test('compact desktop starts with collapsed groups and can hide map controls', async ({
    page,
  }) => {
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openApp(page);
      const panel = page.locator('.controls-panel');
      const box = await panel.boundingBox();
      expect(box?.width).toBeLessThanOrEqual(300);
      const logo = panel.locator('.app-logo');
      await expect(logo).toBeVisible();
      // A fixed-height header used to squeeze the seasonal banner on small desktops.
      await expect
        .poll(() =>
          logo.evaluate((el: HTMLImageElement) => {
            const rect = el.getBoundingClientRect();
            const header = el.parentElement?.getBoundingClientRect();
            const style = getComputedStyle(el);
            const panel = el.closest('.controls-panel')?.getBoundingClientRect();
            return (
              el.naturalWidth > 0 &&
              !!header &&
              !!panel &&
              Math.abs(rect.height - (rect.width * el.naturalHeight) / el.naturalWidth) < 1 &&
              Math.abs(rect.left - header.left) < 1 &&
              Math.abs(rect.right - header.right) < 1 &&
              Math.abs(rect.top - header.top) < 1 &&
              Math.abs(rect.top - panel.top) < 1 &&
              Math.abs(rect.left - panel.left) < 1 &&
              Math.abs(rect.right - panel.right) < 1 &&
              rect.bottom <= header.bottom &&
              style.borderTopLeftRadius === '0px' &&
              style.borderTopRightRadius === '0px' &&
              style.borderBottomLeftRadius === '0px' &&
              style.borderBottomRightRadius === '0px'
            );
          }),
        )
        .toBe(true);
      await expect(page.getByRole('button', { name: 'Weather radar' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await expect(page.getByRole('button', { name: /^Travel/ })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await page.getByRole('button', { name: 'Collapse map controls' }).click();
      await expect(page.getByRole('combobox', { name: 'Search places' })).toBeHidden();
      await expect(page.locator('.maplibregl-canvas')).toBeVisible();
      await page.getByRole('button', { name: 'Expand map controls' }).click();
      await expect(page.getByRole('combobox', { name: 'Search places' })).toBeVisible();
      await expectTidyLayout(page);
    }
  });

  for (const [name, width, height] of EXTRA_SIZES) {
    test(`${name} (${width}×${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openApp(page);
      await expectTidyLayout(page);
    });
  }
});
