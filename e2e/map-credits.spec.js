import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { demoVenues } from '../src/data/demoVenues.js';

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

// 844x340 and 667x331 are what Safari leaves on an iPhone 14 and an iPhone SE on their sides.
for (const [width, height] of [[320, 568], [375, 667], [390, 844], [744, 1133], [844, 390], [844, 340], [667, 331], [1024, 768], [1366, 768]]) {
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

// With no map there's no pin to tap, so this calls what a tapped pin calls: the handler App gives the map.
const tapPin = (page, venue) => page.evaluate(picked => {
  const map = document.querySelector('[data-map-webgl-lost]');
  let part = map[Object.keys(map).find(key => key.startsWith('__reactFiber$'))];
  while (!part.memoizedProps?.onVenueSelect) part = part.return;
  part.memoizedProps.onVenueSelect(picked);
}, venue);

/** Whether any of an element is over a box. */
const over = async (locator, box) => {
  const { x, y, width, height } = await locator.boundingBox();
  return x < box.x + box.width && x + width > box.x && y < box.y + box.height && y + height > box.y;
};

// What Safari's own bars leave on an iPhone SE and a 14 or 15, a 14 with the app on its home screen, then one on its side.
// One venue has three tags, the other a name on two lines.
for (const id of ['dv-nat-03', 'dv-melb-stay-02']) {
  test(`a tapped pin, the credits and whole map buttons show above the preview of ${id}`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Map failed to load', { exact: true })).toBeVisible();
    await page.addStyleTag({ content: '.ss-map-state { display: none !important; }' });
    await tapPin(page, demoVenues.find(venue => venue.id === id));
    const preview = page.getByRole('region', { name: / preview$/ });
    await expect(preview).toBeVisible();
    const locate = page.getByRole('button', { name: 'Locate Me', includeHidden: true });
    const wind = page.getByRole('switch', { name: 'Wind map', exact: true });
    for (const weatherOn of [false, true]) {
      if (weatherOn) await wind.click();
      for (const [width, height] of [[375, 553], [390, 664], [390, 844], [844, 340]]) {
        const where = `at ${width}x${height}${weatherOn ? ' with Wind on' : ''}`;
        await page.setViewportSize({ width, height });
        await addCredits(page);
        await expect.poll(() => covers(page, LOGO), `logo ${where}`).toEqual([]);
        expect(await covers(page, CREDITS), `credits ${where}`).toEqual([]);
        // Measured on the real map: a picked pin's picture is 30px across, centred 47px above the middle of the screen.
        const picture = { x: width / 2 - 15, y: height / 2 - 62, width: 30, height: 30 };
        const topBar = page.locator('.ss-map-first-topbar');
        expect(await over(topBar, picture), `header over the pin ${where}`).toBe(false);
        expect(await over(preview, picture), `preview over the pin ${where}`).toBe(false);
        // On an iPhone SE a long name leaves the key no room to miss the pin altogether.
        if (weatherOn && height !== 553) expect(await over(page.locator('.ss-weather-key'), picture), `key over the pin ${where}`).toBe(false);
        const whole = width < height && (weatherOn || height > 732);
        await expect(locate, where).toBeVisible({ visible: whole });
        const header = await topBar.boundingBox();
        // The layers button stands on this one, and is as tall.
        if (whole) expect((await locate.boundingBox()).y - 48, `map buttons under the header ${where}`).toBeGreaterThan(header.y + header.height);
      }
    }
    await preview.getByRole('button', { name: 'Close venue preview' }).click();
    await expect(locate, 'on its side, once the preview closes').toBeVisible();
    await page.setViewportSize({ width: 390, height: 664 });
    await expect(locate, 'upright, once the preview closes').toBeVisible();
  });
}
