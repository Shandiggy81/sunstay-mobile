import { test, expect } from '@playwright/test';

// The pages outside the app: /privacy, /terms and "page not found". Plain HTML, so nothing may leave the browser.
async function open(page, baseURL, path) {
  const outside = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    outside.push(url.href);
    return route.abort('blockedbyclient');
  });
  await page.goto(path);
  return outside;
}

const PAGES = [
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/404', "That page isn't here"],
];

for (const [path, heading] of PAGES) {
  test(`${path} reads on a 320px phone, with no scripts or outside requests`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const outside = await open(page, baseURL, path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(await page.locator('script').count()).toBe(0);
    for (const link of await page.locator('.info-home, .info-foot a, .info-button').all()) {
      expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(outside).toEqual([]);
  });
}

test('every link between our own pages opens a real page', async ({ page, baseURL, request }) => {
  const links = new Set();
  for (const path of ['/privacy', '/terms', '/404', '/join']) {
    await open(page, baseURL, path);
    for (const href of await page.locator('a[href^="/"]').evaluateAll(all => all.map(a => a.getAttribute('href')))) links.add(href);
  }
  expect([...links].sort()).toEqual(['/', '/privacy', '/terms', '/terms#credits']);
  for (const href of links) expect((await request.get(href)).status(), href).toBe(200);
  await open(page, baseURL, '/terms#credits');
  await expect(page.getByRole('heading', { name: 'Data credits' })).toBeInViewport();
});

test('an address that is not a page or a file is a 404, never the home page', async ({ request }) => {
  for (const path of ['/nope', '/privacy/nope', '/assets/gone-abc123.js']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    expect(await res.text(), path).not.toContain('id="root"');
  }
});
