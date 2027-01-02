import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// Mapbox's terms want its logo and the map's credits in view, and the sheet used to cover both. With no token this build
// has no map, so the test adds the elements Mapbox would, under Mapbox's own stylesheet. Mapbox folds the credits up to 640px.
const addCredits = page => page.evaluate(() => {
  const map = document.querySelector('[data-map-webgl-lost]');
  const fold = map.clientWidth <= 640 ? 'mapboxgl-compact' : '';
  map.querySelector('.mapboxgl-control-container')?.remove();
  map.insertAdjacentHTML('beforeend', `<div class="mapboxgl-control-container">
    <div class="mapboxgl-ctrl-bottom-left"><div class="mapboxgl-ctrl"><a class="mapboxgl-ctrl-logo" href="https://www.mapbox.com/" aria-label="Mapbox homepage"></a></div></div>
    <div class="mapboxgl-ctrl-bottom-right"><div class="mapboxgl-ctrl mapboxgl-ctrl-attrib ${fold}">
      <button class="mapboxgl-ctrl-attrib-button" type="button" aria-label="Toggle attribution" onclick=""></button>
      <div class="mapboxgl-ctrl-attrib-inner">Building data © City of Melbourne (CC BY 4.0) | <a href="#m">© Mapbox</a> <a href="#o">© OpenStreetMap</a> <a class="mapbox-improve-map" href="#i">Improve this map</a></div>
    </div></div></div>`);
  map.querySelector('.mapboxgl-ctrl-attrib-button').addEventListener('click', event => event.currentTarget.parentElement.classList.toggle('mapboxgl-compact-show'));
});

/** What covers an element, tried at nine points. Nothing at all is right. */
const covers = (page, selector) => page.locator(selector).evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect();
  const found = [0.05, 0.5, 0.95].flatMap(across => [0.15, 0.5, 0.85].map(down => document.elementFromPoint(x + width * across, y + height * down)));
  return [...new Set(found.filter(top => !element.contains(top)).map(top => top?.className || top?.tagName || 'off the screen'))];
});

const LOGO = '.mapboxgl-ctrl-logo', CREDITS = '.mapboxgl-ctrl-attrib', WORDS = '.mapboxgl-ctrl-attrib-inner';

test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.setFixedTime(NOW);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com') return route.fulfill({ json: weather });
    return route.abort('blockedbyclient');
  });
});

for (const [width, height] of [[320, 568], [375, 667], [390, 844], [744, 1133], [844, 390], [1024, 768], [1366, 768]]) {
  test(`nothing covers the map's logo and credits at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByText('Map failed to load', { exact: true })).toBeVisible();
    // That message fills the map; a real map has nothing there.
    await page.addStyleTag({ content: '.ss-map-state { display: none !important; }' });
    await addCredits(page);
    const wind = page.getByRole('switch', { name: 'Wind map', exact: true });
    for (const weatherOn of [false, true]) {
      if (weatherOn) {
        await wind.click();
        await expect(page.locator('.ss-weather-key')).toBeVisible();
      }
      const where = weatherOn ? 'with Wind on' : 'on the home';
      await expect.poll(() => covers(page, LOGO), `logo ${where}`).toEqual([]);
      await expect(page.locator(LOGO)).toHaveCSS('opacity', '1');
      expect(await covers(page, CREDITS), `credits ${where}`).toEqual([]);
      if (width > 640) continue;
      const button = page.getByRole('button', { name: 'Toggle attribution' });
      await button.click();
      await expect(page.locator(WORDS)).toBeVisible();
      expect(await covers(page, WORDS), `opened credits ${where}`).toEqual([]);
      expect(await covers(page, LOGO), `logo beside opened credits ${where}`).toEqual([]);
      await button.click();
      await expect(page.locator(WORDS)).toBeHidden();
    }
  });
}
