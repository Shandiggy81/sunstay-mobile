import { test, expect } from '@playwright/test';
import { weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

// The venue card's sun-and-wind block (src/components/OutsideToday.jsx):
// one verdict, one clay scene for the day, and a slider that moves the app's time.

// Melbourne daylight time on the fixture's day (UTC+11).
const melbourne = (hour, minute = 0) => new Date(Date.UTC(2026, 9, 18, hour + 13, minute));
// Buildings everywhere except the north (330°–30°): a short midday window.
const HORIZON = Array.from({ length: 36 }, (_, i) => (i >= 33 || i < 3 ? 0 : 75));
const VENUE = 'Wonderland Bar';
const STAY = 'Pullman Melbourne City Centre';

function forecastWith(change) {
  const copy = structuredClone(weather);
  change(copy);
  return copy;
}
// Rain all day, in every forecast hour and the current reading.
const rainy = forecastWith((w) => {
  Object.assign(w.current, { precipitation: 1.6, weather_code: 63, cloud_cover: 100 });
  for (const [key, value] of Object.entries({ precipitation_probability: 90, precipitation: 1.6, weather_code: 63, cloud_cover: 100 })) {
    w.hourly[key] = w.hourly.time.map(() => value);
  }
});
// A gale all day: 80 km/h in the open is very windy even in a beer garden.
const gale = forecastWith((w) => {
  Object.assign(w.current, { wind_speed_10m: 80, wind_gusts_10m: 110 });
  w.hourly.wind_speed_10m = w.hourly.time.map(() => 80);
  w.hourly.wind_gusts_10m = w.hourly.time.map(() => 110);
});

async function boot(page, baseURL, now, { horizon = null, forecast = weather } = {}) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    if (horizon && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/microclimate_profiles')) {
      const row = { sun_horizon_deg: horizon };
      const single = /vnd\.pgrst\.object/.test(route.request().headers().accept ?? '');
      return route.fulfill({ json: single ? row : [row] });
    }
    // Venues stay on the demo list; nothing else leaves the browser.
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByText('23°', { exact: true })).toBeVisible();
  return { errors };
}

async function openVenue(page, { defaultMode = 'Sun' } = {}) {
  const modes = page.getByRole('group', { name: 'Home sheet mode', exact: true });
  await expect(modes.getByRole('button', { name: defaultMode, exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (defaultMode !== 'Sun') await modes.getByRole('button', { name: 'Sun', exact: true }).click();
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await page.getByRole('combobox', { name: 'Search venues', exact: true }).fill(VENUE);
  await page.getByRole('combobox', { name: 'Search venues', exact: true }).press('Enter');
  await page.locator('.ss-mobile-sheet').getByRole('button', { name: /^Venue: / }).filter({ hasText: VENUE }).first().tap();
  await expect(page.getByRole('heading', { level: 2, name: VENUE, exact: true })).toBeVisible();
  return page.getByRole('article', { name: VENUE });
}

async function positionInVenueCard(locator, fraction) {
  await locator.evaluate((element, position) => {
    const scroller = element.closest('[data-venue-card-scroller]');
    const rect = element.getBoundingClientRect();
    const center = rect.top - scroller.getBoundingClientRect().top + scroller.scrollTop + rect.height / 2;
    // Scroll only the card content so its surrounding dialog stays in place.
    scroller.scrollTo({ top: center - scroller.clientHeight * position, behavior: 'instant' });
  }, fraction);
}

/** Text under 12px and touch targets under 44px inside one block of the card. */
function phoneReport(block) {
  return block.evaluate((element) => {
    const hasOwnText = el => [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
    return {
      smallText: [...element.querySelectorAll('*')].filter(el => hasOwnText(el) && parseFloat(getComputedStyle(el).fontSize) < 12).map(el => el.textContent.trim().slice(0, 30)),
      smallTargets: [...element.querySelectorAll('button, input')].map((el) => { const r = el.getBoundingClientRect(); return { name: el.textContent.trim().slice(0, 20) || el.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter(target => target.w < 44 || target.h < 44),
    };
  });
}

/** The wind slider's hour labels stay inside its panel, the first and last included. */
async function expectWindTicksInside(card) {
  const overhang = await card.locator('[data-wind-ticks] span').evaluateAll(spans => spans.map((span) => {
    const chart = span.closest('.ss-wind-today__panel').getBoundingClientRect();
    const label = span.getBoundingClientRect();
    return { label: span.textContent, left: Math.round(chart.left - label.left), right: Math.round(label.right - chart.right) };
  }).filter(tick => tick.left > 0 || tick.right > 0));
  expect(overhang, 'hour labels past the wind panel’s edge').toEqual([]);
}

/** Check text size, touch targets, and that the scene and the wind section fit on the phone. */
async function expectPhoneReady(page, card) {
  for (const selector of ['[data-outside-today]', '[data-wind-today]']) {
    // One of each per card: the scene once, and the wind told once.
    await expect(card.locator(selector)).toHaveCount(1);
    const report = await phoneReport(card.locator(selector));
    expect(report.smallText, `${selector}: text under 12px`).toEqual([]);
    expect(report.smallTargets, `${selector}: touch targets under 44px`).toEqual([]);
  }
  await expectWindTicksInside(card);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  // The time pill and the title under the scene stay inside the card.
  for (const selector of ['[data-scene-pill]', '[data-scene-title]']) {
    const item = card.locator(selector);
    await positionInVenueCard(item, 0.5);
    await expect(item).toBeInViewport({ ratio: 0.99 });
    const [cardBox, itemBox] = await Promise.all([card.boundingBox(), item.boundingBox()]);
    expect(itemBox.x, `${selector} starts inside the card`).toBeGreaterThanOrEqual(cardBox.x);
    expect(itemBox.x + itemBox.width, `${selector} ends inside the card`).toBeLessThanOrEqual(cardBox.x + cardBox.width);
  }
}

async function attachSceneScreenshot(page, card, testInfo, weatherLabel) {
  // Wait for the venue card to finish sliding up and fading in.
  await expect(card).toHaveCSS('transform', 'none');
  await expect(card.locator('xpath=..')).toHaveCSS('opacity', '1');
  const scene = card.locator('[data-clay-scene]');
  await positionInVenueCard(scene, 0.33);
  await expect(scene).toBeInViewport({ ratio: 0.99 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const shot = testInfo.outputPath(`outside-today-${weatherLabel}-390.png`);
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach(`${VENUE}, ${weatherLabel}, 390×844`, { path: shot, contentType: 'image/png' });
}

test('one verdict for sun and wind, and the slider moves the whole card at 390×844', async ({ page, baseURL }, testInfo) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  const verdict = card.locator('[data-outside-verdict]');
  const slider = card.getByRole('slider', { name: 'Time of day', exact: true });

  // Now: the headline, the to-the-minute title and the wind row agree.
  await expect(verdict).toHaveText(/^Right now\s*Sunny/);
  await expect(card.locator('[data-scene-title]')).toHaveText(/^In the sun until 7:\d{2}pm$/);
  const windWord = (await card.getByLabel('Weather now').locator('dd').first().innerText()).trim();
  expect(windWord).toMatch(/^(Calm|Light wind|Breezy|Windy|Very windy)$/);
  // No sun score: the header that slides in on scroll repeats the title's condition, word for word.
  const headerCondition = card.locator('[data-header-condition]');
  await expect(headerCondition).toHaveAttribute('data-header-condition', 'sun');
  await expect(headerCondition).toHaveText(await card.locator('[data-scene-title]').innerText());
  await expect(card.getByText(/sun score|out of 100/i)).toHaveCount(0);
  await expect(card.locator('[data-scene-sentence]')).toHaveText(/Feels \d+°C /);
  await expect(slider).toHaveAttribute('aria-valuetext', /^Now: Sunny/);
  await expect(slider).toHaveValue('11');
  await expect(card.getByRole('button', { name: 'Back to now', exact: true })).toBeDisabled();
  // The clay scene is the day's picture on the card; its heading is for screen readers.
  await expect(card.getByRole('heading', { name: 'Today’s sun' })).toHaveCount(0);
  await expect(card.getByRole('heading', { name: 'Today outside', exact: true })).toBeAttached();
  await expect(card.locator('[data-clay-scene]')).toHaveAttribute('data-scene-state', 'sun');
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  await expect(card.locator('[data-scene-icon="sun"]').first()).toBeVisible();
  await expect(card.locator('[data-scene-gold]').first()).toBeAttached();
  // The wind section: its sentence uses the wind tile's word, and the day is told in tiles, not bars.
  const wind = card.locator('[data-wind-today]');
  await expect(wind.locator('[data-wind-today-line]')).toHaveText(new RegExp(`^${windWord} here now\\.`));
  await expect(wind.locator('[data-wind-parts] li')).toHaveText([/^Morning/, /^Afternoon .+ up to \d+ km\/h$/, /^Evening/]);
  await expect(wind.locator('[data-wind-shelter-line]')).toHaveText(/km\/h here/);
  await expect(card.locator('[data-outside-today] svg[data-sun-graph="full"]')).toBeVisible();
  await expect(card.locator('[data-sun-legend]')).toContainText('sun');
  await expectPhoneReady(page, card);
  await attachSceneScreenshot(page, card, testInfo, 'clear');

  // Another hour: the headline, the weather row and the score follow the slider.
  await slider.fill('16');
  await expect(verdict).toHaveText(/^At 4pm\s*Sunny/);
  await expect(slider).toHaveAttribute('aria-valuetext', /^4pm: Sunny/);
  await expect(card.getByLabel('Weather at 4pm')).toBeVisible();
  await expect(card.getByLabel('Weather at 4pm').getByText('Rain at 4pm', { exact: true })).toBeVisible();
  await expect(card.locator('[data-scene-pill]')).toHaveText('4pm');
  // The scene's title and sentence replace the old sun line. The title gives the
  // sun's end to the minute, so the sentence doesn't add a whole-hour "Full sun until 8pm".
  await expect(card.getByLabel('Current venue conditions')).toHaveCount(0);
  await expect(card.locator('[data-scene-title]')).toHaveText(/^In the sun until 7:\d{2}pm$/);
  await expect(card.locator('[data-scene-sentence]')).toHaveText(/^Feels \d+°C /);

  // The wind section leads with one best time; its slider moves the card, and "Back to now" returns.
  await expect(wind.locator('[data-wind-best] strong')).toHaveText(/^(Now|\d{1,2}[ap]m) – \d{1,2}pm$/);
  await expect(wind.locator('[data-wind-fact="feels"]')).toHaveText(/^Feels like\s*\d+(–\d+)?°C$/);
  await wind.getByRole('slider', { name: 'Wind hour', exact: true }).fill('17');
  await expect(verdict).toHaveText(/^At 5pm/);
  await card.getByRole('button', { name: 'Back to now', exact: true }).click();
  await expect(verdict).toHaveText(/^Right now/);
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  await expect(card.locator('[data-scene-title]')).toHaveText(/^In the sun until/);
  await expect(slider).toHaveValue('11');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('the first screen shows the name, the verdict and today at a glance at 390×844', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await expect(page.getByRole('heading', { level: 2, name: VENUE, exact: true })).toBeInViewport();
  await expect(card.locator('[data-outside-verdict]')).toBeInViewport();
  await expect(card.locator('[data-venue-glance]')).toBeInViewport({ ratio: 1 });
  await expect(card.locator('[data-glance="sun"]')).toContainText(/Sun now\s*Until 7:\d{2}pm/);
  await expect(card.locator('[data-glance="best"]')).toContainText('Best weather outside');
  await expect(card.locator('[data-tonight-feel]')).toBeInViewport({ ratio: 1 });
  await expect(card.locator('[data-clay-scene]')).toBeInViewport();
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('the scene’s text alternative says what the title says', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  const scene = card.getByRole('img', { name: /now: in the sun until 7:\d{2}pm\./ });
  await expect(scene).toBeVisible();
  const title = (await card.locator('[data-scene-title]').innerText()).trim();
  const label = await scene.getAttribute('aria-label');
  expect(label.match(/until (7:\d{2}pm)\./)[1]).toBe(title.match(/until (7:\d{2}pm)$/)[1]);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('the verdict says rain when the sun line does', async ({ page, baseURL }, testInfo) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast: rainy });
  const card = await openVenue(page);
  await expect(card.locator('[data-scene-title]')).toHaveText('Raining');
  await expect(card.locator('[data-outside-verdict]')).toHaveAttribute('data-outside-verdict', 'rain');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*(Rain|Wet)/);
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  await expect(card.locator('[data-clay-scene]')).toHaveAttribute('data-scene-state', 'rain');
  await expect(card.locator('[data-scene-icon="rain"]').first()).toBeVisible();
  await expect(card.locator('[data-scene-icon="sun"]')).toHaveCount(0);
  await expect(card.locator('[data-scene-gold]')).toHaveCount(0);
  // No hour of this day is a good time to sit outside.
  await expect(card.locator('[data-wind-today] [data-wind-times-empty]')).toBeVisible();
  await expect(card.locator('[data-wind-today] [data-wind-best]')).toHaveCount(0);
  await attachSceneScreenshot(page, card, testInfo, 'rain');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test.describe('the scene at 320×568', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the morning rain-likely title fits inside the venue card', async ({ page, baseURL }) => {
    const forecast = structuredClone(rainy);
    Object.assign(forecast.current, { time: '2026-10-19T07:00', precipitation: 0, weather_code: 3 });
    const { errors } = await boot(page, baseURL, melbourne(7), { forecast });
    const card = await openVenue(page);
    await expect(card.locator('[data-scene-title]')).toHaveText('Rain likely');
    await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
    await expectPhoneReady(page, card);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
});

// Its own test: the app caches weather for the session, so one page cannot see two forecasts.
test('a gale reads as sunny but windy, with no good time to sit outside', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast: gale });
  const card = await openVenue(page);
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*Sunny but windy$/);
  // The wind has its own row and section; the header's condition stays the sun's.
  await expect(card.locator('[data-header-condition]')).toHaveAttribute('data-header-condition', 'sun');
  await expect(card.getByLabel('Weather now').locator('dd').first()).toHaveText(/^(Windy|Very windy)$/);
  const section = card.locator('[data-wind-today]');
  await expect(section.locator('[data-wind-times-empty]')).toBeVisible();
  await expect(section.locator('[data-wind-best]')).toHaveCount(0);
  // The strong-wind advice comes with the day's wind sentence.
  await expect(section.locator('[data-wind-today-line]')).toHaveText(/Hold on to hats and menus|Too gusty to sit outside comfortably/);
  await card.getByRole('button', { name: 'UV, air quality and wind comfort' }).click();
  await expect(card.getByRole('region', { name: 'Wind & comfort' })).toBeVisible();
  await expect(card.locator('.ss-wind__best')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('missing wind keeps the sunny scene and omits unsupported comfort advice', async ({ page, baseURL }, testInfo) => {
  const forecast = forecastWith(w => {
    for (const key of ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m']) {
      w.current[key] = null;
      w.hourly[key] = w.hourly.time.map(() => null);
    }
  });
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast });
  const card = await openVenue(page);

  await expect(card.locator('[data-scene-title]')).toHaveText(/^In the sun until/);
  await expect(card.getByLabel('Weather now').locator('dd').first()).toHaveText('Unavailable');
  await expect(card.locator('[data-clay-scene]')).toHaveAttribute('data-scene-state', 'sun');
  // The wind section says so once, with no chart and no good times to judge.
  const section = card.locator('[data-wind-today]');
  await expect(section.locator('[data-wind-today-line]')).toHaveText('Wind forecast unavailable here now.');
  await expect(section.locator('[data-wind-parts], [data-wind-times]')).toHaveCount(0);
  await expect(card.locator('[data-outside-verdict]')).toHaveCount(0);
  await attachSceneScreenshot(page, card, testInfo, 'wind-unavailable');

  await card.getByRole('button', { name: 'UV, air quality and wind comfort' }).click();
  const wind = card.getByRole('region', { name: 'Wind & comfort' });
  await expect(wind).toBeVisible();
  await expect(wind.locator('.ss-wind__best')).toHaveCount(0);
  await expect(wind.getByText(/Ideal for sitting outside/)).toHaveCount(0);
  await expect(wind.getByText('Wind forecast unavailable here now.')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('after dark the verdict says so and offers no times; building shade shows in the scene', async ({ page, baseURL }) => {
  let { errors } = await boot(page, baseURL, melbourne(21));
  let card = await openVenue(page, { defaultMode: 'After Dark' });
  await expect(card.locator('[data-scene-title]')).toHaveText('After dark');
  await expect(card.locator('[data-clay-scene]')).toHaveAttribute('data-scene-state', 'dark');
  await expect(card.locator('[data-clay-scene]')).toHaveAttribute('data-scene-phase', 'night');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*After dark/);
  const wind = card.locator('[data-wind-today]');
  await expect(wind.locator('[data-wind-times-empty]')).toBeVisible();
  await expect(wind.locator('[data-wind-best]')).toHaveCount(0);
  // No hour after dark is offered, and one part of the day left isn't worth a tile.
  await expect(wind.locator('[data-wind-also], [data-wind-parts]')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);

  // With a stored horizon the scene shows the buildings' shade, beside the sun
  // moments (titled Beer Garden Sun: the venue's own label is "Beer Garden").
  await page.unroute('**/*');
  ({ errors } = await boot(page, baseURL, melbourne(11), { horizon: HORIZON }));
  card = await openVenue(page);
  const moments = card.getByRole('region', { name: 'Beer Garden Sun', exact: true });
  await expect(moments.getByRole('list', { name: 'Sun moments' })).toBeVisible();
  await expect(moments.locator('svg[data-sun-graph]')).toHaveCount(0);
  // One short answer a moment, with no list of times or time zone to work through.
  await expect(moments.locator('.ss-venue-moment-answer')).toHaveText(Array(4).fill(
    /^(Some sun|(Sun|Some sun) (throughout|on and off|from \d{1,2}(:\d{2})?[ap]m|until \d{1,2}(:\d{2})?[ap]m|\d.*[ap]m)|Shade|Cloud forecast|Rain forecast)$/));
  await expect(card.locator('[data-scene-clear]').first()).toBeAttached();
  await expect(card.locator('[data-scene-key] [data-key-row="daylight"]')).toBeVisible();
  // The verdict for now and the scene read the same hour state.
  const sceneState = await card.locator('[data-clay-scene]').getAttribute('data-scene-state');
  await expect(card.locator('[data-outside-verdict]')).toHaveAttribute('data-outside-verdict', sceneState);
  await expectPhoneReady(page, card);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

async function openStay(page) {
  const list = page.locator('.ss-mobile-sheet');
  await list.getByRole('button', { name: 'Stays', exact: true }).tap();
  const search = page.getByRole('combobox', { name: 'Search venues', exact: true });
  await search.fill(STAY);
  await search.press('Enter');
  await list.getByRole('button', { name: /^Venue: / }).filter({ hasText: STAY }).first().tap();
  const card = page.getByRole('article', { name: STAY, exact: true });
  await expect(card.locator('[data-stay-building-sun]')).toBeVisible();
  return card;
}

async function expectStayPhoneReady(page, card) {
  const measurements = await card.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const smallText = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!range.getClientRects().length) continue;
      const fontSize = parseFloat(getComputedStyle(node.parentElement).fontSize);
      if (fontSize < 12) smallText.push({ text: node.textContent.trim(), fontSize });
    }
    return { width: element.scrollWidth, smallText };
  });
  expect(measurements.smallText, 'Rendered stay card text must be at least 12px').toEqual([]);
  expect(measurements.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

async function attachStayPlanScreenshot(page, card, testInfo, weatherLabel) {
  await expect(card).toHaveCSS('transform', 'none');
  await expect(card.locator('xpath=..')).toHaveCSS('opacity', '1');
  const building = card.locator('[data-building-sun]');
  await positionInVenueCard(building, 0.41);
  await expect(building).toBeInViewport({ ratio: 0.99 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const shot = testInfo.outputPath(`stay-plan-${weatherLabel}-390.png`);
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach(`${STAY} overhead plan, ${weatherLabel}, 390×844`, { path: shot, contentType: 'image/png' });
}

test('list rows carry the strip in miniature, and a stay shows the building and its sides', async ({ page, baseURL }, testInfo) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const rows = page.locator('.ss-mobile-sheet').getByRole('button', { name: /^Venue: / });
  await expect(rows.first()).toBeVisible();
  // Decoration only: the row's label already says the sun and the wind.
  const strip = page.locator('.ss-mobile-sheet .ss-venue-list-card').first().locator('[data-row-outside]');
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('aria-hidden', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const card = await openStay(page);
  const building = card.locator('[data-stay-building-sun]');
  const sideRows = building.locator('[data-building-side]');
  await expect(sideRows).toHaveCount(4);
  const plan = building.getByRole('img', { name: /^Building from above at 11am/ });
  await expect(plan).toBeVisible();
  await expect(sideRows.filter({ hasText: 'East side' })).toHaveAttribute('data-lit', 'true');
  await expect(building.locator('.ss-building-sun__time-pill')).toHaveText('Now');
  await expect(building.getByText(/Going by the way each side faces/)).toBeVisible();
  await expectStayPhoneReady(page, card);
  await attachStayPlanScreenshot(page, card, testInfo, 'clear');
  await building.getByRole('slider', { name: 'Time of day' }).fill('14');
  await expect(building.getByRole('img', { name: /^Building from above at 2pm/ })).toBeVisible();
  await expect(sideRows.filter({ hasText: 'West side' })).toHaveAttribute('data-lit', 'true');
  await expect(sideRows.filter({ hasText: 'East side' })).not.toHaveAttribute('data-lit', 'true');
  await building.getByRole('slider', { name: 'Time of day' }).fill('11');
  await expect(building.locator('.ss-building-sun__time-pill')).toHaveText('11am');
  await building.getByRole('button', { name: 'Back to now', exact: true }).click();
  await expect(building.locator('.ss-building-sun__time-pill')).toHaveText('Now');
  // Only the sunniest side is open in full until the guest asks for the rest.
  const more = card.getByRole('button', { name: /^Show all 4 sides in full$/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  expect((await more.boundingBox()).height, 'a full-size tap target').toBeGreaterThanOrEqual(44);
  const sideCards = card.locator('section.ss-venue-stay h4');
  await expect(sideCards).toHaveCount(1);
  await more.click();
  await expect(sideCards).toHaveCount(4);
  await expect(card.getByRole('button', { name: 'Show the sunniest only', exact: true })).toHaveAttribute('aria-expanded', 'true');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test("a stay's card leads with its sides' own sun time and gives no sun score", async ({ page, baseURL }, testInfo) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const card = await openStay(page);
  const top = card.locator('.ss-venue-sun-block');
  const reading = card.locator('[data-stay-building-sun] .ss-building-sun__reading');
  // The headline is the building picture's, word for word, and so is every time under it.
  await expect(reading.locator('strong')).toHaveText(/^Sun on the .*east side/);
  await expect(top.locator('.ss-venue-sun-now dd')).toHaveText(await reading.locator('strong').innerText());
  const times = (await top.locator('.ss-venue-sun-sentence').innerText()).match(/\d{1,2}:\d{2}[ap]m/g);
  expect(times?.length).toBeGreaterThan(0);
  for (const time of times) await expect(reading).toContainText(time);
  // Nothing from the open sky over the map point: it is in the sun long after the last side.
  await expect(card.getByText(/Sunny now|of direct sun left today/)).toHaveCount(0);
  // The open-sky condition describes that one point, not the rooms: no condition chip in the header
  // that slides in, and no sun score anywhere.
  await expect(card.locator('[aria-label^="Sun score"]')).toHaveCount(0);
  await expect(card.getByText(/^Sun score/)).toHaveCount(0);
  await expect(card.locator('[data-header-condition]')).toHaveCount(0);
  await expectStayPhoneReady(page, card);
  await expect(card).toHaveCSS('transform', 'none');
  await expect(card.locator('xpath=..')).toHaveCSS('opacity', '1');
  // Opened from the Stays list, the card starts at the matched side.
  await card.locator('[data-venue-card-scroller]').evaluate(scroller => scroller.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(top).toBeInViewport();
  const shot = testInfo.outputPath('stay-top-390.png');
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach(`${STAY}, top of the card at 390×844`, { path: shot, contentType: 'image/png' });
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

for (const [when, now, forecast, headline, line] of [
  ['in the rain', melbourne(11), rainy, 'Raining', 'Raining right now. No more direct sun is forecast today.'],
  ['before sunrise', melbourne(5), weather, /^Sun up 6:\d{2}am$/, /^Next sun on the .*side from \d{1,2}:\d{2}am\.$/],
  ['after sunset', melbourne(21), weather, 'Sun has set', 'The sun has set for today.'],
]) {
  test(`a stay's card ${when}: the sky makes the headline, with no open-sky times or score`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, now, { forecast });
    const modes = page.getByRole('group', { name: 'Home sheet mode', exact: true });
    await modes.getByRole('button', { name: 'Sun', exact: true }).click();
    await page.getByRole('button', { name: /Show venue list$/ }).click();
    const card = await openStay(page);
    const top = card.locator('.ss-venue-sun-block');
    await expect(top.locator('.ss-venue-sun-now dd')).toHaveText(headline);
    await expect(top.locator('.ss-venue-sun-sentence')).toHaveText(line);
    await expect(card.locator('[data-header-condition]')).toHaveCount(0);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
}

test('the stay plan shows clear-sky sun in the rain', async ({ page, baseURL }, testInfo) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast: rainy });
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const card = await openStay(page);
  const building = card.locator('[data-stay-building-sun]');
  await expect(building.locator('.ss-building-sun__time-pill')).toHaveText('Now · raining');
  await expect(building.locator('[data-building-sun]')).toHaveAttribute('data-sky', 'pale');
  await expect(building.getByText('Clear-sky sun at this time').first()).toBeVisible();
  await attachStayPlanScreenshot(page, card, testInfo, 'rain');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test.describe('stay plan at 320×568', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('stay card text is readable and the layout fits', async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(11));
    await page.getByRole('button', { name: /Show venue list$/ }).click();
    const card = await openStay(page);
    await expect(card.locator('[data-building-side]')).toHaveCount(4);
    await expectStayPhoneReady(page, card);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
  test('a stay shows the wind section in More weather detail, and it fits', async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(11));
    await page.getByRole('button', { name: /Show venue list$/ }).click();
    const card = await openStay(page);
    // Stays show their rooms' sun instead of the scene; the wind section still runs on the card's day.
    await expect(card.locator('[data-outside-today]')).toHaveCount(0);
    await expect(card.locator('[data-clay-scene]')).toHaveCount(0);
    await card.getByRole('button', { name: 'UV, air quality and wind comfort', exact: true }).click();
    const wind = card.locator('[data-wind-today]');
    await expect(wind).toBeVisible();
    // No sun graph on a stay: its rooms' sun is on the overhead plan.
    await expect(card.locator('[data-outside-today]')).toHaveCount(0);
    await expect(wind.locator('[data-wind-when]')).toHaveText('Now · 11am');
    const windHour = wind.getByRole('slider', { name: 'Wind hour', exact: true });
    await expect(windHour).toHaveValue('11');
    await windHour.fill('15');
    await expect(wind.locator('[data-wind-when]')).toHaveText('3pm');
    await expect(windHour).toHaveAttribute('aria-valuetext', /^3pm: \d+ km\/h here/);
    await expect(card.getByRole('slider', { name: 'Time of day', exact: true })).toHaveValue('15');
    await expect(card.locator('[data-building-sun]')).toHaveAccessibleName(/^Building from above at 3pm/);
    await expectStayPhoneReady(page, card);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
});

test('Espy shows its outdoor weather before opening but starts visit advice at noon', async ({ page, baseURL }) => {
  const clear = forecastWith(w => {
    Object.assign(w.current, { precipitation: 0, weather_code: 0, cloud_cover: 0, wind_speed_10m: 4, wind_gusts_10m: 6 });
    for (const [key, value] of Object.entries({
      precipitation_probability: 0, precipitation: 0, weather_code: 0, cloud_cover: 0,
      wind_speed_10m: 4, wind_gusts_10m: 6,
    })) w.hourly[key] = w.hourly.time.map(() => value);
  });
  const { errors } = await boot(page, baseURL, melbourne(10, 55), {
    horizon: Array(36).fill(0), forecast: clear,
  });
  await page.goto('/?venue=dv-21');
  const card = page.getByRole('article', { name: 'The Espy', exact: true });
  await expect(card.locator('[data-clay-scene]')).toBeVisible();
  await expect(card.locator('[data-wind-best] strong')).toHaveText(/^12pm – /);
  await expect(card.locator('[data-wind-times]').getByText(/\bNow\b/)).toHaveCount(0);
  await expect(card.getByText(/Best for.*morning/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('strong gusts: the wind warning and the best time never disagree', async ({ page, baseURL }) => {
  // Steady wind stays comfortable; only the gusts are strong, until 3pm.
  const gusty = forecastWith(w => {
    Object.assign(w.current, { wind_speed_10m: 21, wind_gusts_10m: 40 });
    w.hourly.wind_speed_10m.fill(21);
    w.hourly.wind_gusts_10m = w.hourly.time.map(stamp => (Number(stamp.slice(11, 13)) < 15 ? 40 : 24));
  });
  const { errors } = await boot(page, baseURL, melbourne(11), { horizon: Array(36).fill(0), forecast: gusty });
  await page.goto('/?venue=dv-11');
  const card = page.getByRole('article', { name: 'Good Heavens Rooftop', exact: true });
  await expect(card.locator('[data-wind-today-line]')).toContainText('Sheltered or indoor tables are the better pick.');
  await expect(card.locator('[data-wind-best] strong')).toHaveText(/^3pm – /);
  await expect(card.locator('[data-glance="best"]')).toContainText('3pm – ');
  expect(errors).toEqual([]);
});

function heatForecast(isHot) {
  return forecastWith(w => {
    Object.assign(w.current, { wind_speed_10m: 4, wind_gusts_10m: 6 });
    w.hourly.wind_speed_10m.fill(4);
    w.hourly.wind_gusts_10m.fill(6);
    w.hourly.temperature_2m = w.hourly.time.map(stamp => isHot(Number(stamp.slice(11, 13))) ? 39 : 23);
    w.hourly.apparent_temperature = [...w.hourly.temperature_2m];
  });
}

for (const [scenario, isHot] of [
  ['hot throughout the open daytime hours', hour => hour >= 12],
  ['one hot hour between cooler ones', hour => hour === 14],
]) {
  test(`Espy heat advice: ${scenario}`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(10, 55), {
      horizon: Array(36).fill(0), forecast: heatForecast(isHot),
    });
    await page.goto('/?venue=dv-21');
    const card = page.getByRole('article', { name: 'The Espy', exact: true });
    const times = card.locator('[data-wind-times]');
    await expect(times).toBeVisible();
    await expect(times.getByText(/\bNow\b|11am/)).toHaveCount(0);
    await expect(card.locator('[data-clay-scene]')).toBeVisible();
    await expect(card.locator('[data-wind-parts]')).toBeVisible();
    await card.getByRole('slider', { name: 'Wind hour', exact: true }).fill('14');
    await expect(card.getByRole('slider', { name: 'Time of day', exact: true })).toHaveValue('14');
    await expect(card.locator('[data-wind-readout]')).toContainText(/feels like (?:3[4-9]|[45]\d)°/i);
    if (scenario.startsWith('hot throughout')) {
      await expect(times.locator('[data-wind-best]')).toHaveCount(0);
      await expect(times.locator('[data-wind-times-empty]')).toContainText(/extreme heat/i);
      await expect(times.locator('[data-wind-also]')).toHaveCount(0);
      await expect(card.locator('[data-cafe-best-for]')).toHaveCount(0);
    } else {
      await expect(times.locator('[data-wind-also]')).toHaveText('Also good: 12pm – 2pm');
      await expect(times.locator('[data-wind-best] strong')).toHaveText(/^3pm – /);
    }
    expect(errors).toEqual([]);
  });
}

test.describe('Espy heat advice at 320×568', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the extreme-heat message fits the card at full size', async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(10, 55), {
      horizon: Array(36).fill(0), forecast: heatForecast(hour => hour >= 12),
    });
    await page.goto('/?venue=dv-21');
    const card = page.getByRole('article', { name: 'The Espy', exact: true });
    const empty = card.locator('[data-wind-times-empty]');
    await expect(empty).toHaveText(/^Too hot to suggest a time in the sun today\. Extreme heat/);
    await positionInVenueCard(empty, 0.5);
    await expect(empty).toBeInViewport({ ratio: 0.99 });
    const [cardBox, box] = await Promise.all([card.boundingBox(), empty.boundingBox()]);
    expect(box.x, 'message starts inside the card').toBeGreaterThanOrEqual(cardBox.x);
    expect(box.x + box.width, 'message ends inside the card').toBeLessThanOrEqual(cardBox.x + cardBox.width);
    // Wrapped in full: no ellipsis or clipped lines.
    expect(await empty.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    await expectPhoneReady(page, card);
    expect(errors).toEqual([]);
  });

});

// Buildings everywhere except the east (60°–120°): morning sun only.
const MORNING_HORIZON = Array.from({ length: 36 }, (_, i) => (i >= 6 && i < 12 ? 0 : 75));

// A venue without trading hours keeps describing its own sun when the afternoon is hot;
// only the Espy's visit advice leaves hot hours out of Best for.
for (const [scenario, isHot] of [['a mild day', () => false], ['a hot afternoon', hour => hour >= 12]]) {
  test(`a beer garden keeps its Best for on ${scenario}`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(10, 55), {
      horizon: MORNING_HORIZON, forecast: heatForecast(isHot),
    });
    const card = await openVenue(page);
    await expect(card.locator('[data-cafe-best-for]')).toHaveText(/^Best for morning sun/);
    expect(errors).toEqual([]);
  });
}
