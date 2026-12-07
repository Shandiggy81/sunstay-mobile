import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

for (const [width, height] of [[320, 568], [390, 844]]) {
  test.describe(`Today’s wind graph at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test('the wind graph and the sun hill share one time of day, and the graph fits', async ({ page, baseURL }) => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(epoch => {
        const RealDate = Date, started = RealDate.now();
        const now = () => epoch + RealDate.now() - started;
        window.Date = new Proxy(RealDate, {
          construct: (target, args) => new target(...(args.length ? args : [now()])),
          apply: () => new RealDate(now()).toString(),
          get: (target, key) => key === 'now' ? now : Reflect.get(target, key),
        });
      }, NOW.getTime());
      await page.context().routeWebSocket('**', socket => socket.close());
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
        return route.abort('blockedbyclient');
      });

      await page.goto('/?venue=dv-14');
      const card = page.getByRole('article', { name: 'Industry Beans Fitzroy', exact: true });
      await card.getByRole('button', { name: 'UV, air quality and wind comfort', exact: true }).click();
      const block = card.locator('[data-wind-day-block]');
      const windHour = block.getByRole('slider', { name: 'Wind hour', exact: true });
      const timeOfDay = card.getByRole('slider', { name: 'Time of day', exact: true });
      const pill = block.locator('[data-wind-pill]');
      // The wind at the venue as one curve, gusts above it, clay icons and where the wind comes from.
      await expect(block.locator('[data-wind-day] [data-wind]')).toHaveCount(1);
      await expect(block.locator('[data-wind-day] [data-wind-gusts]')).toHaveCount(1);
      await expect(block.locator('[data-wind-icon]').first()).toBeVisible();
      await expect(block.locator('[data-wind-dirs] > span').first()).toHaveText(/^[NESW]{1,3}$/);
      await expect(pill).toHaveText(/^Now · \d+ km\/h$/);
      await expect(windHour).toHaveAttribute('aria-valuetext', /^Now: \d+ km\/h here/);
      await expect(windHour).toHaveValue('11');
      await expect(block.getByRole('button', { name: 'Back to now', exact: true })).toBeDisabled();

      // The wind graph's slider moves the card's one time of day, so the hill follows it.
      await windHour.focus();
      await page.keyboard.press('ArrowRight');
      await expect(windHour).toHaveValue('12');
      await expect(timeOfDay).toHaveValue('12');
      await expect(pill).toHaveText(/^12pm · \d+ km\/h$/);
      await expect(windHour).toHaveAttribute('aria-valuetext', /^12pm: \d+ km\/h here/);
      await expect(block.locator('[data-wind-readout]')).toHaveText(/^12pm: \d+ km\/h here/);
      // And the hill's slider moves the wind graph.
      await timeOfDay.fill('15');
      await expect(windHour).toHaveValue('15');
      await expect(pill).toHaveText(/^3pm · \d+ km\/h$/);
      await block.getByRole('button', { name: 'Back to now', exact: true }).click();
      await expect(windHour).toHaveValue('11');
      await expect(timeOfDay).toHaveValue('11');
      await expect(pill).toHaveText(/^Now · \d+ km\/h$/);

      const fit = await block.evaluate((element) => {
        const small = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent.trim()) continue;
          const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
          if (size < 12) small.push(node.textContent.trim());
        }
        // As on the hill, an edge label may run a little past the graph, but never off the screen.
        const outside = [...element.querySelectorAll('[data-wind-dirs] > span, .ss-outside__axis > span, [data-wind-icon], .ss-outside__peak')]
          .filter(child => { const rect = child.getBoundingClientRect(); return rect.left < 0 || rect.right > window.innerWidth; })
          .map(child => child.textContent || child.className);
        return { small, outside };
      });
      expect(fit.small, 'Wind graph text must be at least 12px').toEqual([]);
      expect(fit.outside, 'Labels and icons stay on screen').toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(errors, 'Unhandled browser errors').toEqual([]);
    });
  });
}
