import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';

// One look for every chip, switch and button, so "this one is on" reads the same on every screen.
// The values are part 1 of docs/superpowers/specs/2026-12-18-one-look-design.md.
const WARM_EDGE = '1px solid rgb(236, 230, 217)';
const INK = 'rgb(15, 23, 42)', WHITE = 'rgb(255, 255, 255)', GOLD_WORDS = 'rgb(146, 64, 14)';
const CHIP_OFF = { background: WHITE, edge: WARM_EDGE, words: INK, text: '14px 600', height: 44, round: true, shadow: 'none' };
const CHIP_ON = { ...CHIP_OFF, background: 'rgb(254, 243, 199)', edge: '1px solid rgb(251, 191, 36)', words: GOLD_WORDS };

async function boot(page, baseURL, path = '/') {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
    return route.abort('blockedbyclient');
  });
  await page.goto(path);
  await expect(page.getByText('23°', { exact: true }).first()).toBeVisible();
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

const sheet = page => page.locator('.ss-mobile-sheet');
async function openList(page) {
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await expect(sheet(page).getByRole('button', { name: /^Venue: / }).first()).toBeVisible();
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
  await experiences(sheet(page)).getByRole('button', { name: /^Co[sz]y spots/ }).click();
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
});

test("Sunny's replies show their whole focus ring too", async ({ page, baseURL }) => {
  await boot(page, baseURL);
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await expect(chat.getByRole('textbox', { name: 'Message Sunny' })).toBeFocused();
  await expectWholeRings(page, chat.getByRole('group', { name: 'Quick replies' }));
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

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 1000 }, isMobile: false, hasTouch: false });

  test('every choice chip looks the same, on and off', async ({ page, baseURL }) => {
    const errors = await boot(page, baseURL);
    const column = page.locator('.ss-sidebar');
    const types = column.getByRole('group', { name: 'Venue types', exact: true });
    const comfort = column.locator('.ss-quick-filter-row').getByRole('button');
    await expectLook(experiences(column).getByRole('button'), CHIP_OFF, 'Experiences');
    await expectLook(types.getByRole('button'), CHIP_OFF, 'Venue types');
    await expectLook(comfort, CHIP_OFF, 'Cosy and Sunny');
    await experiences(column).getByRole('button', { name: /^Co[sz]y spots/ }).click();
    await comfort.filter({ hasText: 'Sunny' }).click();
    await expectLook(comfort, CHIP_ON, 'Cosy and Sunny, chosen');
    await types.getByRole('button', { name: 'Stays', exact: true }).click();
    await expectLook(types.getByRole('button', { name: 'Stays', exact: true }), CHIP_ON, 'Venue types, chosen');
    await experiences(column).getByRole('button', { name: /^Sunset drinks/ }).click();
    await expectLook(experiences(column).getByRole('button', { name: /^Sunset drinks/ }), CHIP_ON, 'Experiences, chosen');
    await expectLook(column.getByRole('button', { name: 'Clear experience', exact: true }), CHIP_OFF, 'Clearing');
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
});
