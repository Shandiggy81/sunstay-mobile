import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { weather } from './fixtures/weather.js';

// 11am on Monday 19 October 2026 in Melbourne, the weather fixture's hour.
const NOW = Date.parse('2026-10-19T00:00:00Z');
const MIN = 60_000;
const VENUES = { 'dv-22': 'Arbory Afloat', 'dv-20': 'Mr Tulk' };

const reading = (id, sun, computedAt) => ({
  id, name: VENUES[id], sun_now: sun, effective_sun: sun, sun_hour_fraction: Array(24).fill(sun),
  wind_shelter_score: 0.8, effective_wind: 1, comfort_hint: 'sunny_calm', geometry_confidence: 0.9,
  weather_computed_at: new Date(computedAt).toISOString(),
});

/** The app with readings from a fake server that recomputes every 20 minutes and can go down. */
async function boot(page, baseURL) {
  const server = { up: true, reads: 0, sun: { 'dv-22': 0.96, 'dv-20': 0.29 } };
  await page.clock.install({ time: NOW });
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
    if (url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rpc/venues_in_bbox')) {
      server.reads += 1;
      if (!server.up) return route.abort('connectionfailed');
      const now = await page.evaluate(() => Date.now());
      const computedAt = NOW - 16 * MIN + Math.floor((now - NOW + 16 * MIN) / (20 * MIN)) * 20 * MIN;
      return route.fulfill({ json: Object.entries(server.sun).map(([id, sun]) => reading(id, sun, computedAt)) });
    }
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByText('23°', { exact: true })).toBeVisible();
  await expect.poll(() => server.reads).toBe(1);
  return server;
}

async function search(page, name) {
  const list = page.getByRole('button', { name: /Show venue list$/ });
  if (await list.isVisible()) await list.click();
  const box = page.getByRole('combobox', { name: 'Search venues', exact: true });
  await box.fill(name);
  await box.press('Enter');
  const row = page.getByRole('button', { name: new RegExp(`^Venue: ${name}\\.`) }).first();
  await expect(row).toBeVisible();
  return row;
}

/**
 * The reading that ranks the list and colours the pins, 0–100. Guests never see it (they get
 * condition words), so rows and cards carry it as data-sun-reading; NaN when there is none.
 */
const sunReading = value => (value == null ? NaN : Number(value));
const rowScore = async row => sunReading(await row.getAttribute('data-sun-reading'));

async function cardScore(page, row, name) {
  await row.click();
  const card = page.getByRole('article', { name, exact: true });
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-sun-reading', /^\d+$/);
  return sunReading(await card.getAttribute('data-sun-reading'));
}

async function setVisibility(page, state) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

for (const [id, name] of Object.entries(VENUES)) {
  test(`${name}: the list and the card agree after 70 minutes, on refreshed readings`, async ({ page, baseURL }) => {
    const server = await boot(page, baseURL);
    const row = await search(page, name);
    await expect.poll(() => rowScore(row)).toBe(Math.round(server.sun[id] * 100));

    server.sun = { 'dv-22': 0.81, 'dv-20': 0.44 };
    await page.clock.fastForward(70 * MIN);
    await expect.poll(() => server.reads).toBe(2);
    const fresh = Math.round(server.sun[id] * 100);
    await expect.poll(() => rowScore(row)).toBe(fresh);
    expect(await cardScore(page, row, name)).toBe(fresh);
  });

  test(`${name}: the list and the card agree after 70 minutes when the refresh fails`, async ({ page, baseURL }) => {
    const server = await boot(page, baseURL);
    const row = await search(page, name);
    await expect.poll(() => rowScore(row)).toBe(Math.round(server.sun[id] * 100));
    server.up = false;
    await page.clock.fastForward(70 * MIN);
    await expect.poll(() => server.reads).toBeGreaterThan(1);
    // The old reading is gone from the list too, not just from the card.
    await expect.poll(() => rowScore(row)).not.toBe(Math.round(server.sun[id] * 100));
    const listed = await rowScore(row);
    expect(await cardScore(page, row, name)).toBe(listed);
  });
}

test('a failed refresh waits five minutes, then recovers', async ({ page, baseURL }) => {
  const server = await boot(page, baseURL);
  const row = await search(page, 'Arbory Afloat');
  server.up = false;
  await page.clock.runFor(21 * MIN);
  await expect.poll(() => server.reads).toBe(2);
  await page.clock.runFor(4 * MIN);
  expect(server.reads).toBe(2);
  // The reading is 41 minutes old by now, so it still counts.
  expect(await rowScore(row)).toBe(96);

  server.up = true;
  server.sun = { 'dv-22': 0.81, 'dv-20': 0.44 };
  await page.clock.runFor(2 * MIN);
  // Wait for the answer, not just the request, before moving the clock on.
  await expect.poll(() => rowScore(row)).toBe(81);
  expect(server.reads).toBe(3);
  await page.clock.runFor(10 * MIN);
  expect(server.reads).toBe(3);
});

test('a hidden page asks for nothing, and each return asks once', async ({ page, baseURL }) => {
  const server = await boot(page, baseURL);
  const row = await search(page, 'Arbory Afloat');
  await expect.poll(() => rowScore(row)).toBe(96);
  await setVisibility(page, 'hidden');
  await page.clock.runFor(90 * MIN);
  expect(server.reads).toBe(1);

  server.sun = { 'dv-22': 0.81, 'dv-20': 0.44 };
  await setVisibility(page, 'visible');
  await expect.poll(() => rowScore(row)).toBe(81);
  await page.clock.runFor(2 * MIN);
  expect(server.reads).toBe(2);
  // A quick switch away and back finds readings that are still new.
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await page.clock.runFor(2 * MIN);
  expect(server.reads).toBe(2);
});

test('coming back after an hour never flashes the fallback score', async ({ page, baseURL }) => {
  const server = await boot(page, baseURL);
  const row = await search(page, 'Arbory Afloat');
  await expect.poll(() => rowScore(row)).toBe(96);
  await page.evaluate(() => {
    const read = () => [...document.querySelectorAll('[aria-label^="Venue: Arbory Afloat."]')]
      .map(element => element.getAttribute('data-sun-reading') ?? undefined);
    window.scoresSeen = new Set(read());
    new MutationObserver(() => read().forEach(score => window.scoresSeen.add(score)))
      .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-sun-reading', 'aria-label'] });
  });
  await setVisibility(page, 'hidden');
  await page.clock.runFor(90 * MIN);
  server.sun = { 'dv-22': 0.81, 'dv-20': 0.44 };
  await setVisibility(page, 'visible');
  await expect.poll(() => rowScore(row)).toBe(81);
  expect(await page.evaluate(() => [...window.scoresSeen])).toEqual(['96', '81']);
});
