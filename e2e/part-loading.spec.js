import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// Parts of the app that come as their own file (src/utils/loadPart.js), when that file doesn't arrive.
const REPORT = '/?report=dv-melb-stay-01';
const report = page => page.getByRole('dialog', { name: 'Pullman Melbourne City Centre', exact: true });

async function boot(page, baseURL, path) {
  await page.clock.setFixedTime(NOW);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com') return route.fulfill({ json: weather });
    return route.abort('blockedbyclient');
  });
  return () => page.goto(path);
}

/** Counts full page loads, so a test can tell a reload from a retry. */
function countLoads(page) {
  const loads = { count: 0 };
  page.on('request', request => { if (request.isNavigationRequest()) loads.count += 1; });
  return loads;
}

test('a tab left open across a release reloads itself and opens what was asked for', async ({ page, baseURL }) => {
  const open = await boot(page, baseURL, REPORT);
  const loads = countLoads(page);
  // Until the page is loaded again, its report file is gone and the site serves a newer release.
  await page.route('**/assets/HotelSunReport-*.js', route => (loads.count < 2 ? route.fulfill({ status: 404 }) : route.fallback()));
  await page.route(`${baseURL}/`, async route => {
    if (route.request().isNavigationRequest()) return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, body: (await response.text()).replace(/\/assets\/index-[\w-]+\.js/, '/assets/index-newer.js') });
  });
  await open();
  await expect(report(page)).toBeVisible();
  expect(loads.count).toBe(2);
  await expect(page).toHaveURL(new RegExp('report=dv-melb-stay-01'));
});

for (const [what, file] of [['script', '**/assets/HotelSunReport-*.js'], ['stylesheet', '**/assets/HotelSunReport-*.css']]) {
  test(`a dropped ${what} is asked for again, without a reload`, async ({ page, baseURL }) => {
    const open = await boot(page, baseURL, REPORT);
    const loads = countLoads(page);
    let asked = 0;
    await page.route(file, route => { asked += 1; return asked === 1 ? route.abort('connectionreset') : route.fallback(); });
    await open();
    await expect(report(page)).toBeVisible();
    expect(asked).toBe(2);
    expect(loads.count).toBe(1);
    // Its own stylesheet is really there.
    expect(await page.evaluate(() => [...document.styleSheets].some(sheet => /HotelSunReport/.test(sheet.href ?? '')))).toBe(true);
  });
}

test('without the map, the list still works and the map says what to do', async ({ page, baseURL }) => {
  const open = await boot(page, baseURL, '/');
  let blocked = true;
  await page.route('**/assets/VenueMap-*.js', route => (blocked ? route.abort('connectionreset') : route.fallback()));
  await open();
  const card = page.getByRole('alert').filter({ hasText: "The map didn't load" });
  await expect(card).toBeVisible({ timeout: 15_000 });
  const again = card.getByRole('button', { name: 'Try again', exact: true });
  await expect(again).toBeInViewport({ ratio: 1 });
  expect((await again.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await expect(page.getByRole('button', { name: /^Venue: / }).first()).toBeVisible();

  await page.goto('/');
  await expect(again).toBeVisible({ timeout: 15_000 });
  blocked = false;
  await again.click();
  await expect(page.getByText('Map failed to load', { exact: true })).toBeVisible(); // No Mapbox token in this build.
  await expect(card).toHaveCount(0);
});
