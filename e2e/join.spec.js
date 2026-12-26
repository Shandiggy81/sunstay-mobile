import { test, expect } from '@playwright/test';

// The early access page at /join. Sign-ups are off in this build, so nothing may leave the browser.
async function open(page, baseURL) {
  const outside = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    outside.push(url.href);
    return route.abort('blockedbyclient');
  });
  await page.goto('/join');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find the sunny spot, or the cosy one.');
  return outside;
}

test('says what is missing and moves to the first problem', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await expect(page.getByLabel('Venue name')).toBeHidden();
  await page.getByRole('radio', { name: 'A venue' }).check();
  await page.getByRole('button', { name: 'Join the list' }).click();
  await expect(page.getByText("Enter your venue's name.")).toBeVisible();
  await expect(page.getByText('Enter your email address.')).toBeVisible();
  await expect(page.getByText('Tick the box so we can email you.')).toBeVisible();
  await expect(page.getByLabel('Venue name')).toBeFocused();
});

test('while sign-ups are off, says nothing was saved and sends nothing', async ({ page, baseURL }) => {
  const outside = await open(page, baseURL);
  await page.getByLabel('Email', { exact: true }).fill('sam@example.com');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Join the list' }).click();
  await expect(page.getByRole('heading', { name: 'Preview only' })).toBeFocused();
  await expect(page.getByText('Nothing you entered was sent or saved.')).toBeVisible();
  expect(outside).toEqual([]);
});

test('fits a 320px phone with 44px touch targets', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, baseURL);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  for (const target of await page.locator('.join-kind label, .join-field input:not([type=checkbox]):visible, .join-consent, .join-submit').all()) {
    expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});
