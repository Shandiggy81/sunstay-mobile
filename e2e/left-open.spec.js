import { test, expect } from '@playwright/test';
import { weather } from './fixtures/weather.js';

// An app left open keeps up with the clock. Only a time the guest picked stays where it is.
const MIN = 60_000;
const TWO_PM = new Date('2026-10-19T03:03:00Z'); // 2:03pm on the fixture's day (AEDT, UTC+11)

async function boot(page, baseURL, now, forecast = weather) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: now });
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByText('23°', { exact: true })).toBeVisible();
  return errors;
}

/** The time in the search bar. */
const time = page => page.locator('.ss-home-time > button');
/** The map's own slider, in minutes past midnight. It is there even though this build has no map. */
const mapSlider = page => page.locator('#tod-slider');
const list = page => page.locator('.ss-mobile-sheet');
async function openList(page) {
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await expect(list(page).getByRole('button', { name: /^Venue: / }).first()).toBeVisible();
}
const pick = async (page, name) => {
  await time(page).click();
  await page.getByRole('dialog', { name: 'Preview time', exact: true }).getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
};

test('an app left open all afternoon is still on now', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, TWO_PM);
  await expect(mapSlider(page)).toHaveValue(String(14 * 60 + 5));
  await page.clock.fastForward(180 * MIN);
  await expect(mapSlider(page)).toHaveValue(String(17 * 60 + 5)); // 5:03pm, on the slider's five-minute steps
  await expect(time(page)).toHaveText('Now');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('a card left open moves on with the clock', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, TWO_PM);
  await expect(mapSlider(page)).toHaveValue(String(14 * 60 + 5));
  await openList(page);
  await list(page).getByRole('button', { name: /^Venue: / }).first().click();
  const slider = page.getByRole('dialog', { name: /details$/ }).getByRole('slider', { name: 'Time of day', exact: true });
  await expect(slider).toHaveValue('14');
  await page.clock.fastForward(120 * MIN);
  await expect(slider).toHaveValue('16');
  await expect(slider).toHaveAttribute('aria-valuetext', /^Now/);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('a time the guest picked stays put when the clock passes it, until they choose Now', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, TWO_PM);
  await expect(mapSlider(page)).toHaveValue(String(14 * 60 + 5));
  await pick(page, 'Arvo'); // 3pm
  await expect(time(page)).toHaveText('Arvo');
  await page.clock.runFor(70 * MIN); // through 3pm, minute by minute, to 3:13pm
  await expect(time(page)).toHaveText('Arvo');
  await expect(mapSlider(page)).toHaveValue(String(15 * 60));

  await pick(page, 'Now');
  await expect(time(page)).toHaveText('Now');
  await page.clock.fastForward(60 * MIN);
  await expect(mapSlider(page)).toHaveValue(String(16 * 60 + 15)); // 4:13pm
  await expect(time(page)).toHaveText('Now');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('an app opened before 8pm in summer has no sun pictures once it is dark', async ({ page, baseURL }) => {
  const december = JSON.parse(JSON.stringify(weather).replaceAll('2026-10-19', '2026-12-18').replaceAll('2026-10-20', '2026-12-19'));
  const errors = await boot(page, baseURL, new Date('2026-12-18T08:30:00Z'), december); // 7:30pm
  await expect(mapSlider(page)).toHaveValue(String(19 * 60 + 30));
  // Chosen by hand, so the sheet stays on venues when the sun goes down.
  await page.getByRole('group', { name: 'Home sheet mode', exact: true }).getByRole('button', { name: 'Sun', exact: true }).click();
  await openList(page);
  const row = list(page).locator('.ss-venue-list-card').first();
  await expect(row.locator('.ss-vlc-condition')).toBeVisible();
  await page.clock.fastForward(90 * MIN); // 9pm, sunset was about 8:41pm
  await expect(row.locator('.ss-vlc-badge')).toHaveText('Night');
  await expect(list(page).locator('.ss-vlc-condition')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});
