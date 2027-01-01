import { test, expect } from '@playwright/test';
import { HORIZON, STAY, VENUE, boot, forecastWith, melbourne, openStay, openVenue, rainy, settled, weatherOn } from './fixtures/venueCard.js';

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

/** A stay's card, opened from its own link. */
async function stayCard(page, id = 'dv-melb-stay-01', name = STAY) {
  await page.goto(`/?venue=${id}`);
  const card = page.getByRole('article', { name, exact: true });
  await expect(card.locator('[data-stay-building-sun]')).toBeVisible();
  await settled(card);
  return card;
}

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
for (const [season, day, offset, hours] of [['midsummer', '2026-12-21', 11, 14], ['midwinter', '2026-06-21', 10, 9], ['spring', '2026-10-19', 11, 12]]) {
  const eleven = new Date(Date.parse(`${day}T11:00:00Z`) - offset * 3_600_000);
  test(`the sun and the moon stay clear of the buttons at every hour in ${season}`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, eleven, { forecast: weatherOn(day, offset) });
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

  // A stay's sun goes right round its building, past every button's side of the picture.
  test(`the sun stays clear of the buttons round a stay’s building in ${season}`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, eleven, { forecast: weatherOn(day, offset) });
    const card = await stayCard(page);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      const gaps = await skyGaps(card);
      expect(new Set(gaps.map(entry => entry.hour)).size, 'every hour of daylight was measured').toBeGreaterThanOrEqual(hours);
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

// ── Each answer once, with the slider under the headline ──

/** Sun, then cloud with some sun coming through, then rain, then sun again: sun lines of every length in one day. */
const mixed = forecastWith((w) => {
  const set = (hours, values) => w.hourly.time.forEach((stamp, i) => {
    if (hours.includes(Number(stamp.slice(11, 13)))) for (const [key, value] of Object.entries(values)) w.hourly[key][i] = value;
  });
  set([12, 13, 14], { cloud_cover: 70, weather_code: 3 });
  set([15, 16], { cloud_cover: 100, weather_code: 63, precipitation: 1.6, precipitation_probability: 90 });
});

test('the first screen has the name, the headline, the sun line and the slider on every phone', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await settled(card);
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*Sunny/);
  await expect(card.locator('[data-scene-title]')).toHaveText(/^In the sun until 7:\d{2}pm$/);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await card.locator('[data-venue-card-scroller]').evaluate(scroller => scroller.scrollTo({ top: 0, behavior: 'instant' }));
    const [view, ...parts] = await Promise.all([
      card.locator('[data-venue-card-scroller]').boundingBox(),
      card.getByRole('heading', { level: 2, name: VENUE, exact: true }).boundingBox(),
      card.locator('[data-outside-verdict]').boundingBox(),
      card.locator('[data-scene-title]').boundingBox(),
      card.locator('[data-sun-slider]').boundingBox(),
    ]);
    // In that order, one under the other, all above the footer.
    for (let i = 1; i < parts.length; i += 1) expect(parts[i].y, `${width}×${height}`).toBeGreaterThanOrEqual(parts[i - 1].y + parts[i - 1].height - 1);
    expect(parts.at(-1).y + parts.at(-1).height, `the slider and its hours at ${width}×${height}`).toBeLessThanOrEqual(view.y + view.height);
    // The headline keeps to one line, and nothing runs off the side.
    expect(parts[1].height, `the headline at ${width}×${height}`).toBeLessThan(30);
    expect(await card.evaluate(article => article.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('each answer is on the card once', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { horizon: HORIZON });
  const card = await openVenue(page);
  await settled(card);
  // One picture, one sun line, one best time, one time slider for the day.
  for (const once of ['[data-clay-scene]', '[data-scene-title]', '[data-scene-pill]', '[data-sun-slider]', '[data-glance]', '[data-day-sun]', 'svg[data-sun-graph="full"]']) {
    await expect(card.locator(once), once).toHaveCount(1);
  }
  await expect(card.getByRole('slider', { name: 'Time of day', exact: true })).toHaveCount(1);
  await expect(card.locator('[data-glance="best"]')).toContainText('Best weather outside');
  // The totals the graph's old key gave are the sun section's own.
  await expect(card.locator('[data-scene-key]')).toHaveCount(0);
  await expect(card.getByText(/^(Daylight|Direct sun|Clear-sky sun|Forecast sun) ·/)).toHaveCount(0);
  // The best time takes the full width.
  const [strip, slider] = await Promise.all([card.locator('[data-glance="best"]').boundingBox(), card.locator('[data-sun-slider]').boundingBox()]);
  expect(strip.width).toBeCloseTo(slider.width, 0);
  // Then tonight, the hours, and the weather for the chosen hour.
  const tops = await Promise.all(['[data-sun-slider]', '[data-glance="best"]', '[data-tonight-feel]', '.ss-venue-weather-now', '[data-listed-comforts]', '[data-wind-today]', '[data-day-sun]']
    .map(async selector => (await card.locator(selector).boundingBox()).y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

for (const [kind, open] of [
  ['a beer garden', openVenue],
  ['a hotel', page => stayCard(page)],
  // Long names: "Sun on the south-east and north-east sides".
  ['a stay at an angle to the street', page => stayCard(page, 'dv-melb-stay-08', 'Quest St Kilda Bayside')],
  // Three sides in the sun at once.
  ['a hotel on a corner', page => stayCard(page, 'dv-hotel-01', 'Grand Hyatt Melbourne')],
]) test(`sliding through the day doesn’t move the slider: ${kind}`, async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { horizon: HORIZON, forecast: mixed });
  const card = await open(page);
  await settled(card);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const seen = await card.evaluate(async (article) => {
      const slider = article.querySelector('input[aria-label="Time of day"]');
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const rows = [];
      const read = async (hour) => {
        for (let i = 0; i < 2; i += 1) await new Promise(requestAnimationFrame);
        const line = article.querySelector('[data-scene-title]');
        rows.push({ hour, top: Math.round(slider.getBoundingClientRect().top), line: line.textContent, cut: line.scrollWidth > line.clientWidth + 1 });
      };
      // "Back to now" comes and goes beside the line, so start without it.
      [...article.querySelectorAll('button')].find(button => button.textContent === 'Back to now')?.click();
      await read('now');
      for (let hour = Number(slider.min); hour <= Number(slider.max); hour += 1) {
        setValue.call(slider, String(hour));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        await read(hour);
      }
      return rows;
    });
    expect(new Set(seen.map(row => row.line)).size, 'the day has several different lines').toBeGreaterThan(3);
    expect(seen.filter(row => row.top !== seen[0].top || row.cut), `at ${width}×${height}`).toEqual([]);
    // A stay's saved room is as wide as the real button, whatever the font, or a long line could still wrap further.
    const buttons = await card.locator('.ss-answer__sun > .ss-action').evaluateAll(all => all.map(button => button.getBoundingClientRect().width));
    expect(new Set(buttons).size, `“Back to now” and the room kept for it at ${width}×${height}`).toBe(1);
  }
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('“Back to now” shows once another hour is picked, and hands focus back to the slider', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  const slider = card.getByRole('slider', { name: 'Time of day', exact: true });
  const back = card.getByRole('button', { name: 'Back to now', exact: true });
  await expect(back).toHaveCount(0);
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  await slider.fill('16');
  await expect(card.locator('[data-scene-pill]')).toHaveText('4pm');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^At 4pm\s*Sunny/);
  await expect(card.locator('[data-venue-picture] [data-clay-scene]')).toHaveAccessibleName(/at 4pm: in the sun until/);
  const box = await back.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(back).toHaveCount(0);
  await expect(slider).toBeFocused();
  await expect(slider).toHaveValue('11');
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

for (const [kind, id, name, horizon, section] of [
  ['a beer garden with mapped buildings', null, VENUE, HORIZON, 'Beer Garden Sun'],
  ['a beer garden with none', null, VENUE, null, 'Today’s sun'],
  ['a café', 'dv-20', 'Mr Tulk', HORIZON, 'Outdoor Table Sun'],
]) {
  test(`the sun graph and its sentence sit with ${kind}’s sun section`, async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, melbourne(11), { horizon });
    if (id) await page.goto(`/?venue=${id}`);
    const card = id ? page.getByRole('article', { name, exact: true }) : await openVenue(page);
    const region = card.getByRole('region', { name: section, exact: true });
    await expect(region.locator('[data-day-sun] svg[data-sun-graph="full"]')).toBeVisible();
    await expect(region.locator('[data-scene-sentence]')).toHaveText(/Feels \d+°C /);
    await expect(card.locator('svg[data-sun-graph="full"]')).toHaveCount(1);
    // It follows the slider at the top.
    await card.getByRole('slider', { name: 'Time of day', exact: true }).fill('14');
    await expect(region.locator('svg[data-sun-graph="full"]')).toContainText('2pm');
    await expect(card.getByRole('slider', { name: 'Time of day', exact: true })).toHaveCount(1);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
}

test('rain and dark: the line under the headline says the next useful thing', async ({ page, baseURL }) => {
  await boot(page, baseURL, melbourne(11), { forecast: rainy });
  const card = await openVenue(page);
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*(Rain|Wet)/);
  await expect(card.locator('[data-scene-title]')).toHaveText('No more sun today');
  await expect(card.locator('[data-sun-slider]')).toHaveAttribute('data-sun-track', 'night hidden night');
  await card.getByRole('slider', { name: 'Time of day', exact: true }).fill('20');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^At 8pm\s*After dark/);
  await expect(card.locator('[data-scene-title]')).toHaveText('The sun has set');
});

test('on Christmas Day, with no closing time to go by, the strip sends you to the venue’s hours', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, new Date('2026-12-25T12:30:00+11:00'), { forecast: weatherOn('2026-12-25', 11) });
  await page.goto('/?venue=dv-21');
  const strip = page.getByRole('article', { name: 'The Espy', exact: true }).locator('[data-glance="best"]');
  await expect(strip).toHaveAttribute('data-tone', 'none');
  await expect(strip.locator('dt')).toHaveText('Best time to visit');
  await expect(strip.locator('dd')).toHaveText('Check today’s hours Holiday closing time isn’t confirmed');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

// ── The wind, shorter ──

test('the shelter row opens to the wind here and where the estimate comes from', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await openVenue(page);
  await settled(card);
  const wind = card.locator('[data-wind-today]');
  // The best time is at the top, and either slider picks the hour.
  await expect(wind.getByRole('slider', { name: 'Wind hour', exact: true })).toBeVisible();
  await expect(wind.getByText('Good times to sit outside', { exact: true })).toHaveCount(0);
  const shelter = wind.locator('[data-wind-shelter]');
  const row = shelter.getByRole('button');
  await expect(row).toHaveAccessibleName('How sheltered is this spot? Partly sheltered');
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  expect((await row.boundingBox()).height).toBeCloseTo(56, 0);
  // Closed, it is the whole of it.
  await expect(shelter).toHaveText(/^How sheltered is this spot\? Partly sheltered$/);

  await row.focus();
  await page.keyboard.press('Enter');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const panel = shelter.locator(`[id="${await row.getAttribute('aria-controls')}"]`);
  await expect(panel.locator('[data-wind-shelter-line]')).toHaveText(/out in the open: \d+\skm\/h here now|Hardly any wind right now|out there\.$/);
  await expect(panel.getByText('Estimate Estimated from the kind of venue (beer garden). Not measured on site.', { exact: true })).toBeVisible();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    expect(await card.evaluate(article => article.scrollWidth), `${width}×${height}`).toBeLessThanOrEqual(width);
  }
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('a stay keeps its good times and the open shelter with its wind', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const card = await openStay(page);
  await card.getByRole('button', { name: 'UV, air quality and wind comfort', exact: true }).click();
  const wind = card.locator('[data-wind-today]');
  await expect(wind.getByRole('heading', { name: 'Good times to sit outside', exact: true })).toBeVisible();
  await expect(wind.locator('[data-wind-best] strong')).toHaveText(/^(Now|\d{1,2}[ap]m) – \d{1,2}pm$/);
  await expect(wind.locator('[data-wind-fact="feels"]')).toHaveText(/^Feels like\s*\d+(–\d+)?°C$/);
  await expect(wind.locator('[data-wind-shelter-line]')).toBeVisible();
  await expect(wind.getByRole('button', { name: /^How sheltered is this spot\?/ })).toHaveCount(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

// ── Hotels and short stays ──

test('a stay opens on its building, and its sides are the headline', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await stayCard(page);
  await expect(card.locator('[data-venue-picture]').getByRole('img', { name: /^Building from above at 11am, sun to the north-east\./ })).toBeVisible();
  // One building, one headline and one time slider, all at the top.
  for (const once of ['[data-building-sun]', '[data-outside-verdict]', '[data-scene-title]', '[data-scene-pill]', '[data-sun-slider]']) {
    await expect(card.locator(once), once).toHaveCount(1);
  }
  await expect(card.getByRole('slider', { name: 'Time of day', exact: true })).toHaveCount(1);
  await expect(card.locator('[data-clay-scene], .ss-building-sun__reading, .ss-venue-sun-now, .ss-venue-icon-tile')).toHaveCount(0);
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^Right now\s*Sun on the east and north sides$/);
  const line = card.locator('[data-scene-title]');
  await expect(line).toHaveText(/^East until 1:\d{2}pm, north until 5:\d{2}pm$/);
  await expect(card.locator('[data-sun-slider]')).toHaveAttribute('data-sun-track', 'night shade sun shade sun night');
  // The times are the ones its sides give further down.
  const sides = card.locator('[data-stay-building-sun]');
  for (const time of (await line.innerText()).match(/\d{1,2}:\d{2}pm/g)) await expect(sides).toContainText(time);

  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await card.locator('[data-venue-card-scroller]').evaluate(scroller => scroller.scrollTo({ top: 0, behavior: 'instant' }));
    const [view, ...parts] = await Promise.all([
      card.locator('[data-venue-card-scroller]').boundingBox(),
      card.getByRole('heading', { level: 2, name: STAY, exact: true }).boundingBox(),
      card.locator('[data-outside-verdict]').boundingBox(),
      line.boundingBox(),
      card.locator('[data-sun-slider]').boundingBox(),
      card.locator('[data-tonight-feel]').boundingBox(),
      card.getByRole('heading', { name: 'Sun by side of the building', exact: true }).boundingBox(),
      sides.boundingBox(),
    ]);
    // In that order, one under the other. The headline, its line and the slider are above the footer.
    for (let i = 1; i < parts.length; i += 1) expect(parts[i].y, `part ${i} at ${width}×${height}`).toBeGreaterThanOrEqual(parts[i - 1].y + parts[i - 1].height - 1);
    expect(parts[3].y + parts[3].height, `the slider and its hours at ${width}×${height}`).toBeLessThanOrEqual(view.y + view.height);
    expect(await card.evaluate(article => article.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('the slider moves a stay’s sun, words and sides together', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11));
  const card = await stayCard(page);
  const slider = card.getByRole('slider', { name: 'Time of day', exact: true });
  const west = card.locator('[data-building-side]').filter({ hasText: 'West side' });
  await expect(west).not.toHaveAttribute('data-lit', 'true');
  await slider.fill('14');
  await expect(card.getByRole('img', { name: /^Building from above at 2pm/ })).toBeVisible();
  await expect(card.locator('[data-scene-pill]')).toHaveText('2pm');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^At 2pm\s*Sun on the west and north sides$/);
  await expect(slider).toHaveAttribute('aria-valuetext', '2pm: Sun on the west and north sides');
  await expect(west).toHaveAttribute('data-lit', 'true');
  // After dark the picture is, too.
  await slider.fill('20');
  await expect(card.locator('[data-building-sun]')).toHaveAttribute('data-sky', 'night');
  await expect(card.locator('[data-venue-picture]')).toHaveAttribute('data-dark', 'true');
  await expect(card.locator('[data-outside-verdict]')).toHaveText(/^At 8pm\s*After dark$/);
  await expect(card.locator('[data-scene-title]')).toHaveText('The sun has set');
  await card.getByRole('button', { name: 'Back to now', exact: true }).click();
  await expect(slider).toBeFocused();
  await expect(slider).toHaveValue('11');
  await expect(card.locator('[data-scene-pill]')).toHaveText('Now');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('with another date picked, the picture, headline and sides show that date', async ({ page, baseURL }) => {
  const { errors } = await boot(page, baseURL, melbourne(11), { forecast: rainy });
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  const card = await openStay(page, STAY, { date: '2027-07-15' });
  await settled(card);
  const slider = card.getByRole('slider', { name: 'Time of day', exact: true });
  const pill = card.locator('[data-scene-pill]');
  const headline = card.locator('[data-outside-verdict]');
  // July's sun, whatever today's rain is doing.
  await expect(pill).toHaveText('Thu 15 Jul, 11am');
  await expect(headline).toHaveText(/^On Thu 15 Jul at 11am\s*Clear-sky sun on the east side$/);
  await expect(card.locator('[data-building-sun]')).toHaveAttribute('data-sky', 'day');
  await expect(card.locator('[data-building-side][data-lit]').filter({ hasText: 'East side' })).toHaveCount(1);
  await slider.fill('15');
  await expect(pill).toHaveText('Thu 15 Jul, 3pm');
  await expect(card.getByRole('img', { name: /^Building from above at 3pm/ })).toBeVisible();
  await expect(slider).toHaveAttribute('aria-valuetext', /^Thu 15 Jul, 3pm: /);
  // That day has no "now", and its hour isn't the app's: today's wind is still at 11am.
  await expect(card.getByRole('button', { name: 'Back to now', exact: true })).toHaveCount(0);
  await card.getByRole('button', { name: 'UV, air quality and wind comfort', exact: true }).click();
  await expect(card.getByRole('slider', { name: 'Wind hour', exact: true })).toHaveValue('11');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});
