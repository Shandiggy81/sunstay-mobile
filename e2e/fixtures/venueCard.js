import { expect } from '@playwright/test';
import { weather } from './weather.js';
import { FAKE_SUPABASE_URL } from './supabase.js';

// Opens a venue's card with a fixed clock and a mocked forecast. Shared by the
// specs about the card (outside-today, venue-card-picture).

// Melbourne daylight time on the fixture's day (UTC+11).
export const melbourne = (hour, minute = 0) => new Date(Date.UTC(2026, 9, 18, hour + 13, minute));
// Buildings everywhere except the north (330°–30°): a short midday window.
export const HORIZON = Array.from({ length: 36 }, (_, i) => (i >= 33 || i < 3 ? 0 : 75));
export const VENUE = 'Wonderland Bar';
export const STAY = 'Pullman Melbourne City Centre';

export function forecastWith(change) {
  const copy = structuredClone(weather);
  change(copy);
  return copy;
}

// Rain all day, in every forecast hour and the current reading.
export const rainy = forecastWith((w) => {
  Object.assign(w.current, { precipitation: 1.6, weather_code: 63, cloud_cover: 100 });
  for (const [key, value] of Object.entries({ precipitation_probability: 90, precipitation: 1.6, weather_code: 63, cloud_cover: 100 })) {
    w.hourly[key] = w.hourly.time.map(() => value);
  }
});

// A gale all day: 80 km/h in the open is very windy even in a beer garden.
export const gale = forecastWith((w) => {
  Object.assign(w.current, { wind_speed_10m: 80, wind_gusts_10m: 110 });
  w.hourly.wind_speed_10m = w.hourly.time.map(() => 80);
  w.hourly.wind_gusts_10m = w.hourly.time.map(() => 110);
});

/** The fixture's clear forecast on another day, for the sun's path in another season. */
export function weatherOn(day, utcOffsetHours) {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const move = stamp => stamp.replace('2026-10-19', day).replace('2026-10-20', next);
  return forecastWith((w) => {
    w.utc_offset_seconds = utcOffsetHours * 3600;
    w.current.time = move(w.current.time);
    w.hourly.time = w.hourly.time.map(move);
    for (const key of ['time', 'sunrise', 'sunset']) w.daily[key] = w.daily[key].map(move);
  });
}

/** `forecast: null` answers with a server error, as when live weather is down. */
export async function boot(page, baseURL, now, { horizon = null, forecast = weather, url = '/' } = {}) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', async route => {
    const address = new URL(route.request().url());
    if (address.origin === baseURL) return route.continue();
    if (address.origin === 'https://api.open-meteo.com' && address.pathname === '/v1/forecast') {
      return forecast ? route.fulfill({ json: forecast }) : route.fulfill({ status: 503, json: { error: 'fixture unavailable' } });
    }
    if (horizon && address.origin === FAKE_SUPABASE_URL && address.pathname.endsWith('/microclimate_profiles')) {
      const row = { sun_horizon_deg: horizon };
      const single = /vnd\.pgrst\.object/.test(route.request().headers().accept ?? '');
      return route.fulfill({ json: single ? row : [row] });
    }
    // Venues stay on the demo list; nothing else leaves the browser.
    return route.abort('blockedbyclient');
  });
  await page.goto(url);
  if (forecast) await expect(page.getByText('23°', { exact: true })).toBeVisible();
  return { errors };
}

export async function openVenue(page, { defaultMode = 'Sun', venue = VENUE } = {}) {
  const modes = page.getByRole('group', { name: 'Home sheet mode', exact: true });
  await expect(modes.getByRole('button', { name: defaultMode, exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (defaultMode !== 'Sun') await modes.getByRole('button', { name: 'Sun', exact: true }).click();
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await page.getByRole('combobox', { name: 'Search venues', exact: true }).fill(venue);
  await page.getByRole('combobox', { name: 'Search venues', exact: true }).press('Enter');
  await page.locator('.ss-mobile-sheet').getByRole('button', { name: /^Venue: / }).filter({ hasText: venue }).first().tap();
  await expect(page.getByRole('heading', { level: 2, name: venue, exact: true })).toBeVisible();
  return page.getByRole('article', { name: venue });
}

/** `date` ("2027-07-15") picks another day for the stay first. */
export async function openStay(page, stay = STAY, { date = null } = {}) {
  const list = page.locator('.ss-mobile-sheet');
  await list.getByRole('button', { name: 'Stays', exact: true }).tap();
  if (date) {
    const picker = list.locator('.ss-stay-picker');
    const toggle = picker.getByRole('button', { name: /choose stay date$/ });
    await toggle.tap();
    await picker.getByLabel('Pick a date', { exact: true }).fill(date);
    await toggle.tap();
  }
  const search = page.getByRole('combobox', { name: 'Search venues', exact: true });
  await search.fill(stay);
  await search.press('Enter');
  await list.getByRole('button', { name: /^Venue: / }).filter({ hasText: stay }).first().tap();
  const card = page.getByRole('article', { name: stay, exact: true });
  await expect(card.locator('[data-stay-building-sun]')).toBeVisible();
  return card;
}

export async function positionInVenueCard(locator, fraction) {
  await locator.evaluate((element, position) => {
    const scroller = element.closest('[data-venue-card-scroller]');
    const rect = element.getBoundingClientRect();
    const center = rect.top - scroller.getBoundingClientRect().top + scroller.scrollTop + rect.height / 2;
    // Scroll only the card content so its surrounding dialog stays in place.
    scroller.scrollTo({ top: center - scroller.clientHeight * position, behavior: 'instant' });
  }, fraction);
}

/** The card has finished sliding up and fading in. */
export async function settled(card) {
  await expect(card).toHaveCSS('transform', 'none');
  await expect(card.locator('xpath=..')).toHaveCSS('opacity', '1');
}
