import { test, expect } from '@playwright/test';

async function boot(page, baseURL) {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-21T00:00:00Z'));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === baseURL) return route.continue();
    external.push(new URL(route.request().url()).hostname);
    return route.abort('blockedbyclient');
  });
  await page.goto('/?bookingPreview=1');
  await expect(page.getByRole('heading', { name: 'Find your place in the sun' })).toBeVisible();
  return { errors, external };
}

test('hotel and short-stay preview reserve nothing and use the clay sun graph', async ({ page, baseURL }, testInfo) => {
  const { errors, external } = await boot(page, baseURL);
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.locator('[data-sun-hill]')).not.toHaveCount(0);
  await expect(page.locator('image[data-window-sun]')).not.toHaveCount(0);
  await expect(page.getByText('Demo listing', { exact: true })).toHaveCount(2);
  await page.getByLabel('Check-in').fill('2027-01-21');
  await page.getByLabel('Nights').selectOption('3');
  await page.getByLabel('Guests').selectOption('3');
  await page.getByRole('button', { name: 'Preview booking: First Light Hotel' }).tap();
  const review = page.getByRole('region', { name: 'Review your demo stay' });
  await expect(review).toContainText(/21 Jan.*24 Jan.*3 nights/i);
  await expect(review).toContainText('$735');
  await review.getByRole('button', { name: 'Confirm demo booking' }).tap();
  const done = page.getByRole('region', { name: 'Demo booking confirmed' });
  await expect(done).toContainText('No reservation was made');
  await expect(done).toContainText('nothing was charged');
  await expect(done.getByRole('heading')).toBeFocused();
  await expect(done.getByRole('link', { name: 'Explore Melbourne venues' })).toHaveAttribute('href', './');
  await done.getByRole('button', { name: 'Back to examples' }).tap();
  await expect(page.getByRole('heading', { name: 'Compare two hotels' })).toBeFocused();
  await page.getByRole('button', { name: 'Short stays', exact: true }).tap();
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

test('commercial property examples compare outdoor conditions, without an active booking button', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { errors } = await boot(page, baseURL);
  await page.getByRole('button', { name: 'Properties', exact: true }).tap();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article', { name: 'The Corner Lease' })).toContainText('Illustrative wind risk');
  await expect(page.getByRole('article', { name: 'The Courtyard Lease' })).toContainText('shelter');
  await page.getByLabel('Compare on').fill('2027-07-15');
  await expect(page.getByRole('article').first()).toContainText(/15 Jul/i);
  await expect(page.getByRole('button', { name: /Preview booking|Confirm demo booking/ })).toHaveCount(0);
  expect(await page.locator('.ss-book-preview').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors).toEqual([]);
});
