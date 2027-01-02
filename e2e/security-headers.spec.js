import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// `vite preview` sends the headers Netlify will (dist-e2e/_headers), so every spec here runs under them.

for (const path of ['/', '/join', '/privacy', '/terms']) {
  test(`${path} is served with the security headers`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
  });
}

test('the app breaks none of its own rules, and a stranger’s script and request are refused', async ({ page, baseURL }) => {
  const refused = [];
  await page.exposeFunction('noteRefused', text => refused.push(text));
  await page.addInitScript(() => addEventListener('securitypolicyviolation', event => window.noteRefused(`${event.effectiveDirective} ${event.blockedURI}`)));
  await page.clock.setFixedTime(NOW);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com') return route.fulfill({ json: weather });
    return route.abort('blockedbyclient');
  });

  // The splash's inline script runs on a first visit: its poster is asked for early.
  await page.goto('/');
  await expect(page.locator('link[rel=preload][href="/splash-poster-v1.webp"]')).toBeAttached();
  await page.evaluate(() => sessionStorage.setItem('splashShown', 'true'));
  await page.goto('/');
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await page.getByRole('button', { name: /^Venue: / }).first().click();
  await expect(page.getByRole('button', { name: /^Close/ }).first()).toBeVisible();
  await page.goto('/?bookingPreview=1&kind=hotel');
  await expect(page.getByRole('heading').first()).toBeVisible();
  expect(refused).toEqual([]);

  const ran = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.strangerRan = true';
    document.head.append(script);
    const sent = await fetch('https://stranger.example/collect').then(() => true, () => false);
    return { script: window.strangerRan === true, sent };
  });
  expect(ran).toEqual({ script: false, sent: false });
  await expect.poll(() => [...refused].sort()).toEqual(['connect-src https://stranger.example/collect', 'script-src-elem inline']);
});
