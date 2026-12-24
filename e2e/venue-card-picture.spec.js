import { test, expect } from '@playwright/test';
import { VENUE, boot, melbourne, openVenue, settled, weatherOn } from './fixtures/venueCard.js';

// The venue card opens on its own picture, says each answer once, and has the
// time slider right under the headline (design: "One look", section 2).

const SIZES = [[390, 844], [390, 664], [375, 553], [320, 568]];

test('the picture is behind the buttons and the card starts with it', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await settled(card);
  const picture = card.locator('[data-venue-picture]');
  await expect(picture.locator('[data-clay-scene]')).toHaveCount(1);
  const [cardBox, pictureBox, close, save, name] = await Promise.all([
    card.boundingBox(), picture.boundingBox(),
    card.getByRole('button', { name: 'Close venue details', exact: true }).boundingBox(),
    card.getByRole('button', { name: /^Save on this device/ }).boundingBox(),
    card.getByRole('heading', { level: 2, name: VENUE, exact: true }).boundingBox(),
  ]);
  // The picture is the top of the card, edge to edge, about two fifths of what shows above the footer.
  expect(pictureBox.y).toBeCloseTo(cardBox.y, 0);
  expect(pictureBox.width).toBeCloseTo(cardBox.width, 0);
  const view = await card.locator('[data-venue-card-scroller]').evaluate(scroller => scroller.clientHeight);
  expect(pictureBox.height / view).toBeGreaterThan(0.36);
  expect(pictureBox.height / view).toBeLessThan(0.43);
  for (const button of [close, save]) {
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.y).toBeGreaterThanOrEqual(pictureBox.y);
    expect(button.y + button.height, 'the buttons are on the picture').toBeLessThan(pictureBox.y + pictureBox.height);
  }
  expect(name.y, 'the name comes right after it').toBeLessThan(pictureBox.y + pictureBox.height + 24);
  // The small picture beside the name has gone: the big one says it.
  await expect(card.locator('.ss-venue-icon-tile')).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('a way to close the card is always on screen, once', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await settled(card);
  const report = await card.evaluate(async (article) => {
    const scroller = article.querySelector('[data-venue-card-scroller]');
    const frames = async count => { for (let i = 0; i < count; i += 1) await new Promise(requestAnimationFrame); };
    const seen = [];
    for (let top = 0; top <= 480; top += 40) {
      scroller.scrollTo({ top, behavior: 'instant' });
      await frames(3);
      const closes = [...article.querySelectorAll('[aria-label="Close venue details"]')].filter(button => !button.closest('[aria-hidden="true"]'));
      const box = closes[0]?.getBoundingClientRect();
      const hit = box && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button');
      seen.push({ top, count: closes.length, onTop: hit === closes[0], tabbable: closes[0]?.tabIndex === 0,
        inside: Boolean(box) && box.top >= article.getBoundingClientRect().top && box.width >= 44 && box.height >= 44,
        header: Boolean(closes[0]) && !closes[0].closest('.ss-venue-toolbar') });
    }
    return seen;
  });
  expect(report.filter(step => step.count !== 1 || !step.onTop || !step.tabbable || !step.inside)).toEqual([]);
  // The name's header takes over once, and stays.
  expect(report[0].header).toBe(false);
  expect(report.at(-1).header).toBe(true);
  expect(report.map(step => step.header).join().match(/true/g).length).toBe(report.length - report.findIndex(step => step.header));
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('scrolling back up hands the close button’s focus back to the picture', async ({ page, baseURL }) => {
  await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await settled(card);
  const close = card.getByRole('button', { name: 'Close venue details', exact: true });
  const scrollTo = top => card.locator('[data-venue-card-scroller]').evaluate((scroller, y) => scroller.scrollTo({ top: y, behavior: 'instant' }), top);
  const inToolbar = () => page.evaluate(() => Boolean(document.activeElement?.closest('.ss-venue-toolbar')));
  await expect(close).toBeFocused();
  expect(await inToolbar()).toBe(true);
  await scrollTo(600);
  await expect(close).toBeFocused();
  await expect.poll(inToolbar).toBe(false);
  await scrollTo(0);
  await expect(close).toBeFocused();
  await expect.poll(inToolbar).toBe(true);
});

test('the matching side is in view, clear of the header, when a stay opens from Stays', async ({ page, baseURL }) => {
  await boot(page, baseURL, melbourne(11));
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await page.getByRole('button', { name: /^Morning stays / }).click();
  await page.locator('.ss-mobile-sheet').getByRole('button', { name: /^Venue: Quest St Kilda Bayside/ }).tap();
  const card = page.getByRole('article', { name: 'Quest St Kilda Bayside', exact: true });
  await settled(card);
  const top = () => card.evaluate((article) => {
    const side = article.querySelector('[data-matching-room="true"]').getBoundingClientRect().top - article.getBoundingClientRect().top;
    return Math.round(side);
  });
  // Just under the 57px header, as before the picture moved everything down.
  await expect.poll(top).toBeGreaterThanOrEqual(57);
  await expect.poll(top).toBeLessThanOrEqual(200);
});

/** The gap between each sky picture and each button on the picture, as circles, at every hour of the slider. */
function skyGaps(card) {
  return card.evaluate(async (article) => {
    const slider = article.querySelector('input[type="range"][aria-label="Time of day"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const circle = (element) => { const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: Math.min(r.width, r.height) / 2 }; };
    const gaps = [];
    for (let hour = Number(slider.min); hour <= Number(slider.max); hour += 1) {
      setValue.call(slider, String(hour));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      for (let i = 0; i < 2; i += 1) await new Promise(requestAnimationFrame);
      const buttons = [...article.querySelectorAll('.ss-venue-toolbar button')];
      for (const icon of article.querySelectorAll('[data-venue-picture] :is([data-scene-icon], .ss-building-sun__sun)')) {
        const sky = circle(icon);
        for (const button of buttons) {
          const b = circle(button);
          gaps.push({ hour, icon: icon.dataset.sceneIcon ?? 'sun', button: button.getAttribute('aria-label'), gap: Math.round((Math.hypot(sky.x - b.x, sky.y - b.y) - sky.r - b.r) * 10) / 10 });
        }
      }
    }
    return gaps;
  });
}

// The sun rides highest in December, lowest in June, and rises and sets furthest round to the sides in December.
for (const [season, day, offset] of [['midsummer', '2026-12-21', 11], ['midwinter', '2026-06-21', 10], ['spring', '2026-10-19', 11]]) {
  test(`the sun and the moon stay clear of the buttons at every hour in ${season}`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, new Date(Date.parse(`${day}T11:00:00Z`) - offset * 3_600_000), { forecast: weatherOn(day, offset) });
    const card = await openVenue(page);
    await settled(card);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await card.locator('[data-venue-card-scroller]').evaluate(scroller => scroller.scrollTo({ top: 0, behavior: 'instant' }));
      const gaps = await skyGaps(card);
      expect(new Set(gaps.map(entry => entry.hour)).size, 'the whole day was measured').toBeGreaterThan(10);
      expect(gaps.some(entry => entry.icon === 'night') && gaps.some(entry => entry.icon === 'sun')).toBe(true);
      expect(gaps.filter(entry => entry.gap < 4), `at ${width}×${height}`).toEqual([]);
    }
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
}

test('without hourly weather the venue’s own picture is on a plain backdrop, with no sun and no path', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast: null });
  await page.goto('/?venue=dv-21');
  const card = page.getByRole('article', { name: 'The Espy', exact: true });
  const picture = card.locator('[data-venue-picture]');
  await expect(picture.locator('[data-scene-spot]')).toBeVisible();
  await expect(picture.locator('[data-scene-gold], [data-scene-clear], [data-scene-icon], [data-scene-end], polyline')).toHaveCount(0);
  // It has nothing to say that the words under it don't, so screen readers skip it.
  await expect(picture.getByRole('img')).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Close venue details', exact: true })).toBeVisible();
  expect(errors, 'Unhandled browser errors').toEqual([]);
});
