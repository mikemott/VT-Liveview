import type { Page } from '@playwright/test';
import { expect, openApp, openControls, test } from './fixtures';

async function openLayerControls(page: Page, isMobile: boolean) {
  const controls = await openControls(page, isMobile);
  if (!isMobile) {
    await expect(controls.locator('.filter-group-toggle').first()).toBeVisible();
    for (const group of await controls.locator('.filter-group-toggle').all()) {
      if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
    }
  }
  return controls;
}

test.describe('app shell', () => {
  test('loads the map, panel and current weather without console errors', async ({
    page,
    consoleErrors,
  }) => {
    await openApp(page);

    await expect(page.locator('.current-weather')).toBeVisible();
    await expect(page.locator('.current-weather.loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Weather radar' })).toBeAttached();
    await expect(page.locator('.error-boundary')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test('the only map buttons are my location, and a compass once the map is turned', async ({
    page,
  }) => {
    await openApp(page);
    await expect(page.locator('.maplibregl-ctrl-geolocate')).toBeVisible();
    for (const selector of [
      '.maplibregl-ctrl-zoom-in',
      '.maplibregl-ctrl-zoom-out',
      '.maplibregl-ctrl-fullscreen',
      '.maplibregl-ctrl-scale',
    ]) {
      await expect(page.locator(selector), selector).toHaveCount(0);
    }
    const compass = page.locator('.maplibregl-ctrl-compass');
    await expect(compass).toBeHidden();

    await page.evaluate(() =>
      (window as unknown as { map: { setBearing(b: number): void } }).map.setBearing(30),
    );
    await expect(compass).toBeVisible();
    await compass.click();
    await expect(compass).toBeHidden();
  });

  test('theme toggle switches between light and dark', async ({ page, isMobile }) => {
    await openApp(page);
    await openControls(page, isMobile);
    const container = page.locator('.weather-map-container');

    // FIXED_NOW is midday, so the automatic theme is light.
    await expect(container).not.toHaveClass(/\bdark\b/);
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(container).toHaveClass(/\bdark\b/);
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();

    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(container).not.toHaveClass(/\bdark\b/);
  });
});

test.describe('forecast', () => {
  test('the weather card expands and collapses with native keyboard controls', async ({ page }) => {
    await openApp(page);
    const toggle = page.getByRole('button', { name: /^Weather forecast:/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Next 3 days')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Next 3 days')).toHaveCount(0);
  });

  test('weather imagery responds to theme and the actual mobile image size', async ({
    page,
    isMobile,
  }) => {
    await openApp(page);
    const icon = page.locator('.current-weather .weather-icon img');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveCSS('width', isMobile ? '28px' : '48px');
    await expect(icon).toHaveCSS('filter', 'brightness(0.55)');
    await openControls(page, isMobile);
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(icon).toHaveCSS('filter', 'none');
  });

  test('a day card opens that day hour by hour', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('.current-weather.loading')).toHaveCount(0, { timeout: 15_000 });
    await page.locator('.current-weather .temp-value').click();

    // The hourly fixture covers the daily fixture's "Today", 9 AM to 6 PM
    const day = page.getByRole('button', { name: /^Today: 25°, Snow Likely/ });
    await day.click();
    const back = page.getByRole('button', { name: 'Back to the 3-day forecast' });
    await expect(back).toBeFocused();
    await expect(page.getByText('Today, hour by hour')).toBeVisible();
    const hours = page.locator('.forecast-hours li');
    await expect(hours).toHaveCount(9);
    await expect(hours.first()).toContainText('9 AM');

    await back.click();
    await expect(page.getByText('Next 3 days')).toBeVisible();
    await expect(day).toBeFocused();
  });
});

test.describe('conditions near me', () => {
  test('finds you and opens your weather and roads in one card', async ({
    page,
    context,
    isMobile,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 44.2601, longitude: -72.5754 });
    await openApp(page);
    const panel = await openControls(page, isMobile);
    await panel.getByRole('button', { name: /Conditions near me/ }).click();
    await expect(page.getByRole('heading', { name: 'Conditions near you' })).toBeVisible();
    await expect(page.getByText('Near Montpelier')).toBeVisible();
    await expect(page.getByText('Your roads')).toBeVisible();
  });
});

/** Advisories and statements start as a pill on the map: open the popup */
async function openAlerts(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Show (the weather alert|\d+ weather alerts)$/ }).click();
}

test.describe('alerts', () => {
  // The alerts popup sits on the map, on phones too (VTL-85)
  test('advisories start minimized to a pill', async ({ page }) => {
    await openApp(page);
    await expect(
      page.getByRole('button', { name: /^Show (the weather alert|\d+ weather alerts)$/ }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Active alerts/ })).toHaveCount(0);
  });

  test('lists merged NOAA alerts and supports keyboard activation', async ({ page }) => {
    await openApp(page);
    await openAlerts(page);

    await expect(page.getByRole('heading', { name: /Active alerts \(\d+\)/ })).toBeVisible();
    const card = page.getByRole('button', {
      name: /^Show the area of Winter Weather Advisory/,
    });
    await expect(card).toBeVisible();

    await card.focus();
    await expect(card).toBeFocused();
    await page.keyboard.press('Enter');
    // Activating an alert fits the map to it; the app must stay healthy.
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  });

  test('shows the rest of the alerts on request', async ({ page }) => {
    await openApp(page);
    await openAlerts(page);
    const statement = page.getByRole('button', {
      name: /^Show the area of Special Weather Statement/,
    });
    // The most severe alert shows first; the statement is one click away
    await expect(statement).toHaveCount(0);
    await page.getByRole('button', { name: '1 more alert' }).click();
    await statement.click();
    await expect(statement).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  });

  test('dismissing an alert removes it from the list', async ({ page }) => {
    await openApp(page);
    await openAlerts(page);

    const heading = page.getByRole('heading', { name: /Active alerts \(\d+\)/ });
    await expect(heading).toBeVisible();
    const count = Number(/\((\d+)\)/.exec((await heading.textContent()) ?? '')?.[1]);

    await page.getByRole('button', { name: 'Dismiss Winter Weather Advisory alert' }).click();
    await expect(
      page.getByRole('button', { name: /^Show the area of Winter Weather Advisory/ }),
    ).toHaveCount(0);
    if (count > 1) {
      await expect(
        page.getByRole('heading', { name: `Active alerts (${count - 1})` }),
      ).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: /Active alerts/ })).toHaveCount(0);
    }
  });
});

test.describe('radar controls', () => {
  test('hides and shows the radar overlay and steps frames', async ({ page, isMobile }) => {
    await openApp(page);
    await openControls(page, isMobile);

    const radar = page.getByRole('button', { name: 'Weather radar' });
    await expect(radar).toHaveAttribute('aria-expanded', 'false');
    await radar.click();
    const hide = page.getByRole('button', { name: 'Hide radar overlay' });
    await expect(hide).toHaveAttribute('aria-pressed', 'true');
    await hide.click();
    await expect(page.getByRole('button', { name: 'Show radar overlay' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.getByRole('button', { name: 'Show radar overlay' }).click();

    const timeline = page.getByRole('slider', { name: 'Radar timeline' });
    await expect(timeline).toBeVisible();
    const before = await timeline.getAttribute('aria-valuenow');
    await page.getByRole('button', { name: 'Previous radar frame' }).click();
    await expect(timeline).not.toHaveAttribute('aria-valuenow', before ?? '');
  });
});

test.describe('map features', () => {
  test('a fresh load turns on weather stations, traffic and road reports (collisions), not fire danger', async ({
    page,
    isMobile,
  }) => {
    await openApp(page);
    const controls = await openLayerControls(page, isMobile);

    const chips = controls.locator('button.filter-chip');
    await expect(chips.first()).toBeVisible();
    // Fire danger may be waiting in the collapsed out-of-season group
    const offSeason = controls.locator('.filter-offseason-toggle');
    if (await offSeason.count()) await offSeason.click();
    // Fire danger stayed on through High-rated fall weeks before it lost auto-show
    await expect(controls.locator('button.filter-chip[data-chip-type="fire"]')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const on = await controls
      .locator('button.filter-chip[aria-pressed="true"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-chip-type')).sort());
    // Rivers auto-show while a gauge floods, and the NWPS fixture has one flooding
    expect(on).toEqual(['reports', 'rivers', 'traffic', 'weather']);
  });

  test('weather station toggle adds and removes markers', async ({ page, isMobile }) => {
    await openApp(page);
    const controls = await openLayerControls(page, isMobile);

    const chip = controls.locator('button.filter-chip[data-chip-type="weather"]');
    const markers = page.locator('.weather-station-marker');
    const initiallyOn = (await chip.getAttribute('aria-pressed')) === 'true';
    if (!initiallyOn) await chip.click();

    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(markers.first()).toBeAttached({ timeout: 15_000 });

    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(markers).toHaveCount(0);
  });

  test('clicking a weather station opens the detail panel', async ({ page, isMobile }) => {
    await openApp(page);
    const controls = await openLayerControls(page, isMobile);

    const chip = controls.locator('button.filter-chip[data-chip-type="weather"]');
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    // Lower the phone sheet: up to the top, then a tap on the handle brings it down
    if (isMobile) {
      await page.getByRole('button', { name: 'Expand map controls' }).click();
      await page.getByRole('button', { name: 'Collapse map controls' }).click();
      await expect(page.locator('.bottom-sheet')).toHaveClass(/\bpeek\b/);
    }

    const marker = page.locator('.weather-station-marker').first();
    await expect(marker).toBeAttached({ timeout: 15_000 });
    // Markers can sit under the panel at the default zoom; dispatch the click directly.
    await marker.dispatchEvent('click');

    const panel = page.locator('.detail-panel');
    await expect(panel).toHaveClass(/\bopen\b/);
    // Readings show °C beside °F (VTL-98)
    await expect(panel.locator('.temp-alt').first()).toHaveText(/°C$/);
    await page.getByRole('button', { name: 'Close detail panel' }).click();
    // Desktop slides the panel away; on phones the card's sheet is removed
    await expect(page.locator('.detail-panel.open')).toHaveCount(0);
  });
});

test.describe('plows', () => {
  test('the Plows chip shows trucks with their trails, and a truck opens its card', async ({
    page,
    isMobile,
  }) => {
    await openApp(page);
    const controls = await openLayerControls(page, isMobile);
    // Mid-October on the E2E clock: plows wait in the out-of-season group
    const offSeason = controls.locator('.filter-offseason-toggle');
    if (await offSeason.count()) await offSeason.click();
    const chip = controls.locator('button.filter-chip[data-chip-type="plows"]');
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');

    // The fixture's moving truck (the one quiet since 10:30 is faded)
    const truck = page.getByRole('button', { name: /^Plow 17917, heading west/ });
    await expect(truck).toBeAttached();
    await expect(page.locator('.plow-marker.map-marker--dimmed')).toHaveCount(1);
    await truck.dispatchEvent('click');

    await expect(page.locator('.detail-panel.open')).toBeVisible();
    await expect(page.getByText('Truck 17917')).toBeVisible();
    await expect(page.getByText('West', { exact: true })).toBeVisible();
  });
});

test.describe('right now', () => {
  test('lists a serious thing from a layer that is off, and opens it', async ({
    page,
    isMobile,
  }) => {
    await openApp(page);
    // The fire danger fixture rates the Champlain Valley very high; the layer starts off.
    // Phones show the most serious item in the sheet's header.
    if (isMobile) {
      await expect(
        page.getByRole('group', { name: 'Right now' }).getByRole('button').first(),
      ).toBeVisible();
    }
    const controls = await openLayerControls(page, isMobile);
    const region = controls.getByRole('region', { name: 'Right now' });
    // Starts collapsed, like "Check a road"
    const toggle = region.getByRole('button', { name: /^Right now/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const item = region.getByRole('button', { name: /Very High fire danger.*Champlain Valley/ });
    await expect(item).toBeVisible();
    await item.click();

    await expect(page.locator('.detail-panel')).toHaveClass(/\bopen\b/);
    // Its layer is now on, so it leaves the list
    await expect(item).toHaveCount(0);
  });
});

test.describe('check a drive', () => {
  test('lets users pick two Vermont places and shows the route summary', async ({
    page,
    isMobile,
    consoleErrors,
  }) => {
    await openApp(page);
    const controls = await openControls(page, isMobile);
    await controls.getByRole('button', { name: /Check a drive/ }).click();

    const panel = page.locator('.detail-panel');
    await expect(panel).toHaveClass(/\bopen\b/);
    await expect(panel.getByRole('heading', { name: 'Check a drive' })).toBeVisible();

    // Pick starting point via quick-pick chip
    await panel.getByRole('button', { name: 'Burlington', exact: true }).click();

    // Pick destination via autocomplete
    const toInput = panel.getByRole('combobox', { name: 'Destination' });
    await toInput.fill('stowe');
    await panel.getByRole('option', { name: /Stowe \(Ski area\)/ }).click();

    // Backend TomTom fixture answers 36.3 mi / 49 min / +3 min traffic
    await expect(panel.getByText('49 min')).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByText('36.3 mi')).toBeVisible();
    await expect(panel.getByText('+3 min traffic')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('camera gallery', () => {
  test('opens from the Cameras layer and selects a camera into the detail panel', async ({
    page,
    isMobile,
    consoleErrors,
  }) => {
    await openApp(page);
    const controls = await openControls(page, isMobile);
    if (!isMobile) await controls.getByRole('button', { name: /^Travel/ }).click();
    await controls.getByRole('button', { name: 'Cameras', exact: true }).click();
    await controls.getByRole('button', { name: 'Open camera gallery' }).click();

    const dialog = page.getByRole('dialog', { name: 'Vermont traffic camera gallery' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /I-89/ }).first().click();

    await expect(dialog).toBeHidden();
    const panel = page.locator('.detail-panel');
    await expect(panel).toHaveClass(/\bopen\b/);
    await expect(panel.getByRole('heading', { name: 'Traffic camera' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('degraded backend', () => {
  test('the map and controls still work when the backend is unreachable', async ({
    page,
    backendDown,
    isMobile,
  }) => {
    await backendDown();
    await openApp(page);
    await openControls(page, isMobile);
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.locator('.weather-map-container')).toHaveClass(/\bdark\b/);

    // Radar comes straight from RainViewer, so it keeps working without the backend.
    await page.getByRole('button', { name: 'Weather radar' }).click();
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Active alerts/ })).toHaveCount(0);
    await expect(page.locator('.alert-popup-pill')).toHaveCount(0);
    await expect(page.locator('.error-boundary')).toHaveCount(0);
  });
});
