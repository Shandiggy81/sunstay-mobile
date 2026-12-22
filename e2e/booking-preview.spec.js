import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// The demo page (src/components/BookingPreview.jsx) shows fictional listings only:
// nothing it does may leave the browser.
async function boot(page, baseURL, path = '/?bookingPreview=1') {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-21T00:00:00Z'));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === baseURL) return route.continue();
    external.push(new URL(route.request().url()).hostname);
    return route.abort('blockedbyclient');
  });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Find your place in the sun' })).toBeVisible();
  return { errors, external };
}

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
  const { errors, external } = await boot(page, baseURL);
  await expect(tab(page, 'Hotels')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Step 1 · Dates and guests')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.locator('[data-sun-hill]')).not.toHaveCount(0);
  await expect(page.locator('image[data-window-sun]')).not.toHaveCount(0);
  await expect(page.getByText('Demo listing', { exact: true })).toHaveCount(2);
  await page.getByLabel('Check-in').fill('2027-01-21');
  await page.getByLabel('Nights').selectOption('3');
  await page.getByLabel('Guests').selectOption('3');
  // Step 2: both outdoor areas side by side, as a clear-day model, not a forecast.
  const compared = page.getByRole('list', { name: 'Outdoor areas compared, Thu 21 Jan' });
  await expect(compared.getByRole('listitem')).toHaveCount(2);
  await expect(compared.getByRole('listitem').first()).toContainText(/East-facing covered balcony\s*Sun \d{1,2}:\d\d[ap]m–\d{1,2}:\d\d[ap]m · \dh \d+m/);
  await expect(compared.getByRole('listitem').last()).toContainText(/West-facing open balcony\s*Sun \d{1,2}:\d\dpm–\d{1,2}:\d\dpm/);
  await expect(page.getByText(/^Clear-day sun on Thu 21 Jan from the building model\. It isn’t a weather forecast\.$/)).toBeVisible();
  await expect(page.getByRole('article', { name: 'First Light Hotel' })).toContainText('Illustrative inputs');
  await page.getByRole('button', { name: 'Preview booking: First Light Hotel' }).tap();
  const review = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(review).toContainText('Step 3 · Review');
  await expect(review).toContainText(/21 Jan.*24 Jan.*3 nights/i);
  await expect(review).toContainText('$735');
  await expect(review).toContainText('East-facing covered balcony');
  await expect(review).toContainText('A model, not a forecast');
  await expect(review).toContainText('Demo only: no payment or contact details, and nothing is sent anywhere.');
  await review.getByRole('button', { name: 'Confirm demo booking' }).tap();
  const done = page.getByRole('region', { name: 'Demo booking confirmed' });
  await expect(done.getByRole('status')).toHaveText('No reservation was made and nothing was charged.');
  await expect(done.getByRole('heading')).toBeFocused();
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
  await expect(shortStay.getByRole('heading')).toBeFocused();
  await expect(shortStay.getByRole('heading')).toBeInViewport();
  const shot = testInfo.outputPath('booking-preview.png');
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach('Short stay review at phone width', { path: shot, contentType: 'image/png' });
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
  const { errors, external } = await boot(page, baseURL, '/?bookingPreview=1&kind=property');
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
  }
  await expect(corner).toContainText(/Street-side tables\s*8 seats/);
  await expect(corner).toContainText(/Sun 1:\d\dpm–3pm/);
  await expect(corner).toContainText('Wind: Exposed (estimate)');
  await expect(corner.getByRole('img', { name: /Shown hours only\.$/ })).toHaveCount(1);
  await expect(courtyard).toContainText('Sun all through these hours');
  await expect(courtyard).toContainText('Wind: Sheltered (estimate)');
  await page.getByLabel('Trading hours').selectOption('evening');
  await page.getByLabel('Compare on').fill('2027-07-15');
  await expect(corner).toContainText('Proposed seats · Evening, 5pm–9pm · Thu 15 Jul');
  await expect(corner).toContainText(/dark from 5:\d\dpm/);
  await expect(corner).toContainText(/after dark/);
  await expect(page.getByText(/This compares outdoor conditions only\. It isn’t a site, trade or noise assessment\./)).toBeVisible();
  await expect(page.getByRole('button', { name: /Preview booking|Confirm demo booking/ })).toHaveCount(0);
  await expect(page.getByText('Example only · no listing, enquiry or inspection is available.')).toHaveCount(2);
  expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
