import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

for (const [width, height] of [[320, 568], [390, 844]]) {
  test.describe(`The wind section at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test('the wind section and the sun hill share one time of day, and the section fits', async ({ page, baseURL }) => {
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
      // The wind section sits on the card under the hill: nothing to open first.
      const wind = card.locator('[data-wind-today]');
      const windHour = wind.getByRole('slider', { name: 'Wind hour', exact: true });
      const timeOfDay = card.getByRole('slider', { name: 'Time of day', exact: true });
      const when = wind.locator('[data-wind-when]');
      // One bar per hour of the day, gusts above the bars, and an arrow for where the wind goes.
      await expect(wind.locator('[data-wind-gust]').first()).toBeVisible();
      await expect(wind.locator('[data-wind-arrow]').first()).toBeVisible();
      expect(await wind.locator('[data-wind-col]').count()).toBeGreaterThan(10);
      await expect(when).toHaveText('Now · 11am');
      await expect(windHour).toHaveValue('11');
      await expect(windHour).toHaveAttribute('aria-valuetext', /^Now · 11am: \d+ km\/h here/);

      // The wind section's slider moves the card's one time of day, so the hill follows it.
      await windHour.focus();
      await page.keyboard.press('ArrowRight');
      await expect(windHour).toHaveValue('12');
      await expect(timeOfDay).toHaveValue('12');
      await expect(when).toHaveText('12pm');
      await expect(windHour).toHaveAttribute('aria-valuetext', /^12pm: \d+ km\/h here/);
      // And the hill's slider moves the wind section.
      await timeOfDay.fill('15');
      await expect(windHour).toHaveValue('15');
      await expect(when).toHaveText('3pm');
      // "Back to now" brings both back.
      await card.getByRole('button', { name: 'Back to now', exact: true }).click();
      await expect(windHour).toHaveValue('11');
      await expect(timeOfDay).toHaveValue('11');
      // The shelter opens to its bars, and they fit too.
      await wind.getByRole('button', { name: /^How sheltered is this spot\?/ }).click();
      await expect(wind.getByText('In the open now', { exact: true })).toBeVisible();

      const fit = await wind.evaluate((element) => {
        const small = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent.trim()) continue;
          const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
          if (size < 12) small.push(node.textContent.trim());
        }
        // An edge label may run a little past the chart, but never off the screen.
        const outside = [...element.querySelectorAll('[data-wind-arrow], [data-wind-ticks] > span')]
          .filter(child => { const rect = child.getBoundingClientRect(); return rect.left < 0 || rect.right > window.innerWidth; })
          .map(child => child.textContent.trim() || child.getAttribute('class') || child.tagName);
        const smallTargets = [...element.querySelectorAll('button, input')]
          .filter(control => control.getBoundingClientRect().height < 44)
          .map(control => control.textContent.trim() || control.getAttribute('aria-label'));
        return { small, outside, smallTargets };
      });
      expect(fit.small, 'Wind section text must be at least 12px').toEqual([]);
      expect(fit.outside, 'Arrows and hour labels stay on screen').toEqual([]);
      expect(fit.smallTargets, 'Touch targets at least 44px tall').toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(errors, 'Unhandled browser errors').toEqual([]);
    });
  });
}
