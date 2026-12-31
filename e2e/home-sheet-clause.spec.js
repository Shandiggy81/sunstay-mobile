import { test, expect } from '@playwright/test';
import { weather } from './fixtures/weather.js';

// Melbourne daylight time on the fixture's day (UTC+11).
const melbourne = hour => new Date(Date.UTC(2026, 9, 18, hour + 13));
// Rain all day, in every forecast hour and the current reading.
const rainy = structuredClone(weather);
Object.assign(rainy.current, { precipitation: 1.6, weather_code: 63, cloud_cover: 100 });
for (const [key, value] of Object.entries({ precipitation_probability: 90, precipitation: 1.6, weather_code: 63, cloud_cover: 100 })) {
  rainy.hourly[key] = rainy.hourly.time.map(() => value);
}

/** A clay icon's built URL, e.g. "/assets/rain-DkO5p8-I.webp" ("sun" doesn't match "sun-cloud-…"). */
const clayIcon = name => new RegExp(`/${name}-[\\w-]{8}\\.webp$`);
/** The clause after the venue count, as shown (the peek and the open sheet both render one). */
const clause = page => page.locator('.ss-home-sun-clause').filter({ visible: true }).first();

async function boot(page, baseURL, now, forecast = weather, { ticking = false } = {}) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (ticking) await page.clock.install({ time: now });
  else await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    // Venues stay on the demo list; nothing else leaves the browser.
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByText('23°', { exact: true })).toBeVisible();
  return errors;
}

// Rain is in the current reading here, so the sheet says it is raining (skyNow.js).
test('home sheet: "raining" sits beside the rain icon, not a sun', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(11), rainy);
  await expect(clause(page)).toHaveText(/^raining · /);
  await expect(clause(page).locator('img')).toHaveAttribute('src', clayIcon('rain'));
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('home sheet: "after dark" sits beside the night icon', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(21));
  // The sheet opens in After Dark at night; the clause belongs to Sun mode.
  await page.getByRole('group', { name: 'Home sheet mode', exact: true }).getByRole('button', { name: 'Sun', exact: true }).click();
  await expect(clause(page)).toHaveText('after dark');
  await expect(clause(page).locator('img')).toHaveAttribute('src', clayIcon('night'));
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('home sheet: a full-sun count keeps the sun icon', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(11));
  await expect(clause(page)).toHaveText(/^[\d,]+ in full sun$/);
  await expect(clause(page).locator('img')).toHaveAttribute('src', clayIcon('sun'));
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

const list = page => page.locator('.ss-mobile-sheet');

test('rain changes order only; Clear all dismisses it until restored', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(11), rainy);
  const open = page.getByRole('button', { name: 'Filters', exact: true });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Filters', exact: true });
  const sort = dialog.getByRole('switch', { name: /Automatic weather order/ });
  const clear = dialog.getByRole('button', { name: 'Clear all' });
  const show = dialog.getByRole('button', { name: /^Show \d+ venue/ });
  await expect(sort).toHaveAttribute('aria-checked', 'true');
  await expect(show).not.toHaveText('Show 0 venues');
  const all = await show.innerText();
  await clear.click();
  await expect(sort).toHaveAttribute('aria-checked', 'false');
  await expect(show).toHaveText(all);
  const quick = dialog.getByRole('group', { name: /Quick picks/ }).getByRole('button').first();
  await quick.click();
  await expect(show).not.toHaveText(all);
  await clear.click();
  await expect(quick).toHaveAttribute('aria-pressed', 'false');
  await expect(sort).toHaveAttribute('aria-checked', 'false');
  await expect(show).toHaveText(all);
  await show.click();
  await openList(page);
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Sunniest first');
  await open.click();
  await sort.click();
  await expect(show).toHaveText(all);
  await show.click();
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Cosy and dry first');
  expect(errors).toEqual([]);
});

async function openList(page) {
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await expect(list(page).getByRole('button', { name: /^Venue: / }).first()).toBeVisible();
}

test('venue list: in rain, cosy venues lead and each row says why', async ({ page, baseURL }, testInfo) => {
  const errors = await boot(page, baseURL, melbourne(11), rainy);
  await openList(page);
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Cosy and dry first');
  const rows = list(page).locator('.ss-venue-list-card');
  const first = rows.first();
  const button = first.getByRole('button', { name: /^Venue: / });
  const badge = first.locator('.ss-vlc-badge');
  const sunLine = first.locator('.ss-vlc-sun-line');
  await expect(badge).toHaveText('Rain');
  await expect(badge).toHaveAttribute('title', 'Rain: no direct sun');
  // No sun comes back today, so the line is the wind alone: the badge already says rain.
  await expect(sunLine).toHaveText(/^(Calm|Light wind|Breezy|Windy|Very windy)\b/);
  await expect(sunLine).not.toHaveText(/\brain\b/i);
  // Screen readers skip the badge, so the row's name says the condition, and there is no sun score.
  await expect(button).toHaveAttribute('aria-label', /\. Raining\.( |$)/);
  await expect(button).not.toHaveAttribute('aria-label', /score|out of 100/i);
  // Warm indoor spaces rank first in rain. The row names the venue's own declared
  // fact, never a live status such as a lit fire.
  const reason = first.locator('.ss-vlc-moment');
  await expect(reason).toBeVisible();
  await expect(reason).toHaveText(/^(Fireplace|Warm indoor space|Heated indoors)$/);
  const text = await reason.innerText();
  expect(await button.getAttribute('aria-label')).toContain(`. ${text}. `);
  for (const row of await rows.all()) {
    const weatherText = await row.locator('.ss-vlc-sun-line, .ss-vlc-badge').allTextContents();
    expect(weatherText.join(' ').match(/\brain\b/gi) ?? []).toHaveLength(1);
  }
  const screenshot = testInfo.outputPath('rain-list-390.png');
  await page.screenshot({ path: screenshot });
  await testInfo.attach('Rainy list at 390×844', { path: screenshot, contentType: 'image/png' });
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('venue list: rain likely says Likely on the badge, and the line keeps the sun', async ({ page, baseURL }, testInfo) => {
  // Rain likely: a dry reading, 80% light-rain hours until 2pm, clear from 3pm.
  const rainLikely = structuredClone(weather);
  Object.assign(rainLikely.current, { precipitation: 0, weather_code: 3, cloud_cover: 95 });
  const wetHour = time => time.startsWith('2026-10-19') && Number(time.slice(11, 13)) <= 14;
  for (const [key, wet, dry] of [['precipitation_probability', 80, 5], ['precipitation', 0.3, 0], ['weather_code', 61, 1], ['cloud_cover', 95, 10]]) {
    rainLikely.hourly[key] = rainLikely.hourly.time.map(time => (wetHour(time) ? wet : dry));
  }

  const errors = await boot(page, baseURL, melbourne(11), rainLikely);
  await openList(page);
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Cosy and dry first');
  const rows = list(page).locator('.ss-venue-list-card');
  const first = rows.first();
  const button = first.getByRole('button', { name: /^Venue: / });
  const badge = first.locator('.ss-vlc-badge');
  const sunLine = first.locator('.ss-vlc-sun-line');
  await expect(badge).toHaveText('Likely');
  await expect(badge).toHaveAttribute('title', 'Rain likely: no direct sun');
  await expect(sunLine).toHaveText(/^Sun from 3pm/);
  await expect(sunLine).not.toHaveText(/\brain\b/i);
  const reason = first.locator('.ss-vlc-moment');
  await expect(reason).toBeVisible();
  await expect(button).toHaveAttribute('aria-label', /\. Rain likely\.( |$)/);
  await expect(button).not.toHaveAttribute('aria-label', /score|out of 100/i);
  expect(await button.getAttribute('aria-label')).toContain(`. ${await reason.innerText()}. `);
  for (const row of await rows.filter({ has: page.locator('.ss-vlc-badge') }).all()) {
    await expect(row.locator('.ss-vlc-sun-line')).not.toHaveText(/\brain\b/i);
  }
  const screenshot = testInfo.outputPath('rain-likely-list-390.png');
  await page.screenshot({ path: screenshot });
  await testInfo.attach('Rain likely list at 390×844', { path: screenshot, contentType: 'image/png' });
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('venue list: a fine day stays sunniest first, with no comfort reasons', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(11));
  await openList(page);
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Sunniest first');
  await expect(list(page).locator('.ss-vlc-moment')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

/** At night the sheet opens in After Dark; the venue list is one tap away in Sun. */
const showSun = page => page.getByRole('group', { name: 'Home sheet mode', exact: true }).getByRole('button', { name: 'Sun', exact: true }).click();
const badgedRows = page => list(page).locator('.ss-venue-list-card').filter({ has: page.locator('.ss-vlc-badge') });

test('venue list: after dark the badge says Night and the line leaves After dark out', async ({ page, baseURL }, testInfo) => {
  const errors = await boot(page, baseURL, melbourne(21));
  await showSun(page);
  await openList(page);
  const first = badgedRows(page).first();
  await expect(first.locator('.ss-vlc-badge')).toHaveText('Night');
  await expect(first.locator('.ss-vlc-badge')).toHaveAttribute('title', 'After dark');
  await expect(first.locator('.ss-vlc-sun-line')).not.toHaveText(/after dark/i);
  await expect(first.getByRole('button', { name: /^Venue: / })).toHaveAttribute('aria-label', /\. After dark\.( |$)/);
  for (const row of await badgedRows(page).all()) {
    const shown = (await row.locator('.ss-vlc-sun-line, .ss-vlc-badge').allTextContents()).join(' ');
    expect(shown.match(/after dark|\bnight\b/gi) ?? [], shown).toHaveLength(1);
    const name = await row.getByRole('button', { name: /^Venue: / }).getAttribute('aria-label');
    expect(name.match(/after dark/gi) ?? [], name).toHaveLength(1);
  }
  const screenshot = testInfo.outputPath('night-list-390.png');
  await page.screenshot({ path: screenshot });
  await testInfo.attach('List after dark at 390×844', { path: screenshot, contentType: 'image/png' });
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('venue list: before sunrise the line keeps the sunrise time beside the Night badge', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, melbourne(5));
  await showSun(page);
  await openList(page);
  const first = badgedRows(page).first();
  await expect(first.locator('.ss-vlc-badge')).toHaveText('Night');
  await expect(first.locator('.ss-vlc-sun-line')).toHaveText(/^Sunrise \d{1,2}:\d{2}am/);
  await expect(first.getByRole('button', { name: /^Venue: / })).toHaveAttribute('aria-label', /\. Before sunrise\.( |$)/);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

// In midsummer the sun sets about 8:40pm, after the time slider's 8pm end, so "Now" sits on 8pm all evening.
const december = JSON.parse(JSON.stringify(weather).replaceAll('2026-10-19', '2026-12-18').replaceAll('2026-10-20', '2026-12-19'));
for (const [when, now, night] of [
  ['8:30pm, before sunset', new Date('2026-12-18T09:30:00Z'), false],
  ['9:34pm, after sunset', new Date('2026-12-18T10:34:00Z'), true],
]) {
  test(`a December evening at ${when}: the card and the list ${night ? 'say Night' : 'keep the daytime condition'}`, async ({ page, baseURL }) => {
    const errors = await boot(page, baseURL, now, december);
    if (night) await showSun(page);
    await openList(page);
    await list(page).getByRole('button', { name: /^Venue: / }).first().click();
    const card = page.getByRole('dialog', { name: /details$/ });
    // There is no map in this build to set the time, so the card's slider does: away from now, then back.
    await card.getByRole('slider', { name: 'Time of day', exact: true }).press('Home');
    await card.getByRole('button', { name: 'Back to now', exact: true }).click();
    // The header that slides in on scroll carries the hour's condition, in words and a clay icon.
    const condition = card.locator('[data-header-condition]');
    if (night) await expect(condition).toHaveAttribute('data-header-condition', 'dark');
    else await expect(condition).toHaveAttribute('data-header-condition', /^(sun|part|shade|cloud)$/);

    await card.getByRole('button', { name: 'Close venue details', exact: true }).first().click();
    await openList(page);
    if (night) await expect(badgedRows(page).first().locator('.ss-vlc-badge')).toHaveText('Night');
    else {
      await expect(list(page).locator('.ss-vlc-condition').first()).toBeVisible();
      await expect(badgedRows(page)).toHaveCount(0);
    }
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
}

test('a list left open past sunset moves to Night as a whole, badge and line together', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, new Date('2026-12-18T09:30:00Z'), december, { ticking: true }); // 8:30pm
  await showSun(page); // Chosen by hand, so the sheet stays on venues when the sun goes down.
  await openList(page);
  const row = list(page).locator('.ss-venue-list-card').first();
  await expect(row.locator('.ss-vlc-condition')).toBeVisible();
  await expect(row.locator('.ss-vlc-sun-line')).toHaveText(/^In the sun until 8:4\dpm/);

  await page.clock.fastForward(20 * 60_000); // 8:50pm, sunset was about 8:41pm
  await expect(row.locator('.ss-vlc-badge')).toHaveText('Night');
  const badges = await badgedRows(page).count();
  expect(badges).toBeGreaterThan(1);
  await expect(badgedRows(page).filter({ has: page.locator('.ss-vlc-badge', { hasText: 'Night' }) })).toHaveCount(badges);
  // Every row, not just the first: rows that were on screen before sunset stay mounted.
  expect((await badgedRows(page).getByRole('button', { name: /^Venue: / }).evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label'))))
    .filter(name => /In the sun until/.test(name))).toEqual([]);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('manual 8pm stays a daytime preview after sunset until Back to now', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, new Date('2026-12-18T10:34:00Z'), december);
  await showSun(page);
  await openList(page);
  await list(page).getByRole('button', { name: /^Venue: / }).first().click();
  const card = page.getByRole('dialog', { name: /details$/ });
  const slider = card.getByRole('slider', { name: 'Time of day', exact: true });
  const wind = card.getByRole('slider', { name: 'Wind hour', exact: true });
  const condition = card.locator('[data-header-condition]');
  await expect(slider).toHaveValue('21');
  await expect(condition).toHaveAttribute('data-header-condition', 'dark');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('20');
  await expect(slider).toHaveAttribute('aria-valuetext', /^8pm/);
  await expect(wind).toHaveValue('20');
  await expect(condition).not.toHaveAttribute('data-header-condition', 'dark');

  await card.getByRole('button', { name: 'Close venue details', exact: true }).first().click();
  await openList(page);
  await expect(list(page).locator('.ss-vlc-badge').filter({ hasText: 'Night' })).toHaveCount(0);
  await list(page).getByRole('button', { name: /^Venue: / }).first().click();
  await expect(slider).toHaveValue('20');
  await card.getByRole('button', { name: 'Back to now', exact: true }).click();
  await expect(slider).toHaveValue('21');
  await expect(wind).toHaveValue('21');
  await expect(condition).toHaveAttribute('data-header-condition', 'dark');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

// A feels-like of 37° and a strong northerly: the list used to stay "Sunniest first".
test('extreme heat leads with shade, not sun, and the guest can still switch it off', async ({ page, baseURL }, testInfo) => {
  const hot = structuredClone(weather);
  Object.assign(hot.current, { apparent_temperature: 37, wind_speed_10m: 40, wind_gusts_10m: 60 });
  hot.hourly.apparent_temperature = hot.hourly.time.map(() => 37);
  const errors = await boot(page, baseURL, melbourne(13), hot);
  await expect(clause(page)).toHaveText(/^very hot · \d+ with shade$/);
  await expect(clause(page).locator('img')).toHaveAttribute('src', clayIcon('thermometer'));
  await openList(page);
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Shade first');
  await expect(list(page).getByRole('button', { name: /^Venue: / }).first()).toContainText(/Shaded seating|Covered seating/);
  const shot = testInfo.outputPath('heat-list.png');
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach('Extreme heat list', { path: shot, contentType: 'image/png' });
  await list(page).getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(list(page).locator('.ss-explore-sort')).toHaveText('Sunniest first');
  expect(errors).toEqual([]);
});
