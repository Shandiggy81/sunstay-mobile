import { test, expect } from '@playwright/test';
import { useReadyMap } from './fixtures/readyMap.js';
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
      await expect(page.getByRole('status').filter({ hasText: "Wind map isn't available right now" })).toHaveCount(1);
      await expect(key(page)).toHaveText("Wind map isn't available right now");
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

// The rest needs a layer that has loaded, so a stand-in map reports one (e2e/fixtures/readyMap.js).
test.describe('with Rain or Wind loaded', () => {
  const toggle = page => key(page).getByRole('button');
  const legend = page => page.locator('.ss-weather-key-legend');
  const doors = page => page.locator('.ss-home-sheet-peek').getByRole('navigation', { name: 'Stays and properties demo' });
  // What's left of the map between the header and the venue bar.
  const mapHeight = page => page.evaluate(() => document.querySelector('.ss-home-sheet-peek').getBoundingClientRect().top
    - document.querySelector('.ss-home-search-row').getBoundingClientRect().bottom);

  test.beforeEach(async ({ page }) => {
    await useReadyMap(page);
    await page.reload();
    await expect(page.locator('.ss-home-weather-card')).toBeEnabled();
  });

  for (const [width, height] of [[390, 844], [390, 664]]) {
    test(`the map opens up at ${width}x${height}, and everything comes back`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const before = await mapHeight(page);
      await expect(doors(page)).toBeVisible();
      for (const control of [rain, wind]) {
        await control(page).tap();
        await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
        await expect.poll(() => mapHeight(page)).toBeGreaterThan(before + 200);
        // The bar is one line, the pill is small, and search, filters and both switches are still here.
        expect((await page.locator('.ss-home-sheet-peek').boundingBox()).height).toBeLessThanOrEqual(64);
        expect((await key(page).boundingBox()).height).toBeLessThanOrEqual(60);
        for (const kept of [rain(page), wind(page), sunny(page), page.getByRole('combobox', { name: 'Search venues' }), page.locator('.ss-map-first-filters')]) await expect(kept).toBeVisible();
        for (const target of [rain(page), wind(page), sunny(page), toggle(page), page.locator('.ss-map-first-filters'), page.locator('.ss-home-weather-card'), page.locator('.ss-home-sheet-peek .ss-home-summary-copy')]) {
          const box = await target.boundingBox();
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
      }
      await wind(page).tap();
      await expect(doors(page)).toBeVisible();
      await expect.poll(() => mapHeight(page)).toBe(before);
    });
  }

  test('one spot opens and closes the colour key, and a new layer starts closed', async ({ page }) => {
    await rain(page).tap();
    await expect(toggle(page)).toHaveAccessibleName('Rain radar Observed 10:50am colour key');
    await expect(page.getByRole('status').filter({ hasText: 'Rain radar. Observed 10:50am. No colour means no rain.' })).toHaveCount(1);
    await expect(legend(page)).toBeHidden();
    const { x, y, height } = await toggle(page).boundingBox();
    const spot = [x + 40, y + height / 2];
    await page.touchscreen.tap(...spot);
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(legend(page)).toContainText('No colour means no rain.');
    await expect(legend(page).getByRole('img', { name: /^Rain colours\./ })).toBeVisible();
    await page.touchscreen.tap(...spot);
    await expect(legend(page)).toBeHidden();
    await page.touchscreen.tap(...spot);
    await wind(page).tap();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await toggle(page).tap();
    await expect(legend(page)).toContainText('City-wide wind at 11am, not street by street.');
  });

  test('turning Rain on closes an open list, and the slim bar opens it again', async ({ page }) => {
    const list = page.getByRole('region', { name: 'Venue list' });
    const open = page.locator('.ss-home-sheet-peek').getByRole('button', { name: /Show venue list$/ });
    await open.tap();
    await expect(list).toBeVisible();
    await rain(page).tap();
    await expect(list).toHaveCount(0);
    await open.tap();
    await expect(list).toBeVisible();
    await expect(rain(page)).toHaveAttribute('aria-checked', 'true');
    // A map paused behind the list re-sends Rain; the list stays open.
    await page.evaluate(() => window.pauseMap());
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(page.locator('.ss-map-first-home')).toHaveClass(/ss-map-first-home--list-open/);
  });

  test('the slim venue line never cuts a word off', async ({ page }) => {
    await rain(page).tap();
    const count = page.locator('.ss-home-sheet-peek .ss-home-count');
    const clause = page.locator('.ss-home-sheet-peek .ss-home-sun-clause');
    await expect(clause).toBeVisible();
    // The live count and the longest things the line can say, put in place of the test venues' own.
    await count.evaluate(el => { el.textContent = '1,087 venues'; });
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 664 });
      for (const words of ['1,087 cosy and dry', '1,087 with heating', '1,087 with some sun', 'little direct sun now']) {
        const cut = await clause.evaluate((el, text) => { el.lastChild.textContent = text; return el.scrollWidth - el.clientWidth; }, words);
        expect(cut, `"${words}" at ${width}px`).toBeLessThanOrEqual(0);
      }
      expect((await page.locator('.ss-home-sheet-peek').boundingBox()).height).toBeLessThanOrEqual(64);
    }
  });

  // A browser's own bars take height: Safari leaves an iPhone SE about 375 by 553 and a 13 mini 375 by 629.
  // The last two are phones on their side, where the header is a panel on the left.
  test('on short screens Ask Sunny and the key step aside rather than cover the header', async ({ page }) => {
    await wind(page).tap();
    for (const { size: [width, height], card, shown = true } of [
      { size: [320, 454], card: false },
      { size: [320, 454], card: true, shown: false },
      { size: [320, 568], card: true },
      { size: [375, 553], card: true },
      { size: [375, 553], card: false },
      { size: [390, 664], card: true },
      { size: [390, 844], card: false },
      { size: [667, 375], card: false },
      { size: [844, 390], card: false },
    ]) {
      await page.setViewportSize({ width, height });
      // With no map there's no pin to tap, so this adds the class App sets while a venue card is open.
      await page.evaluate(open => document.querySelector('.ss-map-first-home').classList.toggle('ss-map-first-home--preview', open), card);
      for (const open of [false, true]) {
        const where = `${width}x${height}${card ? ' with a venue card open' : ''}${open ? ', key open' : ''}`;
        for (const control of [sunny, key]) await expect(control(page), where).toBeVisible({ visible: shown });
        if (!shown) break;
        if (await toggle(page).getAttribute('aria-expanded') !== String(open)) await toggle(page).tap();
        const boxes = [await sunny(page).boundingBox(), await key(page).boundingBox()];
        expect(overlap(...boxes), `key over Ask Sunny at ${where}`).toBe(false);
        for (const box of boxes) {
          expect(box.x + box.width, where).toBeLessThanOrEqual(width);
          for (const part of ['.ss-home-weather-card', '.ss-home-layers', '.ss-map-first-search-pill', '.ss-map-first-filters', '.ss-home-sheet-peek']) {
            expect(overlap(box, await page.locator(part).boundingBox()), `${part} covered at ${where}`).toBe(false);
          }
        }
        // No word cut off or run into the next one.
        expect(await key(page).evaluate(el => el.scrollWidth - el.clientWidth), where).toBeLessThanOrEqual(0);
        const words = await page.locator('.ss-weather-key-scale > span').evaluateAll(spans => spans.map(span => {
          const range = document.createRange();
          range.selectNodeContents([...span.childNodes].find(node => node.nodeType === Node.TEXT_NODE));
          const { left, right } = range.getBoundingClientRect();
          return { left, right };
        }));
        if (open) words.slice(1).forEach((word, i) => expect(word.left, `words touch at ${where}`).toBeGreaterThan(words[i].right));
      }
    }
  });

  test.describe('on a computer', () => {
    test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
    // This build has no map, so these stand for what's on a real one: Mapbox's logo in the bottom left
    // corner, and half the width of a pin, which lands in the middle of the map when it's picked.
    const LOGO_HEIGHT = 30, HALF_PIN = 28;

    test('the key sits on the map and covers nothing that matters', async ({ page }) => {
      for (const [width, height] of [[1024, 768], [1280, 800], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        for (const [layer, control] of [['rain', rain], ['wind', wind]]) {
          await control(page).click();
          for (const open of [true, false]) {
            const where = `${layer} key ${open ? 'open' : 'closed'} at ${width}x${height}`;
            if (await toggle(page).getAttribute('aria-expanded') !== String(open)) await toggle(page).click();
            const box = await key(page).boundingBox(), list = await page.locator('.ss-sidebar').boundingBox();
            const middle = (list.x + list.width + width) / 2;
            expect(overlap(box, list), `${where}: over the venue list`).toBe(false);
            expect(overlap(box, await sunny(page).boundingBox()), `${where}: over Ask Sunny`).toBe(false);
            expect(box.y + box.height, `${where}: over the map's logo`).toBeLessThan(height - LOGO_HEIGHT);
            expect(box.x + box.width, `${where}: over a picked pin`).toBeLessThan(middle - HALF_PIN);
          }
        }
      }
    });
  });
});
