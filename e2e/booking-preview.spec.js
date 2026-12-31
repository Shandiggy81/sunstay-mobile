import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

// The demo page (src/components/BookingPreview.jsx) shows fictional listings only. Its one
// network read is the shared central Melbourne forecast, once per page load: nothing else
// may leave the browser, and dates, cards and bookings never ask for it again.
const isForecast = url => (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast')
  || (url.origin === FAKE_SUPABASE_URL && url.pathname === '/functions/v1/weather');

async function boot(page, baseURL, { path = '/?bookingPreview=1', clock = NOW, forecast = { json: weather } } = {}) {
  const errors = [];
  const external = [];
  const forecasts = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(clock);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (isForecast(url)) {
      forecasts.push(url.origin);
      // The weather function can't be reached here, so the client asks Open-Meteo itself.
      return url.origin === FAKE_SUPABASE_URL ? route.abort('blockedbyclient') : route.fulfill(forecast);
    }
    external.push(url.hostname);
    return route.abort('blockedbyclient');
  });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Find your place in the sun' })).toBeVisible();
  return { errors, external, forecasts };
}

const weatherPanel = page => page.getByRole('region', { name: /^Sun and weather for / });

test('a west-facing room keeps its reviewed solar window and daylight through confirmation', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { errors, external } = await boot(page, baseURL);
  await page.getByLabel('Check-in').fill('2027-01-21');
  await page.getByLabel('Room and orientation').selectOption('amber-roof');
  await expect(page.getByRole('article')).toHaveCount(1);
  const window = await page.locator('.ss-book-preview__compare-sun').innerText();
  const daylight = await page.getByRole('article').locator('.ss-aspect__edges strong').allInnerTexts();
  expect(daylight).toHaveLength(2);
  await page.getByRole('button', { name: 'Preview booking: Amber Roof Hotel' }).tap();
  const review = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(review).toContainText('West-facing open balcony');
  await expect(review).toContainText(window);
  await expect(review.locator('.ss-aspect__edges strong')).toHaveText(daylight);
  const snapshot = await review.locator('dl').innerText();
  await review.getByRole('button', { name: 'Confirm demo booking' }).tap();
  const done = page.getByRole('region', { name: 'Demo booking confirmed' });
  await page.getByLabel('Explore your stay').selectOption('0');
  await expect(done.locator('dl')).toHaveText(snapshot, { useInnerText: true });
  await expect(done.locator('.ss-aspect__edges strong')).toHaveText(daylight);
  await expect(done).toContainText('No reservation was made and nothing was charged.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

/** The home map screen, with the forecast from the fixture and nothing else from the network. */
async function bootHome(page, baseURL) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByText('23°', { exact: true })).toBeVisible();
  return errors;
}

const tab = (page, name) => page.getByRole('group', { name: 'Explore a category' }).getByRole('button', { name, exact: true });

test('stay demo: dates and guests, compare outdoor areas, review, then a confirmation that reserved nothing', async ({ page, baseURL }, testInfo) => {
  const { errors, external, forecasts } = await boot(page, baseURL);
  await expect(tab(page, 'Hotels')).toHaveAttribute('aria-pressed', 'true');
  const panel = weatherPanel(page);
  await page.getByLabel('Explore your stay').selectOption('0');
  await expect(panel.getByRole('status')).toContainText('Clear · 15–24°C');
  const forecastRequests = forecasts.length;
  expect(forecastRequests, 'the forecast loads with the page').toBeGreaterThan(0);
  await expect(page.getByText('Step 1 · Dates and guests')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.locator('[data-sun-hill]')).not.toHaveCount(0);
  await expect(page.locator('image[data-window-sun]')).not.toHaveCount(0);
  await expect(page.getByText('Demo listing', { exact: true })).toHaveCount(2);
  await page.getByLabel('Check-in').fill('2027-01-21');
  await page.getByLabel('Nights').selectOption('3');
  await page.getByLabel('Guests').selectOption('3');
  // The model, the forecast and typical climate each have their own labelled place.
  await expect(panel.getByRole('heading')).toHaveText('Sun and weather for Thu 21 Jan');
  await expect(panel.getByRole('definition').first()).toHaveText('From the building model, for each outdoor area below. Not a forecast.');
  await expect(panel.getByRole('status')).toContainText('Too early for a forecast');
  await expect(panel.getByRole('term').last()).toHaveText('Typical weather in January');
  // Step 2: both outdoor areas side by side, as a clear-day model, not a forecast.
  const compared = page.getByRole('list', { name: 'Outdoor areas compared, Thu 21 Jan' });
  await expect(compared.getByRole('listitem')).toHaveCount(2);
  await expect(compared.getByRole('listitem').first()).toContainText(/East-facing covered balcony\s*Sun \d{1,2}:\d\d[ap]m–\d{1,2}:\d\d[ap]m · \dh \d+m\s*Lots of sun\s*Confirmed by the hotel/);
  await expect(compared.getByRole('listitem').last()).toContainText(/West-facing open balcony\s*Sun \d{1,2}:\d\dpm–\d{1,2}:\d\dpm.*Building-side estimate/);
  // A hotel-confirmed room type and a building-side estimate never read alike, and a view is not sun.
  const firstLight = page.getByRole('article', { name: 'First Light Hotel' });
  const amberRoof = page.getByRole('article', { name: 'Amber Roof Hotel' });
  await expect(firstLight).toContainText('Illustrative inputs');
  await expect(firstLight).toContainText('Confirmed by the hotel · 7 Oct 2026');
  await expect(firstLight).toContainText('Deluxe King Balcony rooms are on the east side. Sun is still modelled.');
  await expect(firstLight).toContainText('Sunrise view from the room. A view isn’t sun on the seats');
  await expect(amberRoof).toContainText('Building-side estimate');
  await expect(amberRoof).toContainText('The hotel hasn’t confirmed which rooms are on it.');
  await expect(amberRoof).not.toContainText('Sunrise view');
  for (const card of [firstLight, amberRoof]) await expect(card).toContainText('Direct sun on the seats · clear day · Thu 21 Jan');
  await page.getByRole('button', { name: 'Preview booking: First Light Hotel' }).tap();
  const review = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(review).toContainText('Step 3 · Review');
  await expect(review).toContainText(/21 Jan.*24 Jan.*3 nights/i);
  await expect(review).toContainText('$735');
  await expect(review).toContainText('East-facing covered balcony');
  await expect(review).toContainText('Deluxe King Balcony room');
  await expect(review).toContainText('Confirmed by the hotel · 7 Oct 2026');
  await expect(review).toContainText('A model, not a forecast');
  await expect(review).toContainText(/Forecast, Thu 21 Jan\s*Too early for a forecast/);
  await expect(review).toContainText('Demo only: no payment or contact details, and nothing is sent anywhere.');
  // The same sun panel follows the stay from its card to the review and the confirmation.
  const expectSun = async region => {
    await expect(region.locator('.ss-aspect__facing')).toContainText(/Faces\s*East/);
    await expect(region.locator('.ss-aspect__edges')).toContainText('You get the sunrise');
    await expect(region.locator('.ss-aspect__edges')).toContainText(/Sunset\s*8:\d\dpm\s*Sun here until \d{1,2}:\d\d[ap]m/);
    await expect(region.locator('svg[data-sun-graph="full"]')).toBeVisible();
    await expect(region.locator('[data-condition-card="sun"]')).toContainText(/Sun rating\s*\dh \d+m\s*Lots of sun/);
    await expect(region.locator('[data-season-bars] li')).toHaveCount(4);
    await expect(region.locator('[data-season-bars] li[data-chosen]')).toContainText(/Summer\s*Your date/);
  };
  await expectSun(firstLight);
  await expectSun(review);
  await review.getByRole('button', { name: 'Confirm demo booking' }).tap();
  const done = page.getByRole('region', { name: 'Demo booking confirmed' });
  await expect(done.getByRole('status')).toHaveText('No reservation was made and nothing was charged.');
  await expect(done.getByRole('heading', { name: 'Demo booking confirmed' })).toBeFocused();
  await expectSun(done);
  await expect(done.getByRole('button', { name: 'Confirm demo booking' })).toHaveCount(0);
  // After the stay, the only way on is venue discovery: no café or bar booking, no notifications.
  await expect(done.getByRole('link')).toHaveCount(1);
  await expect(done.getByRole('link', { name: 'Explore Melbourne venues' })).toHaveAttribute('href', './');
  await expect(done.getByRole('button', { name: /book|notif|remind|alert/i })).toHaveCount(0);
  await done.getByRole('button', { name: 'Back to examples' }).tap();
  await expect(page.getByRole('heading', { name: 'Compare two hotels' })).toBeFocused();
  await tab(page, 'Short stays').tap();
  await expect(page).toHaveURL(/[?&]kind=stay$/);
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('button', { name: 'Preview booking: Garden Loft Stay' }).tap();
  const shortStay = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(shortStay).toContainText('Garden Loft Stay');
  await expect(shortStay).toContainText('Modelled · not yet confirmed by the host');
  await expect(shortStay.getByRole('heading', { name: 'Review your demo stay' })).toBeFocused();
  await expect(shortStay.getByRole('heading', { name: 'Review your demo stay' })).toBeInViewport();
  const shot = testInfo.outputPath('booking-preview.png');
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach('Short stay review at phone width', { path: shot, contentType: 'image/png' });
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(forecasts.length, 'dates, cards and the booking reuse the page’s forecast').toBe(forecastRequests);
});

test('at 320px the chosen date shows the forecast only when it is loaded, and never calls climate a forecast', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { errors, external, forecasts } = await boot(page, baseURL);
  const panel = weatherPanel(page);
  const status = panel.getByRole('status');
  await page.getByLabel('Explore your stay').selectOption('0');
  await expect(page.getByLabel('Check-in')).toHaveValue('2026-10-19');
  // A week out: a forecast exists, but the app loads only today and tomorrow.
  await page.getByLabel('Check-in').fill('2026-10-26');
  await expect(panel.getByRole('heading')).toHaveText('Sun and weather for Mon 26 Oct');
  await expect(status).toContainText('No forecast shown yet');
  await expect(status).toContainText('It shows here from the day before.');
  const forecastRequests = forecasts.length;
  await page.getByLabel('Check-in').fill('2026-10-20');
  await expect(status).toContainText('Clear · 15–24°C');
  await expect(status).toContainText('Central Melbourne, whole day. Not a balcony forecast.');
  await page.getByLabel('Check-in').fill('2026-10-19');
  await expect(status).toContainText('Clear · 15–24°C');
  await page.getByLabel('Check-in').fill('2027-01-21');
  await expect(status).toContainText('Too early for a forecast');
  await expect(status).toContainText('Check closer to the date.');
  await expect(status).not.toContainText(/%|chance|likely/);
  await expect(panel.getByRole('term').last()).toHaveText('Typical weather in January');
  const climate = panel.getByRole('link', { name: 'Melbourne monthly climate averages (Bureau of Meteorology)' });
  await expect(climate).toHaveAttribute('href', 'https://www.bom.gov.au/climate/averages/tables/cw_086338.shtml');
  await expect(climate).toHaveAttribute('target', '_blank');
  await expect(panel).toContainText('Long-term averages, not a forecast.');
  expect((await climate.boundingBox()).height, 'climate link touch target').toBeGreaterThanOrEqual(44);
  expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(forecasts.length, 'changing the date reuses the page’s forecast').toBe(forecastRequests);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('home doors open the demo on their own tab, and the address keeps the tab', async ({ page, baseURL }) => {
  const errors = await bootHome(page, baseURL);
  const doors = page.locator('.ss-home-sheet-peek').getByRole('navigation', { name: 'Stays and properties demo' });
  await expect(doors.getByRole('link', { name: 'Stays Demo booking' })).toHaveAttribute('href', '?bookingPreview=1&kind=hotel');
  await expect(doors.getByRole('link', { name: 'Properties Demo compare' })).toHaveAttribute('href', '?bookingPreview=1&kind=property');
  for (const link of await doors.getByRole('link').all()) {
    const box = await link.boundingBox();
    expect(box.height, 'door touch target').toBeGreaterThanOrEqual(44);
  }
  await doors.getByRole('link', { name: 'Properties Demo compare' }).tap();
  await expect(page.getByRole('heading', { name: 'Compare two commercial sites' })).toBeVisible();
  await expect(tab(page, 'Properties')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'Hotels').tap();
  await expect(page).toHaveURL(/\?bookingPreview=1&kind=hotel$/);
  await page.reload();
  await expect(tab(page, 'Hotels')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Compare two hotels' })).toBeVisible();
  // An unknown kind falls back to hotels rather than an empty page.
  await page.goto('/?bookingPreview=1&kind=<script>');
  await expect(tab(page, 'Hotels')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('on a short phone the doors move from the peek to the top of the venue list', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await bootHome(page, baseURL);
  await expect(page.locator('.ss-home-sheet-peek').getByRole('navigation', { name: 'Stays and properties demo' })).toBeHidden();
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const doors = page.getByRole('navigation', { name: 'Stays and properties demo' });
  await expect(doors).toHaveCount(1);
  await expect(doors.getByRole('link', { name: 'Stays Demo booking' })).toBeVisible();
  await expect(doors.getByRole('link', { name: 'Properties Demo compare' })).toBeVisible();
  for (const name of await doors.locator('strong, small').all()) {
    expect(await name.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'door text is not cut off').toBe(true);
  }
  await doors.getByRole('link', { name: 'Stays Demo booking' }).tap();
  await expect(page.getByRole('heading', { name: 'Compare two hotels' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('commercial sites compare sun, shade and wind at the proposed seats for the same hours, without booking', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // No forecast today: the page still compares the sites, and says the forecast is unavailable.
  const { errors, external } = await boot(page, baseURL, {
    path: '/?bookingPreview=1&kind=property', clock: new Date('2026-12-21T00:00:00Z'), forecast: { status: 503, json: { error: 'fixture unavailable' } },
  });
  await expect(tab(page, 'Properties')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByLabel('Trading hours')).toHaveValue('lunch');
  await page.getByLabel('Compare on').fill('2026-12-28');
  const corner = page.getByRole('article', { name: 'The Corner Lease' });
  const courtyard = page.getByRole('article', { name: 'The Courtyard Lease' });
  for (const site of [corner, courtyard]) {
    await expect(site).toContainText('Proposed seats · Lunch, 11am–3pm · Mon 28 Dec');
    await expect(site).toContainText('Illustrative inputs');
    await expect(site).toContainText('(estimate)');
    await expect(site.locator('[data-sun-graph="mini"]')).toHaveCount(2);
    await expect(site.locator('[data-facing-dial]')).toHaveCount(2);
    await expect(site.locator('[data-season-bars]')).toHaveCount(2);
  }
  await expect(corner).toContainText(/Street-side tables\s*8 seats\s*Faces west/);
  await expect(courtyard).toContainText(/Courtyard tables\s*12 seats\s*Open to the sky/);
  await expect(corner).toContainText(/Sun 1:\d\dpm–3pm/);
  await expect(corner).toContainText('Wind: Exposed (estimate)');
  await expect(corner).toContainText('Traffic: Beside the road (estimate)');
  await expect(courtyard).toContainText('Traffic: Set back from the street (estimate)');
  await expect(page.getByText(/quiet|viable|viability/i)).toHaveCount(0);
  await expect(weatherPanel(page).getByRole('status')).toContainText('Forecast unavailable');
  await expect(corner.getByRole('img', { name: /Shown hours only\.$/ })).toHaveCount(1);
  await expect(courtyard).toContainText('Sun all through these hours');
  await expect(courtyard).toContainText('Wind: Sheltered (estimate)');
  await page.getByLabel('Trading hours').selectOption('evening');
  await page.getByLabel('Compare on').fill('2027-07-15');
  await expect(corner).toContainText('Proposed seats · Evening, 5pm–9pm · Thu 15 Jul');
  await expect(corner).toContainText(/dark from 5:\d\dpm/);
  await expect(corner).toContainText(/after dark/);
  await expect(weatherPanel(page).getByRole('status')).toContainText('Too early for a forecast');
  await expect(weatherPanel(page).getByRole('term').last()).toHaveText('Typical weather in July');
  await expect(page.getByText(/This compares outdoor conditions only\. It isn’t a site, trade or noise assessment\./)).toBeVisible();
  await expect(page.getByRole('button', { name: /Preview booking|Confirm demo booking/ })).toHaveCount(0);
  await expect(page.getByText('Example only · no listing, enquiry or inspection is available.')).toHaveCount(2);
  expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('stay outlook defaults to first morning and changes every sun/weather view without changing booking dates', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { errors, external, forecasts } = await boot(page, baseURL);
  const outlook = page.getByLabel('Explore your stay');
  await expect(outlook).toHaveValue('1');
  // The page load asks twice: the weather function, then Open-Meteo as its fallback.
  await expect.poll(() => forecasts.length).toBe(2);
  const initialCount = forecasts.length;
  await page.getByLabel('Check-in').fill('2026-10-31');
  await expect(weatherPanel(page).getByRole('heading')).toHaveText('Sun and weather for Sun 1 Nov');
  await expect(weatherPanel(page).getByRole('term').last()).toHaveText('Typical weather in November');
  await expect(page.getByRole('list', { name: 'Outdoor areas compared, Sun 1 Nov' })).toBeVisible();
  await expect(page.getByRole('article').first()).toContainText('Direct sun on the seats · clear day · Sun 1 Nov');
  await outlook.selectOption('0');
  await expect(weatherPanel(page).getByRole('term').last()).toHaveText('Typical weather in October');
  await outlook.selectOption('2');
  await page.getByLabel('Nights').selectOption('1');
  await expect(outlook).toHaveValue('1');
  await expect(outlook.locator('option:checked')).toHaveText('First morning · 1 Nov');
  await expect(page.locator('.ss-book-preview__outlook')).toContainText('Departure day.');
  await expect(page.getByLabel('Check-in')).toHaveValue('2026-10-31');
  await page.getByRole('button', { name: 'Preview booking: First Light Hotel' }).tap();
  const review = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(review).toContainText(/31 Oct.*1 Nov.*1 night/i);
  await expect(review).toContainText('Clear-day sun, Sun 1 Nov');
  await expect(review).toContainText('Forecast, Sun 1 Nov');
  await outlook.selectOption('0');
  await expect(review).toContainText('Clear-day sun, Sat 31 Oct');
  await expect(review).toContainText(/31 Oct.*1 Nov.*1 night/i);
  await tab(page, 'Properties').tap();
  await expect(outlook).toHaveCount(0);
  await expect(weatherPanel(page).getByRole('heading')).toHaveText('Sun and weather for Sat 31 Oct');
  expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(forecasts.length).toBe(initialCount);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('a stay opens on tonight, with the real forecast for its first morning', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL);
  await expect(page.getByLabel('Check-in')).toHaveValue('2026-10-19');
  await expect(weatherPanel(page).getByRole('heading')).toHaveText('Sun and weather for Tue 20 Oct');
  await expect(weatherPanel(page).getByRole('status')).toContainText('Clear · 15–24°C');
  expect(errors).toEqual([]);
});

for (const width of [320, 390]) {
  test(`tables at ${width}px: a sunny table and a fireside table each book as a demo, and changing the time closes the review`, async ({ page, baseURL }, testInfo) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const { errors, external } = await boot(page, baseURL, { path: '/?bookingPreview=1&kind=table' });
    await expect(tab(page, 'Tables')).toHaveAttribute('aria-pressed', 'true');
    // 11am: brunch has started, so lunch today is next.
    await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2026-10-19');
    await expect(page.getByLabel('Time')).toHaveValue('lunch');
    await expect(page.getByLabel('Time').locator('option[value=brunch]')).toHaveAttribute('disabled');
    const garden = page.getByRole('article', { name: 'The Golden Garden' });
    const ember = page.getByRole('article', { name: 'The Ember Room' });
    await expect(garden).toContainText('Sun all through these hours');
    await expect(garden.locator('[data-sun-graph]')).toHaveCount(1);
    await expect(ember.locator('[data-sun-graph]')).toHaveCount(0);
    await expect(ember).toContainText('The fire isn’t confirmed as lit.');
    const shot = testInfo.outputPath(`tables-${width}.png`);
    await page.screenshot({ path: shot, animations: 'disabled' });
    await testInfo.attach('Tables', { path: shot, contentType: 'image/png' });

    await garden.getByRole('button', { name: 'Preview booking: The Golden Garden' }).tap();
    const review = page.getByRole('region', { name: 'Review your demo table' });
    await expect(review).toContainText(/Mon 19 Oct · Lunch, 12pm–2pm/);
    await expect(review).toContainText('Sun all through these hours');
    await page.getByLabel('Time').selectOption('dinner');
    await expect(review).toHaveCount(0);
    await expect(garden).toContainText(/dark from 7:\d\dpm/);

    await ember.getByRole('button', { name: 'Preview booking: The Ember Room' }).tap();
    await expect(review).toContainText('Inside, beside the fireplace');
    await expect(review).toContainText('Dinner, 6pm–8pm');
    await review.getByRole('button', { name: 'Confirm demo booking' }).tap();
    const done = page.getByRole('region', { name: 'Demo booking confirmed' });
    await expect(done.getByRole('heading', { name: 'Demo booking confirmed' })).toBeFocused();
    await expect(done.getByRole('status')).toHaveText('No reservation was made and nothing was charged.');
    for (const button of await page.getByRole('group', { name: 'Explore a category' }).getByRole('button').all()) {
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await button.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'tab text fits').toBe(true);
    }
    expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
}

test('late in the evening a table opens on tomorrow, not on a sitting that has gone', async ({ page, baseURL }) => {
  await boot(page, baseURL, { path: '/?bookingPreview=1&kind=table', clock: new Date('2026-10-19T09:00:00Z') });
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2026-10-20');
  await expect(page.getByLabel('Time')).toHaveValue('brunch');
});
