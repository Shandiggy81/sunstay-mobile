import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// This build has no map, so a layer that's on can only say it isn't available.
// Everything else the key says is covered by src/utils/weatherLayerKey.test.js.
const rain = page => page.getByRole('switch', { name: 'Rain radar', exact: true });
const wind = page => page.getByRole('switch', { name: 'Wind map', exact: true });
const sunny = page => page.getByRole('button', { name: 'Ask Sunny', exact: true });
const key = page => page.locator('.ss-weather-key');
const ON = 'rgb(224, 242, 254)';

async function expectOnly(page, layer) {
  await expect(rain(page)).toHaveAttribute('aria-checked', String(layer === 'rain'));
  await expect(wind(page)).toHaveAttribute('aria-checked', String(layer === 'wind'));
}

for (const [width, height] of [[320, 568], [390, 844]]) {
  test.describe(`Rain and Wind at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test.beforeEach(async ({ page, baseURL }) => {
      await page.clock.setFixedTime(NOW);
      await page.context().routeWebSocket('**', socket => socket.close());
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
        return route.abort('blockedbyclient');
      });
      await page.goto('/');
      await expect(page.locator('.ss-home-weather-card')).toBeEnabled();
    });

    test('both start off, and only one is ever on', async ({ page }) => {
      await expect(rain(page)).toHaveText('Rain');
      await expect(wind(page)).toHaveText('Wind');
      await expectOnly(page, null);
      await expect(key(page)).toHaveCount(0);
      for (const [layer, control] of [['wind', wind], ['rain', rain], ['wind', wind]]) {
        await control(page).tap();
        await expectOnly(page, layer);
        await expect(control(page)).toHaveCSS('background-color', ON);
      }
      await expect(rain(page)).not.toHaveCSS('background-color', ON);
      await wind(page).tap();
      await expectOnly(page, null);
      await expect(wind(page)).not.toHaveCSS('background-color', ON);
    });

    test('the switches and the key fit, are big enough to tap and cover nothing', async ({ page }) => {
      await wind(page).tap();
      await expect(key(page)).toBeVisible();
      const boxes = {};
      for (const [name, control] of Object.entries({ rain, wind, sunny, key })) {
        const box = boxes[name] = await control(page).boundingBox();
        expect(box.x, `${name} left edge`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${name} right edge`).toBeLessThanOrEqual(width);
        expect(box.y + box.height, `${name} bottom edge`).toBeLessThanOrEqual(height);
        if (name !== 'key') {
          expect(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
          expect(box.width, `${name} width`).toBeGreaterThanOrEqual(44);
        }
      }
      const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(overlap(boxes.rain, boxes.wind), 'Rain over Wind').toBe(false);
      expect(overlap(boxes.key, boxes.sunny), 'key over Ask Sunny').toBe(false);
      // Nothing inside either switch is cut off.
      for (const control of [rain, wind]) {
        expect(await control(page).evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      }
      // The key never takes a tap meant for Ask Sunny.
      await sunny(page).tap();
      await expect(page.getByRole('dialog', { name: 'Ask Sunny', exact: true })).toBeVisible();
    });

    test('the key is announced, and shows and hides with Ask Sunny', async ({ page }) => {
      await wind(page).tap();
      await expect(page.getByRole('status').filter({ has: key(page) })).toHaveText("Wind map isn't available right now");
      await rain(page).tap();
      await expect(key(page)).toHaveText("Rain radar isn't available right now");

      await page.getByRole('button', { name: /Show venue list$/ }).first().click();
      await expect(sunny(page)).toHaveCount(0);
      await expect(key(page)).toHaveCount(0);
      await page.locator('.ss-mobile-sheet-backdrop').dispatchEvent('click');
      await expect(sunny(page)).toBeVisible();
      await expect(key(page)).toBeVisible();

      await rain(page).tap();
      await expect(key(page)).toHaveCount(0);
      await expect(sunny(page)).toBeVisible();
    });
  });
}
