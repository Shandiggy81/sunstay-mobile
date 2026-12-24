import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// One look for every chip, switch and button, so "this one is on" reads the same on every screen.
// The values are part 1 of docs/superpowers/specs/2026-12-18-one-look-design.md.
const WARM_EDGE = '1px solid rgb(236, 230, 217)';
const INK = 'rgb(15, 23, 42)', WHITE = 'rgb(255, 255, 255)', GOLD_WORDS = 'rgb(146, 64, 14)';
const CHIP_OFF = { background: WHITE, edge: WARM_EDGE, words: INK, text: '14px 600', height: 44, round: true, shadow: 'none' };
const CHIP_ON = { ...CHIP_OFF, background: 'rgb(254, 243, 199)', edge: '1px solid rgb(251, 191, 36)', words: GOLD_WORDS };
// The black button is the main thing to do, the white one comes second, and a small action is gold-brown words alone.
const MAIN = { background: INK, edge: 'none', words: WHITE, text: '14px 700', round: true, tall: true };
const SECOND = { ...MAIN, background: WHITE, edge: WARM_EDGE, words: GOLD_WORDS };
const SMALL = { ...MAIN, background: 'rgba(0, 0, 0, 0)', words: GOLD_WORDS };
const WARM_LINE = '1px solid rgb(241, 236, 226)';
const GOLD_PILL = 'rgb(252, 211, 77)';
/** The same day, raining: the list leads with cosy places, so "Clear all" is there before anyone picks a thing. */
const rainyDay = structuredClone(weather);
for (const [key, value] of [['precipitation', 1.6], ['weather_code', 63], ['cloud_cover', 100]]) {
  if (key in rainyDay.current) rainyDay.current[key] = value;
  rainyDay.hourly[key] = rainyDay.hourly.time.map(() => value);
}
const SWITCH = { track: 'rgb(246, 241, 230)', pill: [WHITE], sides: [`rgba(0, 0, 0, 0) ${INK} 14px 700 44px`] };

async function boot(page, baseURL, path = '/', forecast = weather) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    return route.abort('blockedbyclient');
  });
  await page.goto(path);
  // A shared venue link opens its card over the header, so there's no temperature to wait for.
  if (path === '/') await expect(page.getByText('23°', { exact: true }).first()).toBeVisible();
  return errors;
}

/** What a person sees: the control's surface, and the colour and size of the words inside it. */
const look = control => control.evaluate(el => {
  const css = getComputedStyle(el), box = el.getBoundingClientRect();
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let label = el;
  while (texts.nextNode()) {
    const parent = texts.currentNode.parentElement;
    if (texts.currentNode.textContent.trim() && !parent.closest('.sr-only, [aria-hidden=true]')) { label = parent; break; }
  }
  const words = getComputedStyle(label);
  return {
    background: css.backgroundColor, edge: `${css.borderTopWidth} ${css.borderTopStyle} ${css.borderTopColor}`,
    words: words.color, text: `${words.fontSize} ${words.fontWeight}`, height: Math.round(box.height),
    round: parseFloat(css.borderTopLeftRadius) >= box.height / 2, shadow: css.boxShadow,
  };
});
/** Every control in the list, so one odd one out is named and the rest still get checked. */
async function expectLook(controls, expected, where) {
  const count = await controls.count();
  expect(count, `${where}: none found`).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    expect.soft(await look(controls.nth(i)), `${where}: ${(await controls.nth(i).innerText()).replace(/\s+/g, ' ')}`).toEqual(expected);
  }
}

/** Buttons are 44px, or 52px at the foot of a sheet, so their height only has to be enough to tap. */
async function expectButton(control, expected, where) {
  const { background, edge, words, text, round, height } = await look(control);
  expect.soft({ background, edge: edge.startsWith('0px') ? 'none' : edge, words, text, round, tall: height >= 44 }, where).toEqual(expected);
}

/** A switch's track, the pill on its chosen side, and how its sides look (one line when they all match). */
const switchLook = control => control.evaluate(el => {
  const sides = [...el.querySelectorAll('button')];
  return {
    track: getComputedStyle(el).backgroundColor,
    pill: sides.filter(side => side.matches('[aria-pressed=true], [aria-selected=true]')).map(side => getComputedStyle(side, '::before').backgroundColor),
    sides: [...new Set(sides.map(side => {
      const css = getComputedStyle(side);
      return `${css.backgroundColor} ${css.color} ${css.fontSize} ${css.fontWeight} ${Math.round(side.getBoundingClientRect().height)}px`;
    }))],
  };
});
/** How far any side's icon and words come to its edges: below zero means they poke out. */
const switchRoom = control => control.evaluate(el => Math.min(...[...el.querySelectorAll('button')].map(side => {
  const inside = document.createRange();
  inside.selectNodeContents(side);
  const words = inside.getBoundingClientRect(), box = side.getBoundingClientRect();
  return Math.min(words.left - box.left, box.right - words.right);
})));
/** Everything on screen that says "cozy", and the names a screen reader says too. The app says "cosy". */
const cozyWords = page => page.evaluate(() => [...document.body.innerText.split('\n'), ...[...document.querySelectorAll('[aria-label]')].map(el => el.getAttribute('aria-label'))].filter(text => /cozy/i.test(text)));
const homeSwitch = scope => scope.getByRole('group', { name: 'Home sheet mode', exact: true });

const sheet = page => page.locator('.ss-mobile-sheet');
async function openManager(page, name) {
  const card = page.getByRole('article', { name, exact: true });
  await card.getByRole('button', { name: new RegExp(`^Run ${name}\\?`) }).click();
  const panel = page.getByRole('dialog', { name, exact: true });
  await expect(panel.getByRole('tab', { name: 'Today' })).toBeVisible();
  return panel;
}
async function openList(page) {
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await expect(sheet(page).getByRole('button', { name: /^Venue: / }).first()).toBeVisible();
}
async function openStays(page) {
  await openList(page);
  await experiences(sheet(page)).getByRole('button', { name: /^Sunny stays/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'Most sun', exact: true })).toBeVisible();
}
const experiences = scope => scope.getByRole('group', { name: 'Find an experience', exact: true });
const quickFilters = scope => scope.getByRole('group', { name: 'Quick filters', exact: true });

test('every choice chip looks the same, on and off, on a phone', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL);

  await page.locator('.ss-home-time > button').click();
  const time = page.getByRole('dialog', { name: 'Preview time', exact: true });
  await expectLook(time.getByRole('button', { name: 'Now', exact: true }), CHIP_ON, 'Time menu');
  await expectLook(time.getByRole('button', { name: /^(Lunch|Arvo|Golden hour|Fine-tune)/ }), CHIP_OFF, 'Time menu');
  await page.keyboard.press('Escape');

  await openList(page);
  await expectLook(experiences(sheet(page)).getByRole('button'), CHIP_OFF, 'List, experiences');
  await expectLook(quickFilters(sheet(page)).getByRole('button'), CHIP_OFF, 'List, quick filters');
  await experiences(sheet(page)).getByRole('button', { name: /^Cosy spots/ }).click();
  await expectLook(sheet(page).locator('.ss-home-list-chips [aria-pressed=true]'), CHIP_ON, 'List, chosen');
  await expectLook(sheet(page).getByRole('button', { name: /^Clear/ }), CHIP_OFF, 'List, clearing');

  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: /Filters/ });
  const picks = filters.locator('.ss-filter-quick-picks');
  await expectLook(picks.getByRole('button'), CHIP_OFF, 'Filters');
  await picks.getByRole('button', { name: 'Cafe', exact: true }).click();
  await expectLook(picks.getByRole('button', { name: 'Cafe', exact: true }), CHIP_ON, 'Filters, chosen');
  await filters.getByRole('button', { name: 'Close filters', exact: true }).click();
  await expectLook(quickFilters(sheet(page)).getByRole('button', { name: 'Cafe', exact: true }), CHIP_ON, 'List, chosen in Filters');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test("Stays' choices are the same chips", async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL);
  await openStays(page);
  const choice = name => sheet(page).getByRole('button', { name, exact: true });
  const pickDate = sheet(page).getByRole('button', { name: /, choose stay date$/ });
  await expectLook(choice('Most sun'), CHIP_ON, 'Stays, chosen');
  await expectLook(choice('Morning coffee'), CHIP_OFF, 'Stays');
  await expectLook(pickDate, CHIP_OFF, 'Stays, date');
  await pickDate.click();
  await expectLook(choice('Tomorrow'), CHIP_OFF, 'Stays, dates');
  await pickDate.click();
  // Rows: one to three can be compared; after that the rest are faded and don't respond.
  const compare = choice('Compare');
  await expectLook(compare.first(), CHIP_OFF, 'Row');
  for (let i = 0; i < 3; i++) await compare.nth(i).click();
  await expectLook(compare.first(), CHIP_ON, 'Row, chosen');
  await expect(sheet(page).getByRole('button', { name: 'Compare', exact: true, disabled: true }).first()).toHaveCSS('opacity', '0.45');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

for (const width of [390, 320]) {
  test(`Stays' choices share one row at ${width}px, and Compare comes into view`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    await boot(page, baseURL);
    await openStays(page);
    const row = sheet(page).locator('.ss-stay-row');
    await expect(row.getByRole('button')).toHaveText(['Morning', 'Sunset', 'Most sun', /^Today · .+/]);
    const seen = await row.evaluate(el => {
      const tops = [...el.querySelectorAll('button')].map(chip => Math.round(chip.getBoundingClientRect().top));
      return { rows: new Set(tops).size, sideways: document.documentElement.scrollWidth - innerWidth };
    });
    expect(seen).toEqual({ rows: 1, sideways: 0 });
    await sheet(page).getByRole('button', { name: 'Compare', exact: true }).first().click();
    await expect(row.getByRole('button', { name: 'Compare (1/3)', exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test("a hotel's name keeps to one line beside Compare where a phone has room for it", async ({ page, baseURL }) => {
  await boot(page, baseURL);
  await openStays(page);
  for (const hotel of ['Pan Pacific Melbourne', 'Quest St Kilda Bayside']) {
    const lines = await sheet(page).locator('.ss-vlc-name', { hasText: hotel })
      .evaluate(el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    expect.soft(lines, hotel).toBe(1);
  }
});

test('main buttons, second buttons and small actions look the same', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL);
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await chat.getByRole('textbox', { name: 'Message Sunny' }).fill('Hi');
  await expectButton(chat.getByRole('button', { name: 'Send', exact: true }), MAIN, "Sunny's Send");
  await chat.getByRole('button', { name: /^Close/ }).click();

  await openStays(page);
  await sheet(page).getByRole('button', { name: 'Compare', exact: true }).first().click();
  await expectButton(sheet(page).getByRole('button', { name: 'Compare (1/3)', exact: true }), SECOND, 'Stays, Compare (1/3)');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: /Filters/ });
  await expectButton(filters.getByRole('button', { name: /^Show \d+ venues?/ }), MAIN, 'Filters, Show venues');
  await expectButton(filters.getByRole('button', { name: 'Clear all', exact: true }), SMALL, 'Filters, Clear all');

  await page.goto('/?venue=dv-20');
  const venue = page.getByRole('article', { name: 'Mr Tulk', exact: true });
  await expectButton(venue.getByRole('link', { name: 'Get directions', exact: true }), MAIN, 'Venue, Get directions');
  await expectButton(venue.locator('.ss-venue-footer').getByRole('link', { name: 'Website', exact: true }), SECOND, 'Venue, Website');

  await page.goto('/?venue=dv-melb-stay-01');
  const stay = page.getByRole('article', { name: 'Pullman Melbourne City Centre', exact: true });
  await expectButton(stay.getByRole('link', { name: /^Visit property website/ }), MAIN, 'Stay, Visit property website');
  await expectButton(stay.getByRole('link', { name: /^Get directions/ }), SMALL, 'Stay, Get directions');

  await page.goto('/?report=dv-melb-stay-01');
  const report = page.getByRole('dialog', { name: 'Pullman Melbourne City Centre', exact: true });
  await expectButton(report.getByRole('button', { name: 'Share', exact: true }), MAIN, 'Sun report, Share');
  await expectButton(report.getByRole('button', { name: 'Back', exact: true }), SECOND, 'Sun report, Back');
  await expectButton(report.getByRole('button', { name: 'Print', exact: true }), SECOND, 'Sun report, Print');
  await expectButton(report.getByRole('button', { name: 'Today', exact: true }), SECOND, 'Sun report, Today');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('one thin warm line parts rows and sections', async ({ page, baseURL }) => {
  await boot(page, baseURL);
  const expectLine = async (part, where, side = 'bottom') => expect.soft(await part.evaluate((el, name) => {
    const css = getComputedStyle(el);
    return ['width', 'style', 'color'].map(part => css.getPropertyValue(`border-${name}-${part}`)).join(' ');
  }, side), where).toBe(WARM_LINE);
  await openList(page);
  await expectLine(sheet(page).locator('.ss-home-list-chips'), 'Under the chips');
  await expectLine(sheet(page).locator('.ss-venue-list-card').first(), 'Between venues', 'top');
  await page.goto('/?venue=dv-20');
  const panel = await openManager(page, 'Mr Tulk');
  await expectLine(panel.locator('.ss-partner-header'), "Under the manager's name");
  await expectLine(panel.locator('.ss-partner-tabs-bar'), "Under the manager's tabs");
});

for (const width of [390, 320]) {
  test(`the weather card keeps its icons inside its rounded corners at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    await boot(page, baseURL);
    const card = page.locator('.ss-home-weather-card');
    const room = await card.evaluate(el => {
      const edge = el.getBoundingClientRect();
      return Math.min(...[...el.querySelectorAll('img')].flatMap(img => { const box = img.getBoundingClientRect(); return [box.top - edge.top, edge.bottom - box.bottom]; }));
    });
    expect(room, 'space above and below the icons').toBeGreaterThanOrEqual(4);
  });
}

test("Sunny's replies are the same chips", async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL);
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await expectLook(chat.getByRole('group', { name: 'Quick replies' }).getByRole('button'), CHIP_OFF, 'Sunny');
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

/** Tab through a swipeable row. It cuts off whatever pokes out, so every chip's ring has to fit inside it. */
async function expectWholeRings(page, row) {
  const chips = row.getByRole('button');
  await chips.nth(1).focus();
  await page.keyboard.press('Shift+Tab');
  for (let i = 0; i < await chips.count(); i++) {
    if (i) await page.keyboard.press('Tab');
    await expect(chips.nth(i)).toBeFocused();
    const ring = await chips.nth(i).evaluate((el, view) => {
      const css = getComputedStyle(el), reach = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
      const box = el.getBoundingClientRect(), edge = view.getBoundingClientRect();
      return { shown: css.outlineStyle !== 'none', above: box.top - reach >= edge.top, below: box.bottom + reach <= edge.bottom, start: view.scrollLeft > 0 || box.left - reach >= edge.left };
    }, await row.elementHandle());
    expect.soft(ring, await chips.nth(i).innerText()).toEqual({ shown: true, above: true, below: true, start: true });
  }
}

test('a chip reached with the keyboard shows its whole focus ring', async ({ page, baseURL }) => {
  await boot(page, baseURL);
  await openList(page);
  await expectWholeRings(page, sheet(page).locator('.ss-home-list-chips'));
  await experiences(sheet(page)).getByRole('button', { name: /^Sunny stays/ }).click();
  await expectWholeRings(page, sheet(page).locator('.ss-stay-row'));
});

test("Sunny's replies show their whole focus ring too", async ({ page, baseURL }) => {
  await boot(page, baseURL);
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await expect(chat.getByRole('textbox', { name: 'Message Sunny' })).toBeFocused();
  await expectWholeRings(page, chat.getByRole('group', { name: 'Quick replies' }));
});

// On some phones a chip happens to end right at the screen's edge, so nothing looks cut off. The fade always says there's more.
test('every row you can swipe fades at its end, and the last chip comes clear of the fade', async ({ page, baseURL }) => {
  await boot(page, baseURL);
  const check = async (row, where) => expect.soft(await row.evaluate(el => {
    const css = getComputedStyle(el);
    el.scrollTo({ left: el.scrollWidth, behavior: 'instant' });
    const last = [...el.querySelectorAll('button')].pop().getBoundingClientRect();
    return { swipes: el.scrollWidth > el.clientWidth, fades: css.maskImage.includes('linear-gradient'), clear: last.right <= el.getBoundingClientRect().right - 31 };
  }), where).toEqual({ swipes: true, fades: true, clear: true });
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await check(chat.getByRole('group', { name: 'Quick replies' }), 'Sunny');
  await chat.getByRole('button', { name: /^Close/ }).click();
  await openList(page);
  await check(sheet(page).locator('.ss-home-list-chips'), 'List');
  await experiences(sheet(page)).getByRole('button', { name: /^Sunny stays/ }).click();
  await check(sheet(page).locator('.ss-stay-row'), 'Stays');
});

test('the time menu keeps its choices inside, in two rows, on the narrowest phones', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await boot(page, baseURL);
  await page.locator('.ss-home-time > button').click();
  const menu = page.getByRole('dialog', { name: 'Preview time', exact: true });
  const edge = await menu.boundingBox();
  const rows = new Set();
  for (const choice of await menu.getByRole('button').all()) {
    const box = await choice.boundingBox();
    expect.soft(box.x + box.width, await choice.innerText()).toBeLessThanOrEqual(edge.x + edge.width - 8);
    rows.add(Math.round(box.y));
  }
  expect(rows.size, 'rows').toBe(2);
});

test('every switch looks the same', async ({ page, baseURL }) => {
  const errors = await boot(page, baseURL, '/?venue=dv-20');
  const panel = await openManager(page, 'Mr Tulk');
  expect.soft(await switchLook(panel.getByRole('tablist', { name: 'Partner preview sections' })), "The manager's tabs").toEqual(SWITCH);
  expect.soft(await switchLook(panel.getByRole('group', { name: 'Partner preview view' })), 'Edit and Guest view').toEqual(SWITCH);
  await page.goto('/');
  expect.soft(await switchLook(homeSwitch(page.locator('.ss-home-sheet-peek'))), 'Home, list closed').toEqual(SWITCH);
  await openList(page);
  expect.soft(await switchLook(homeSwitch(sheet(page))), 'Home, list open').toEqual(SWITCH);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test('people read "Cosy", never "Cozy"', async ({ page, baseURL }) => {
  await boot(page, baseURL);
  await openList(page);
  await experiences(sheet(page)).getByRole('button').nth(1).click();
  expect.soft(await cozyWords(page), 'List').toEqual([]);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: /Filters/ });
  await filters.getByRole('button', { name: /^Sun & comfort/ }).click();
  await expect.soft(filters.getByRole('button', { name: 'Cosy & covered', exact: true })).toBeVisible({ timeout: 2000 });
  expect.soft(await cozyWords(page), 'Filters').toEqual([]);

  // Mr Tulk's stored tags include "Cozy".
  await page.goto('/?venue=dv-20');
  const panel = await openManager(page, 'Mr Tulk');
  await panel.getByRole('tab', { name: 'Listing' }).click();
  await panel.locator('[data-partner-row="tags"]').click();
  await expect.soft(panel.getByRole('button', { name: 'Remove Cosy', exact: true })).toBeVisible({ timeout: 2000 });
  expect.soft(await cozyWords(page), "The manager's tags").toEqual([]);
});

for (const width of [390, 375, 320]) {
  test(`After Dark fits inside its switch at ${width}px, and keeps its gold pill`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    await boot(page, baseURL);
    expect.soft(await switchRoom(homeSwitch(page.locator('.ss-home-sheet-peek'))), 'Sun, list closed').toBeGreaterThanOrEqual(4);
    await openList(page);
    expect.soft(await switchRoom(homeSwitch(sheet(page))), 'Sun, list open').toBeGreaterThanOrEqual(4);
    await homeSwitch(sheet(page)).getByRole('button', { name: 'After Dark', exact: true }).click();
    const dark = homeSwitch(page.locator('.ss-mobile-sheet--after-dark'));
    expect.soft(await switchRoom(dark), 'After Dark').toBeGreaterThanOrEqual(4);
    expect((await switchLook(dark)).pill).toEqual([GOLD_PILL]);
  });
}

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 1000 }, isMobile: false, hasTouch: false });

  test('every choice chip looks the same, on and off', async ({ page, baseURL }) => {
    const errors = await boot(page, baseURL);
    const column = page.locator('.ss-sidebar');
    const types = column.getByRole('group', { name: 'Venue types', exact: true });
    const comfort = column.locator('.ss-quick-filter-row .ss-chip');
    await expectLook(experiences(column).getByRole('button'), CHIP_OFF, 'Experiences');
    await expectLook(types.getByRole('button'), CHIP_OFF, 'Venue types');
    await expectLook(comfort, CHIP_OFF, 'Cosy and Sunny');
    await experiences(column).getByRole('button', { name: /^Cosy spots/ }).click();
    expect.soft(await cozyWords(page), 'Says "cozy"').toEqual([]);
    await comfort.filter({ hasText: 'Sunny' }).click();
    await expectLook(comfort, CHIP_ON, 'Cosy and Sunny, chosen');
    await types.getByRole('button', { name: 'Stays', exact: true }).click();
    await expectLook(types.getByRole('button', { name: 'Stays', exact: true }), CHIP_ON, 'Venue types, chosen');
    await experiences(column).getByRole('button', { name: /^Sunset drinks/ }).click();
    await expectLook(experiences(column).getByRole('button', { name: /^Sunset drinks/ }), CHIP_ON, 'Experiences, chosen');
    await expectLook(column.getByRole('button', { name: 'Clear experience', exact: true }), CHIP_OFF, 'Clearing');
    await expectButton(column.getByRole('button', { name: 'Clear all', exact: true }), SMALL, 'Clear all');
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });

  test('the chip groups line up, with the same space between them', async ({ page, baseURL }) => {
    await boot(page, baseURL);
    const column = page.locator('.ss-sidebar');
    const groups = [experiences(column), column.getByRole('group', { name: 'Venue types', exact: true }), column.locator('.ss-quick-filter-row')];
    const boxes = await Promise.all(groups.map(group => group.getByRole('button').evaluateAll(chips => {
      const all = chips.map(chip => chip.getBoundingClientRect());
      return { left: all[0].left, top: all[0].top, bottom: Math.max(...all.map(box => box.bottom)) };
    })));
    expect.soft(boxes.map(box => box.left), 'from the left').toEqual([16, 16, 16]);
    expect(boxes.slice(1).map((box, i) => Math.round(box.top - boxes[i].bottom)), 'between groups').toEqual([8, 8]);
  });

  test('a long list is counted the way a phone counts it', async ({ page, baseURL }) => {
    await boot(page, baseURL);
    const places = Array.from({ length: 1087 }, (_, i) => ({ id: `place-${i}`, venueName: `Place ${i}`, lat: -37.81, lng: 144.96, typeCategory: 'Cafe' }));
    // A thousand at a time, as the real one answers.
    await page.route('**/rest/v1/venues?*', route => {
      const asked = new URL(route.request().url()).searchParams, from = Number(asked.get('offset'));
      return route.fulfill({ json: places.slice(from, from + Number(asked.get('limit'))) });
    });
    await page.reload();
    await expect(page.locator('.ss-sidebar-count')).toContainText('1,087 venues');
  });

  test('every switch looks the same', async ({ page, baseURL }) => {
    await boot(page, baseURL, '/?venue=dv-20');
    const home = homeSwitch(page.locator('.ss-sidebar'));
    expect.soft(await switchLook(home), 'Home').toEqual(SWITCH);
    const widths = await home.getByRole('button').evaluateAll(sides => sides.map(side => Math.round(side.getBoundingClientRect().width)));
    expect.soft(widths[0], 'two equal halves').toBe(widths[1]);
    const panel = await openManager(page, 'Mr Tulk');
    expect.soft(await switchLook(panel.getByRole('tablist', { name: 'Partner preview sections' })), "The manager's tabs").toEqual(SWITCH);
  });

  test("every one of Stays' choices shows without swiping", async ({ page, baseURL }) => {
    await boot(page, baseURL);
    const column = page.locator('.ss-sidebar');
    await experiences(column).getByRole('button', { name: /^Sunny stays/ }).click();
    const row = column.locator('.ss-stay-row');
    await expectLook(row.getByRole('button', { name: 'Most sun', exact: true }), CHIP_ON, 'Stays, chosen');
    await column.getByRole('button', { name: 'Compare', exact: true }).first().click();
    await expect(row.getByRole('button')).toHaveCount(5);
    const hidden = await row.evaluate(el => el.scrollWidth - el.clientWidth);
    expect(hidden, 'hidden to the right').toBe(0);
  });
});

// Laptops are short: the window is often under 800px tall, and the column's chips take most of that.
for (const [width, height, reducedMotion] of [[1366, 657, 'no-preference'], [1280, 800, 'reduce']]) {
  test.describe(`on a ${width}×${height} laptop`, () => {
    test.use({ viewport: { width, height }, isMobile: false, hasTouch: false, reducedMotion });
    const row = (page, n) => page.locator('.ss-sidebar .ss-venue-list-card').nth(n);
    test.beforeEach(({ page }) => page.addInitScript(() => sessionStorage.setItem('splashShown', 'true')));
    // Once the column has stopped moving.
    const expectInView = async (page, target, name) => {
      await page.waitForFunction(() => new Promise(done => {
        const column = document.querySelector('.ss-sidebar');
        let last = -1, still = 0;
        const look = () => { still = column.scrollTop === last ? still + 1 : 0; last = column.scrollTop; still > 20 ? done(true) : requestAnimationFrame(look); };
        look();
      }));
      await expect(target, name).toBeInViewport({ ratio: 1 });
    };

    for (const [day, forecast] of [['sunny', weather], ['rainy', rainyDay]]) {
      test(`the first venue shows without scrolling on a ${day} day`, async ({ page, baseURL }) => {
        await boot(page, baseURL, '/', forecast);
        await expect(page.locator('.ss-sidebar').getByRole('button', { name: 'Clear all', exact: true })).toHaveCount(day === 'rainy' ? 1 : 0);
        const name = row(page, 0).locator('.ss-vlc-name');
        await expect(name).toBeVisible();
        await expect(name).toBeInViewport({ ratio: 1 });
      });
    }

    test('the note beside the count opens in full, wherever the column is', async ({ page, baseURL }) => {
      await boot(page, baseURL);
      const column = page.locator('.ss-sidebar'), about = column.getByRole('button', { name: 'About this map preview', exact: true });
      const note = column.getByRole('dialog', { name: 'About this map preview', exact: true });
      await expect(row(page, 0)).toBeVisible();
      await about.click();
      await expect(note).toBeInViewport({ ratio: 1 });
      await about.click();
      // Scrolled until the note's button is the first thing under the header.
      await column.evaluate(el => { el.scrollTop += el.querySelector('.ss-home-info > button').getBoundingClientRect().top - el.getBoundingClientRect().top; });
      await about.click();
      const hidden = await note.evaluate(el => el.closest('.ss-sidebar').getBoundingClientRect().top - el.getBoundingClientRect().top);
      expect(hidden, 'under the header').toBeLessThanOrEqual(0);
      await expect(note).toBeInViewport({ ratio: 1 });
    });

    test('the mouse wheel reaches the list, and the chips again', async ({ page, baseURL }) => {
      await boot(page, baseURL);
      // Over the foot of the column, where the list starts.
      await page.mouse.move(200, height - 40);
      const wheelTo = (target, step, where) => expect(async () => {
        await page.mouse.wheel(0, step);
        await expect(target).toBeInViewport({ ratio: 1, timeout: 250 });
      }, where).toPass({ timeout: 6000 });
      await wheelTo(row(page, 1), 150, 'Two venues');
      await wheelTo(experiences(page.locator('.ss-sidebar')).getByRole('button').first(), -400, 'Back to the chips');
      await experiences(page.locator('.ss-sidebar')).getByRole('button', { name: /^Sunny stays/ }).click();
      await page.mouse.move(200, height - 40);
      await wheelTo(row(page, 1), 150, 'Two stays');
    });

    test('picking an experience shows its first result', async ({ page, baseURL }) => {
      await boot(page, baseURL);
      for (const name of [/^Sunny stays/, /^Cosy spots/]) {
        await experiences(page.locator('.ss-sidebar')).getByRole('button', { name }).click();
        await expectInView(page, row(page, 0), String(name));
      }
    });

    test("a chosen venue's row is in view when its card closes", async ({ page, baseURL }) => {
      await boot(page, baseURL);
      // The sun graph arrives a moment after its row, and makes the row taller.
      await expect(row(page, 0).locator('[data-row-sun="ready"]')).toBeVisible();
      // The row cut off at the foot of the window moves up, and only as far as it needs to.
      await page.mouse.click(200, height - 20);
      const cut = await page.getByRole('article').getAttribute('aria-label');
      await page.getByRole('article').getByRole('button', { name: /^Close/ }).click();
      const cutRow = page.locator('.ss-sidebar .ss-venue-list-card').filter({ hasText: cut });
      await expectInView(page, cutRow, cut);
      expect(await cutRow.evaluate(el => el.closest('.ss-sidebar').getBoundingClientRect().bottom - el.getBoundingClientRect().bottom), 'space under it').toBeLessThanOrEqual(12);
      // A venue far down the list. The list catches up with a search in 0.2 seconds, long before a person could close the card.
      const farRow = page.locator('.ss-sidebar .ss-venue-list-card').filter({ hasText: 'Wonderland Bar' });
      await page.getByRole('combobox', { name: 'Search venues', exact: true }).fill('bar');
      await page.getByRole('option', { name: /^Wonderland Bar/ }).click();
      await expect(farRow).toBeAttached();
      await page.getByRole('article', { name: 'Wonderland Bar', exact: true }).getByRole('button', { name: /^Close/ }).click();
      await expectInView(page, farRow, 'Wonderland Bar');
    });
  });
}
