import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// This build has no map, so a layer that's on can only say it isn't available.
// Everything else the key says is covered by src/utils/weatherLayerKey.test.js.
const rain = page => page.getByRole('switch', { name: 'Rain radar', exact: true });
const wind = page => page.getByRole('switch', { name: 'Wind map', exact: true });
const sunny = page => page.getByRole('button', { name: 'Ask Sunny', exact: true });
const key = page => page.locator('.ss-weather-key');
const ON = 'rgb(224, 242, 254)';

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function expectOnly(page, layer) {
  await expect(rain(page)).toHaveAttribute('aria-checked', String(layer === 'rain'));
  await expect(wind(page)).toHaveAttribute('aria-checked', String(layer === 'wind'));
}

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

for (const [width, height] of [[320, 568], [390, 844]]) {
  test.describe(`Rain and Wind at ${width}px`, () => {
    test.use({ viewport: { width, height } });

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

// A browser's own bars take height: Safari leaves an iPhone SE about 375 by 553 and a 13 mini 375 by 629.
// The last two are phones on their side, where the header is a panel on the left.
test('on short screens Ask Sunny and the key step aside rather than cover the header', async ({ page }) => {
  await wind(page).tap();
  // This build's key has one line. A real one has more, so this puts a working key's words and colours in it.
  await key(page).evaluate(el => {
    el.parentElement.classList.add('ss-weather-key-slot--full');
    el.innerHTML = `<div class="ss-weather-key-head"><img class="ss-weather-key-art" width="40" height="40" alt=""><div class="ss-weather-key-words">
      <strong class="ss-weather-key-title">Light breeze now</strong> <span class="ss-weather-key-stamp" data-kind="forecast">Forecast</span>
      <span class="ss-weather-key-detail">18 km/h, gusts to 31</span> <span class="ss-weather-key-from">From the south-west</span></div></div>
      <div class="ss-weather-key-scale" style="--bands:5">${['Calm', 'Light', 'Breezy', 'Windy', 'Strong'].map(word => `<span><i></i>${word}<small>0</small></span>`).join('')}</div>
      <p class="ss-weather-key-note">City-wide wind at 2:40pm, not street by street.</p>`;
  });
  for (const { size: [width, height], card, shows } of [
    { size: [320, 454], card: false, shows: { sunny: true, key: false } },
    { size: [320, 568], card: true, shows: { sunny: false, key: false } },
    { size: [375, 553], card: true, shows: { sunny: false, key: false } },
    { size: [375, 553], card: false, shows: { sunny: true, key: true } },
    { size: [375, 629], card: true, shows: { sunny: true, key: false } },
    { size: [390, 664], card: true, shows: { sunny: true, key: true } },
    { size: [390, 844], card: false, shows: { sunny: true, key: true } },
    { size: [667, 375], card: false, shows: { sunny: true, key: true } },
    { size: [844, 390], card: false, shows: { sunny: true, key: true } },
  ]) {
    const where = `${width}x${height}${card ? ' with a venue card open' : ''}`;
    await page.setViewportSize({ width, height });
    // With no map there's no pin to tap, so this adds the class App sets while a venue card is open.
    await page.evaluate(open => document.querySelector('.ss-map-first-home').classList.toggle('ss-map-first-home--preview', open), card);
    for (const [name, control] of Object.entries({ sunny, key })) {
      await expect(control(page), `${name} at ${where}`).toBeVisible({ visible: shows[name] });
      if (!shows[name]) continue;
      const box = await control(page).boundingBox();
      expect(await control(page).evaluate(el => el.scrollWidth - el.clientWidth), `${name} cut off at ${where}`).toBeLessThanOrEqual(0);
      for (const part of ['.ss-home-weather-card', '.ss-home-layers', '.ss-map-first-search-pill', '.ss-map-first-filters']) {
        expect(overlap(box, await page.locator(part).boundingBox()), `${name} over ${part} at ${where}`).toBe(false);
      }
    }
  }
});
