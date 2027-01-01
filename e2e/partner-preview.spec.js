import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { SHORT_STAY_FIXTURE } from './fixtures/shortStay.js';
import { demoVenues } from '../src/data/demoVenues.js';
import { weather as sunny } from './fixtures/weather.js';

// Monday 19 October 2026, Melbourne daylight time (UTC+11).
const melbourne = (hour, minute = 0) => new Date(Date.UTC(2026, 9, 19, hour - 11, minute));
const SPECIAL = 'Mulled wine $12 from 5pm';

// Overcast, then rain from 6pm on the 19th.
const rainy = structuredClone(sunny);
Object.assign(rainy.current, { temperature_2m: 15, apparent_temperature: 13, cloud_cover: 90, weather_code: 3 });
rainy.hourly.time.forEach((time, i) => {
  const wet = time.startsWith('2026-10-19') && Number(time.slice(11, 13)) >= 18;
  rainy.hourly.temperature_2m[i] = 14;
  rainy.hourly.weather_code[i] = wet ? 63 : 3;
  rainy.hourly.cloud_cover[i] = wet ? 100 : 90;
  rainy.hourly.precipitation_probability[i] = wet ? 80 : 10;
  rainy.hourly.precipitation[i] = wet ? 1.4 : 0;
});

async function openPartnerPreview(page, baseURL, { venue, name, now, forecast, rows = null, venues = null, hold = null }) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (forecast && url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') {
      await hold;
      return route.fulfill({ json: forecast });
    }
    // Venue readings (venues_in_bbox rows) only when a test supplies them.
    if (rows && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rpc/venues_in_bbox')) return route.fulfill({ json: rows });
    // Venue rows only when a test supplies them (the demo list plus a short-stay home).
    if (venues && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rest/v1/venues')) {
      const id = url.searchParams.get('id');
      return route.fulfill({ json: id ? venues.filter(v => id === 'eq.' + v.id) : venues });
    }
    // Venues stay on the demo list; nothing else leaves the browser (no forecast when `forecast` is null).
    return route.abort('blockedbyclient');
  });
  await page.goto(`/?venue=${venue}`);
  const card = page.getByRole('article', { name, exact: true });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: new RegExp(`^Run ${name}\\?`) }).click();
  const panel = page.getByRole('dialog', { name, exact: true });
  // Every partner type opens on the Today tab.
  await expect(panel.getByRole('tab', { name: 'Today' })).toHaveAttribute('aria-selected', 'true');
  return { errors, card, panel };
}

// The app's card and the preview's card are on the page together: every id once, and each
// card's labels, descriptions and controls resolve inside that same card.
async function expectOwnIds(page, name) {
  const audit = await page.evaluate(venueName => {
    const counts = {};
    for (const element of document.querySelectorAll('[id]')) counts[element.id] = (counts[element.id] ?? 0) + 1;
    const cards = [document.querySelector(`#root [aria-label="${venueName} details"]`),
      document.querySelector(`[role="region"][aria-label="${venueName} guest card preview"]`)];
    const strays = [];
    let checked = 0;
    for (const card of cards) {
      if (!card) { strays.push('card not mounted'); continue; }
      for (const element of card.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls], label[for]')) {
        const ids = element.matches('label[for]') ? [element.htmlFor]
          : ['aria-labelledby', 'aria-describedby', 'aria-controls'].flatMap(name => (element.getAttribute(name) ?? '').split(/\s+/)).filter(Boolean);
        for (const id of ids) {
          checked += 1;
          if (!card.contains(document.getElementById(id))) strays.push(id);
        }
      }
    }
    return { duplicates: Object.keys(counts).filter(id => counts[id] > 1), strays, checked };
  }, name);
  expect(audit.duplicates).toEqual([]);
  expect(audit.strays).toEqual([]);
  expect(audit.checked).toBeGreaterThan(5);
}

async function expectTouchTargets(locator) {
  for (const box of await locator.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()))) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
}

// What the editor shows: no text under 12px, and nothing scrolls sideways.
async function expectReadableEditor(panel) {
  const audit = await panel.locator('.ss-partner-content').evaluate(content => {
    const small = [];
    for (const element of content.querySelectorAll('*')) {
      if (!element.getClientRects().length) continue;
      const text = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent.trim()).join('');
      if (text && parseFloat(getComputedStyle(element).fontSize) < 12) small.push(`${element.tagName} ${element.getAttribute('class') ?? ''}: ${text.slice(0, 30)}`);
    }
    return { small, sideways: content.scrollWidth - content.clientWidth };
  });
  expect(audit.small).toEqual([]);
  expect(audit.sideways).toBeLessThanOrEqual(0);
}

test('sunny lunch: the next service, a special in its sheet, and the real guest card one tap away at 390×844', async ({ page, baseURL }) => {
  const { errors, card, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: sunny });
  const today = panel.getByRole('tabpanel', { name: 'Today' });
  // The venue's own picture, with its hours on it, then the service's weather as the answer.
  await expect(panel.locator('[data-partner-picture] [data-clay-scene]').first()).toBeVisible();
  await expect(panel.locator('[data-partner-open]')).toHaveText('Open now · until 5pm');
  await expect(today.getByRole('heading', { name: 'Sunny through service', exact: true })).toBeVisible();
  await expect(today).toContainText('23° and dry.');
  await expect(today).toContainText('Hours from your listing · Open-Meteo forecast updated just now');
  await expect(today.locator('[data-partner-fact]')).toHaveCount(3);
  // One line under the name says what this is and where changes go, instead of the editor's "Preview only" pills.
  // (The guest view keeps its own pill.)
  await expect(panel.locator('.ss-partner-subtitle')).toHaveText(/ · Preview, saved on this phone$/);
  const editor = panel.locator('.ss-partner-header, .ss-partner-content');
  await expect(editor.getByText('Preview only', { exact: true })).toHaveCount(0);
  await expect(editor.getByText('until partner editing launches')).toHaveCount(0);
  await expectTouchTargets(panel.locator('[role="tab"], .ss-partner-todo button, .ss-partner-viewbar button'));

  // The special opens in a sheet in place of the tabs, and saves on this device as it's typed.
  const task = panel.getByRole('button', { name: /^Add a special/ });
  await task.click();
  const sheet = panel.locator('[data-partner-sheet="special"]');
  await expect(sheet.getByRole('heading', { name: 'Special', exact: true })).toBeFocused();
  await expect(panel.getByRole('tablist')).toBeHidden();
  await panel.getByLabel('What’s on special?').fill(SPECIAL);
  await expect(panel.getByText('Saved on this device · Preview only')).toBeVisible();

  // One tap to the guest card itself, scrolled to the special.
  const viewSwitch = panel.getByRole('group', { name: 'Partner preview view' });
  await viewSwitch.getByRole('button', { name: 'Guest view' }).tap();
  const guest = panel.getByRole('region', { name: 'Mr Tulk guest card preview' });
  await expect(guest).toBeVisible();
  // The jump lands on the preview's own Specials, labelled by its own heading.
  const specials = guest.getByRole('region', { name: 'Specials', exact: true });
  await expect(specials).toContainText(SPECIAL);
  await expect(specials).toContainText('From the partner preview on this device');
  await expect(specials).toBeInViewport();
  await expect(panel.getByLabel('What’s on special?')).toBeHidden();
  await expectOwnIds(page, 'Mr Tulk');
  // With the weather detail open in both cards, each toggle still points at its own panel.
  await page.getByRole('dialog', { name: 'Mr Tulk details' }).getByRole('button', { name: 'UV, air quality and wind comfort' }).evaluate(button => button.click());
  await guest.getByRole('button', { name: 'UV, air quality and wind comfort' }).click();
  await expectOwnIds(page, 'Mr Tulk');

  // Back to editing: the sheet and the draft are kept, and Done returns to the task that opened it.
  await viewSwitch.getByRole('button', { name: 'Edit' }).tap();
  await expect(panel.getByLabel('What’s on special?')).toHaveValue(SPECIAL);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(panel.locator('[data-partner-sheet]')).toHaveCount(0);
  await expect(panel.locator('[data-partner-progress]')).toHaveText('2 of 3 done');
  // The same to-do, now done, has focus back.
  const added = panel.getByRole('button', { name: /^Special added/ });
  await expect(added).toBeFocused();
  await expect(added).toContainText(`“${SPECIAL}”`);

  // The heating answer, in its own sheet, reaches the same guest card.
  await panel.getByRole('button', { name: /^Fix your heating info/ }).click();
  await panel.locator('[data-partner-sheet="heating"]').getByRole('radio', { name: /No, our heating is indoors only/ }).check();
  await viewSwitch.getByRole('button', { name: 'Guest view' }).tap();
  // The card names a warm indoor space twice (a chip up top and Good to know).
  await expect(guest.getByText('Outdoor heaters', { exact: true })).toHaveCount(0);
  await expect(guest.locator('.ss-venue-fact').filter({ hasText: /^Warm indoor space$/ })).toHaveCount(1);
  await expect(panel.getByText('Off your card in this preview:')).toBeVisible();

  // Closing keeps it all on this device; guests' card underneath still shows the listing.
  await panel.getByRole('button', { name: 'Close partner preview' }).click();
  await expect(card.locator('.ss-venue-fact').filter({ hasText: /^Outdoor heaters$/ })).toHaveCount(1);
  await card.getByRole('button', { name: /^Run Mr Tulk\?/ }).click();
  await panel.getByRole('button', { name: /^Special added/ }).click();
  await expect(panel.getByLabel('What’s on special?')).toHaveValue(SPECIAL);
  await panel.getByRole('button', { name: 'Done' }).click();
  await panel.getByRole('button', { name: /^Heating info fixed/ }).click();
  await expect(panel.getByRole('radio', { name: /No, our heating is indoors only/ })).toBeChecked();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test('tabs: arrow keys move between Today, Sun and Listing, and Escape closes a sheet before the preview', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-18', name: 'The Corner Hotel', now: melbourne(12, 15), forecast: sunny });
  const tablist = panel.getByRole('tablist', { name: 'Partner preview sections' });
  await expect(tablist.getByRole('tab')).toHaveText(['Today', 'Sun', 'Listing']);
  const [todayTab, sunTab, listingTab] = ['Today', 'Sun', 'Listing'].map(name => tablist.getByRole('tab', { name }));
  // Right now is on Today: one group of switches per area, each a full-size target.
  const rightNow = panel.getByRole('tabpanel', { name: 'Today' }).getByRole('region', { name: 'Right now' });
  await expect(rightNow.getByRole('group')).toHaveCount(2);
  await expectTouchTargets(rightNow.getByRole('switch'));
  await todayTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(sunTab).toBeFocused();
  await expect(sunTab).toHaveAttribute('aria-selected', 'true');
  await expect(todayTab).toHaveAttribute('aria-selected', 'false');
  await expect(panel.getByRole('tabpanel', { name: 'Today' })).toBeHidden();

  // The Sun tab is the guest card's day: its answer and slider, which the picture at the top follows.
  const sun = panel.getByRole('tabpanel', { name: 'Sun' });
  await expect(sun.getByRole('heading', { name: 'Your sun today' })).toBeVisible();
  await expect(sun.locator('[data-outside-today]')).toBeVisible();
  await expect(sun.locator('[data-day-sun]')).toBeVisible();
  await expect(sun.locator('[data-scene-pill]').first()).toBeVisible();
  await expect(panel.locator('[data-partner-open]')).toBeVisible();
  const picture = panel.locator('[data-partner-picture] [data-clay-scene]').first();
  const nowPicture = await picture.getAttribute('aria-label');
  await sun.getByRole('slider', { name: 'Time of day' }).fill('19');
  await expect(picture).not.toHaveAttribute('aria-label', nowPicture);
  // The tag is about now, so it goes while another hour is picked.
  await expect(panel.locator('[data-partner-open]')).toHaveCount(0);
  await sun.getByRole('button', { name: 'Back to now' }).click();
  await expect(picture).toHaveAttribute('aria-label', nowPicture);
  await expect(panel.locator('[data-partner-open]')).toBeVisible();
  await sunTab.focus();
  // The wind section sits under the day, as on the guest card.
  await expect(sun.locator('[data-wind-today]')).toBeVisible();
  await expect(sun.getByRole('slider', { name: 'Wind hour', exact: true })).toBeVisible();
  // No manual sun switch: staff can't override the modelled sun.
  await expect(sun.getByRole('switch')).toHaveCount(0);

  await page.keyboard.press('End');
  await expect(listingTab).toBeFocused();
  await expect(listingTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(todayTab).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(listingTab).toBeFocused();
  await page.keyboard.press('Home');
  await expect(todayTab).toHaveAttribute('aria-selected', 'true');

  // Escape closes an open sheet first, back on the row that opened it; the next Escape closes the preview.
  await listingTab.click();
  const row = panel.locator('[data-partner-row="tags"]');
  await row.click();
  await expect(panel.locator('[data-partner-sheet="tags"]').getByRole('heading', { name: 'Your venue’s tags' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel.locator('[data-partner-sheet]')).toHaveCount(0);
  await expect(row).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test('right now: one tap posts an update for one area, both cards show it with its times, and it ends by itself', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-18', name: 'The Corner Hotel', now: melbourne(17, 5), forecast: sunny });
  // The app's own card, behind the preview (its article shares the venue's name with the preview's card).
  const card = page.getByRole('dialog', { name: 'The Corner Hotel details' });
  const rightNow = panel.getByRole('tabpanel', { name: 'Today' }).getByRole('region', { name: 'Right now' });
  const garden = rightNow.getByRole('group', { name: 'Beer garden · Open-air' });
  // Updates go with the kind of area: no umbrellas inside, and no fireplace or fire pit the listing doesn't have.
  await expect(rightNow.getByRole('group', { name: 'Main room · Inside' }).getByRole('switch')).toHaveText(['Air con on Off']);
  await expect(garden.getByRole('switch')).toHaveText(['Heaters on Off', 'Umbrellas up Off', 'Sun on seating Off (30 minutes per update)', 'Sheltered seating available Off']);
  const guestBox = rightNow.getByRole('status');
  await expect(guestBox).toContainText('Nothing right now.');
  await expectTouchTargets(rightNow.locator('select, [role="switch"]'));

  await rightNow.getByLabel('New updates last').selectOption({ label: '1 hour' });
  const heaters = garden.getByRole('switch', { name: /^Heaters on/ });
  await heaters.click();
  await expect(heaters).toHaveAttribute('aria-checked', 'true');
  await expect(heaters).toContainText('Until 6:05pm');
  await expect(guestBox).toContainText('Heaters on · Beer garden');
  await expect(guestBox).toContainText('Updated 5:05pm · until 6:05pm');
  const sun = garden.getByRole('switch', { name: /^Sun on seating/ });
  await sun.click();
  await expect(sun).toContainText('Until 5:35pm');
  await garden.getByRole('switch', { name: /^Umbrellas up/ }).click();
  await sun.click();
  await expect(guestBox).not.toContainText('Sun on seating');
  await sun.click();
  await expect(guestBox).toContainText('Preview only');

  // Air con on, then off again before it ends.
  const aircon = rightNow.getByRole('switch', { name: /^Air con on/ });
  await aircon.click();
  await expect(guestBox).toContainText('Air con on · Main room');
  await aircon.click();
  await expect(aircon).toHaveAttribute('aria-checked', 'false');
  await expect(guestBox).not.toContainText('Air con on');

  // The preview's guest card and the app's own card behind it say what's on, where, until when, and where it came from.
  const viewSwitch = panel.getByRole('group', { name: 'Partner preview view' });
  await viewSwitch.getByRole('button', { name: 'Guest view' }).tap();
  const guest = panel.getByRole('region', { name: 'The Corner Hotel guest card preview' });
  for (const where of [guest, card]) {
    const note = where.locator('.ss-venue-live-note');
    await expect(note).toContainText('Heaters on · Beer garden');
    await expect(note).toContainText('Sun on seating · Beer garden');
    await expect(note).toContainText('Umbrellas up · Beer garden');
    await expect(note).toContainText('Updated 5:05pm · until 6:05pm');
    await expect(note).toContainText('Partner preview on this device');
    await expect(note).not.toContainText('Set by the venue');
  }

  // An hour on it has ended by itself, worked out again when the page comes back to the screen.
  await page.clock.setFixedTime(melbourne(18, 6));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(guest.locator('.ss-venue-live-note')).toHaveCount(0);
  await expect(card.locator('.ss-venue-live-note')).toHaveCount(0);
  await viewSwitch.getByRole('button', { name: 'Edit' }).tap();
  await expect(heaters).toHaveAttribute('aria-checked', 'false');
  expect(errors).toEqual([]);
});

test('areas and menu: each area’s way in and rules, and menu options kept apart from allergies, on the guest card', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-18', name: 'The Corner Hotel', now: melbourne(17, 5), forecast: sunny });
  // An update already running follows its area when the manager renames it.
  const rightNow = panel.getByRole('tabpanel', { name: 'Today' }).getByRole('region', { name: 'Right now' });
  await rightNow.getByRole('group', { name: 'Beer garden · Open-air' }).getByRole('switch', { name: /^Umbrellas up/ }).click();

  await panel.getByRole('tab', { name: 'Listing' }).click();
  const areasRow = panel.locator('[data-partner-row="areas"]');
  await expect(areasRow).toContainText('Not set up yet');
  await areasRow.click();
  const sheet = panel.locator('[data-partner-sheet="areas"]');
  await expect(sheet.getByRole('heading', { name: 'Areas' })).toBeFocused();
  const [inside, outside] = [sheet.getByRole('group', { name: 'Area 1' }), sheet.getByRole('group', { name: 'Area 2' })];
  await expect(inside.getByLabel('Area name')).toHaveValue('Main room');
  await expect(outside.getByLabel('Area name')).toHaveValue('Beer garden');
  await inside.getByRole('group', { name: 'Way in to the seating, from the street' }).getByRole('button', { name: 'Step-free' }).click();
  await inside.getByRole('group', { name: 'Kids' }).getByRole('button', { name: '18+ only' }).click();
  await outside.getByLabel('Area name').fill('Back beer garden');
  await outside.getByRole('group', { name: 'Way in to the seating, from the street' }).getByRole('button', { name: 'Steps', exact: true }).click();
  await outside.getByLabel('How many steps').fill('3');
  await outside.getByRole('group', { name: 'Dogs' }).getByRole('button', { name: 'Dogs welcome' }).click();
  await outside.getByRole('group', { name: 'Prams' }).getByRole('button', { name: 'Room for prams' }).click();
  await expectTouchTargets(sheet.locator('form button:visible, form input:visible'));
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Saved on this device');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(areasRow).toContainText('Main room · Back beer garden · rules for 2');

  const menuRow = panel.locator('[data-partner-row="menu"]');
  await menuRow.click();
  const menu = panel.locator('[data-partner-sheet="menu"]');
  for (const option of ['Vegan', 'Gluten-free options']) await menu.getByRole('button', { name: option, exact: true }).click();
  await menu.getByRole('button', { name: 'Staff can talk you through the allergens in each dish' }).click();
  await expect(menu).toContainText('Menu labels aren’t an allergy guarantee.');
  await expectTouchTargets(menu.locator('form button:visible'));
  await menu.getByRole('button', { name: 'Save' }).click();
  await menu.getByRole('button', { name: 'Done' }).click();
  await expect(menuRow).toContainText('Vegan, Gluten-free options · allergy answer set');

  await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
  const guest = panel.getByRole('region', { name: 'The Corner Hotel guest card preview' });
  await expect(guest.locator('.ss-venue-live-note')).toContainText('Umbrellas up · Back beer garden');
  const access = guest.getByRole('region', { name: 'Getting in and around' });
  await expect(access).toContainText('Main room seating: step-free');
  await expect(access).toContainText('Back beer garden seating: 3 steps');
  await expect(access).toContainText('From the partner preview on this device');
  const rules = guest.getByRole('region', { name: 'Areas and their rules' });
  await expect(rules).toContainText('Main room18+ only');
  await expect(rules).toContainText('Back beer gardenDogs welcome · Room for prams');
  const menuSection = guest.getByRole('region', { name: 'Menu and allergies' });
  await expect(menuSection).toContainText('Vegan · Gluten-free options');
  await expect(menuSection).toContainText('Allergies: Staff can talk you through the allergens in each dish');
  await expect(menuSection).toContainText('Menu labels aren’t an allergy guarantee. Tell staff about any allergy when you order.');
  await expectOwnIds(page, 'The Corner Hotel');
  expect(errors).toEqual([]);
});

test('rainy evening: the next service warns about rain before opening', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-25', name: 'La La Land Windsor', now: melbourne(16, 10), forecast: rainy });
  const today = panel.getByRole('tabpanel', { name: 'Today' });
  await expect(panel.locator('[data-partner-open]')).toHaveText('Opens 5pm tonight');
  await expect(today.getByRole('heading', { name: 'Rain likely from 6pm', exact: true })).toBeVisible();
  await expect(today).toContainText('80% chance');
  await expect(today).toContainText('Plan for wet arrivals');
  expect(errors).toEqual([]);
});

test('missing data: no forecast and unreadable hours are asked for, not guessed', async ({ page, baseURL }) => {
  const tulk = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: null });
  const today = tulk.panel.getByRole('tabpanel', { name: 'Today' });
  await expect(tulk.panel.locator('[data-partner-open]')).toHaveText('Open now · until 5pm');
  await expect(today.getByRole('heading', { name: 'Forecast unavailable right now', exact: true })).toBeVisible();
  await expect(today.locator('[data-partner-seating], [data-partner-fact]')).toHaveCount(0);
  // No day is drawn without a forecast.
  await tulk.panel.getByRole('tab', { name: 'Sun' }).click();
  await expect(tulk.panel.getByText('Forecast unavailable right now. We won’t guess the weather for your venue.')).toBeVisible();
  await expect(tulk.panel.locator('[data-outside-today]')).toHaveCount(0);
  await tulk.panel.getByRole('button', { name: 'Close partner preview' }).click();

  await page.goto('/?venue=dv-22');
  const card = page.getByRole('article', { name: 'Arbory Afloat', exact: true });
  await card.getByRole('button', { name: /^Run Arbory Afloat\?/ }).click();
  const panel = page.getByRole('dialog', { name: 'Arbory Afloat' });
  await expect(panel.getByRole('heading', { name: 'Hours not set', exact: true })).toBeVisible();
  await expect(panel.getByRole('tabpanel', { name: 'Today' })).toContainText('Add your service hours to see your next service and its weather.');
  await panel.getByRole('button', { name: /^Add your service hours/ }).click();
  // The hours sheet opens with the week ready to fill in.
  const hours = panel.locator('[data-partner-sheet="hours"]');
  await expect(hours.getByRole('heading', { name: 'Service hours' })).toBeFocused();
  await expect(hours.getByRole('button', { name: /^Mon (Open|Closed)$/ })).toBeVisible();
  await expect(hours.getByRole('button', { name: 'Preview service hours' })).toBeVisible();
  expect(tulk.errors).toEqual([]);
});

test('a forecast still on its way is not called unavailable', async ({ page, baseURL }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const { panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: sunny, hold: held });
  const today = panel.getByRole('tabpanel', { name: 'Today' });
  await expect(today.getByRole('heading', { name: 'Checking the forecast', exact: true })).toBeVisible();
  await expect(panel.locator('.ss-partner-content').getByText(/unavailable/i)).toHaveCount(0);
  release();
  await expect(today.getByRole('heading', { name: 'Sunny through service', exact: true })).toBeVisible();
});

test('scrolled: the tabs stay beside the close button, and both can be tapped', async ({ page, baseURL }) => {
  const { panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-18', name: 'The Corner Hotel', now: melbourne(12, 15), forecast: sunny });
  await panel.locator('.ss-partner-content').evaluate(content => content.scrollTo({ top: 600, behavior: 'instant' }));
  await expect(panel.locator('.ss-partner-content')).toHaveAttribute('data-stuck', 'true');
  await panel.getByRole('tab', { name: 'Listing' }).click();
  await expect(panel.getByRole('tab', { name: 'Listing' })).toHaveAttribute('aria-selected', 'true');
  await panel.getByRole('button', { name: 'Close partner preview' }).click();
  await expect(panel).toHaveCount(0);
});

test('phone switch: the keyboard reaches both views and focus comes back where it left', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: sunny });
  const viewSwitch = panel.getByRole('group', { name: 'Partner preview view' });
  const editButton = viewSwitch.getByRole('button', { name: 'Edit' });
  const guestButton = viewSwitch.getByRole('button', { name: 'Guest view' });
  const guest = panel.getByRole('region', { name: 'Mr Tulk guest card preview' });
  await expect(panel.getByRole('button', { name: 'Close partner preview' })).toBeFocused();
  await panel.getByRole('button', { name: /^Add a special/ }).click();
  await panel.getByLabel('What’s on special?').fill(SPECIAL);
  await panel.getByRole('button', { name: 'Done' }).click();
  await panel.getByRole('button', { name: 'Close partner preview' }).focus();

  // The switch closes the panel's tab loop: Shift+Tab from Close lands on it, Enter and Space work it.
  await page.keyboard.press('Shift+Tab');
  await expect(guestButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(guestButton).toHaveAttribute('aria-pressed', 'true');
  await expect(guest).toBeVisible();
  await expect(guestButton).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(editButton).toBeFocused();
  await page.keyboard.press('Space');
  await expect(editButton).toHaveAttribute('aria-pressed', 'true');
  await expect(editButton).toBeFocused();
  await expect(panel.getByRole('button', { name: /^Special added/ })).toContainText(SPECIAL);

  // A to-do row hides as it opens the guest view, so focus goes to the guest view's heading,
  // Tab carries on into the card, and the card's own close comes back to that row.
  const row = panel.getByRole('button', { name: /^(Check your guest card|Guest card checked)/ });
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(guest).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Guest view', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(guest.locator(':focus')).toHaveCount(1);
  await guest.getByRole('button', { name: 'Close venue details' }).first().focus();
  await page.keyboard.press('Enter');
  await expect(editButton).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toBeFocused();
  await expect(panel.getByRole('button', { name: /^Special added/ })).toContainText(SPECIAL);
  expect(errors).toEqual([]);
});

for (const reading of [
  { status: 'expired', computedMinutesAgo: 95, expiresMinutesAgo: 65, line: 'Venue reading expired at 11:10am · left off your guest card until it refreshes' },
  { status: 'fresh', computedMinutesAgo: 10, expiresMinutesAgo: null, line: null },
]) {
  test(`${reading.status === 'expired' ? 'an' : 'a'} ${reading.status} venue reading next to a fresh forecast: only one guests can’t see is mentioned`, async ({ page, baseURL }) => {
    const now = melbourne(12, 15);
    const row = { id: 'dv-20', sun_now: 0.92, effective_sun: 0.92, geometry_confidence: 0.8,
      weather_computed_at: new Date(now - reading.computedMinutesAgo * 60000).toISOString(),
      ...(reading.expiresMinutesAgo == null ? {} : { expires_at: new Date(now - reading.expiresMinutesAgo * 60000).toISOString() }) };
    const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now, forecast: sunny, rows: [row] });
    const today = panel.getByRole('tabpanel', { name: 'Today' });
    await expect(today).toContainText('Open-Meteo forecast updated just now');
    if (reading.line) await expect(today).toContainText(reading.line);
    else await expect(today).not.toContainText('Venue reading');

    // The guest card shows the reading only while it's fresh, so an expired one is never called live.
    await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
    const guest = panel.getByRole('region', { name: 'Mr Tulk guest card preview' });
    await guest.getByRole('button', { name: 'UV, air quality and wind comfort' }).click();
    const details = guest.locator('.ss-venue-weather-details');
    await expect(details).toBeVisible();
    if (reading.status === 'fresh') await expect(details).toContainText(/Microclimate at .*Live/);
    else {
      await expect(details).not.toContainText('Microclimate at');
      await expect(details).not.toContainText(/\bLive\b/);
    }
    expect(errors).toEqual([]);
  });
}

// Short phones: every tab reads at 12px or more without sideways scroll, the guest card
// shrinks and scrolls in its frame, and the bar under it never covers a control.
for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }]) {
  test.describe(`short phone ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('each tab fits, and the Edit | Guest view bar stays uncovered and tappable', async ({ page, baseURL }) => {
      const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: sunny });
      const viewSwitch = panel.getByRole('group', { name: 'Partner preview view' });
      const barTop = await viewSwitch.evaluate(bar => bar.getBoundingClientRect().top);
      for (const name of ['Today', 'Sun', 'Listing']) {
        await panel.getByRole('tab', { name }).click();
        await expectReadableEditor(panel);
        // The editor scrolls above the bar, so no control can slide under it.
        expect(await panel.locator('.ss-partner-content').evaluate(content => content.getBoundingClientRect().bottom)).toBeLessThanOrEqual(barTop);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

      await panel.getByRole('tab', { name: 'Today' }).click();
      await panel.getByRole('button', { name: /^Add a special/ }).click();
      await panel.getByLabel('What’s on special?').fill(SPECIAL);
      await viewSwitch.getByRole('button', { name: 'Guest view' }).tap();
      const guest = panel.getByRole('region', { name: 'Mr Tulk guest card preview' });
      // The jump to Specials lands inside the shorter frame, and the frame ends where the bar starts.
      await expect(guest.getByRole('region', { name: 'Specials', exact: true })).toBeInViewport();
      const frameBottom = await panel.locator('.ss-partner-guest-frame').evaluate(frame => frame.getBoundingClientRect().bottom);
      expect(frameBottom).toBeLessThanOrEqual(await viewSwitch.evaluate(bar => bar.getBoundingClientRect().top));

      // Nothing sits over either button, at its centre or 4px below its top edge.
      for (const name of ['Edit', 'Guest view']) {
        const hits = await viewSwitch.getByRole('button', { name }).evaluate(button => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return [top + height / 2, top + 4].map(y => document.elementFromPoint(left + width / 2, y)?.closest('button') === button);
        });
        expect(hits, `${name}: centre, 4px below the top`).toEqual([true, true]);
      }

      await viewSwitch.getByRole('button', { name: 'Edit' }).tap();
      await expect(guest).toBeHidden();
      await expect(panel.getByLabel('What’s on special?')).toHaveValue(SPECIAL);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('wide window', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('the guest card sits beside the editor and shows the special as it saves', async ({ page, baseURL }) => {
    const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: sunny });
    const guest = panel.getByRole('region', { name: 'Mr Tulk guest card preview' });
    await expect(guest).toBeVisible();
    await expect(panel.getByRole('group', { name: 'Partner preview view' })).toBeHidden();
    await panel.getByRole('button', { name: /^Add a special/ }).click();
    await panel.getByLabel('What’s on special?').fill(SPECIAL);
    const specials = guest.getByRole('region', { name: 'Specials', exact: true });
    await expect(specials).toContainText(SPECIAL);
    await expect(specials).toBeInViewport();
    await expectOwnIds(page, 'Mr Tulk');
    expect(errors).toEqual([]);
  });

  test('the Sun tab and the guest card beside it name each landmark once', async ({ page, baseURL }) => {
    const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-18', name: 'The Corner Hotel', now: melbourne(12, 15), forecast: sunny });
    await panel.getByRole('tab', { name: 'Sun' }).click();
    const sun = panel.getByRole('tabpanel', { name: 'Sun' });
    await expect(sun.locator('[data-outside-today]')).toBeVisible();
    await expect(sun.locator('[data-wind-today]')).toBeVisible();
    // The guest card beside the tab has its own clay scene and wind sections (axe's landmark-unique).
    const guest = panel.getByRole('region', { name: 'The Corner Hotel guest card preview' });
    await expect(guest.locator('[data-outside-today]')).toBeVisible();
    await expect(guest.locator('[data-wind-today]')).toBeVisible();
    // Staff keep the hours worth pointing guests to; the guest card says the best time once, at its top.
    await expect(sun.getByRole('heading', { name: 'Good times to sit outside', exact: true })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Good times to sit outside', exact: true })).toHaveCount(0);
    const names = await page.evaluate(() => [...document.querySelectorAll('section[aria-labelledby], section[aria-label], [role="region"]')]
      .filter(el => el.getClientRects().length && !el.closest('[aria-hidden="true"], [inert]'))
      .map(el => el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/)
        .map(id => document.getElementById(id)?.textContent.trim() ?? '').join(' ')));
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

// One first screen per partner type, from the existing classification, each with one owner task done.
test.describe('partner types', () => {
  const open = async (page, baseURL, venue, name) => {
    const opened = await openPartnerPreview(page, baseURL, { venue, name, now: melbourne(12, 15), forecast: sunny, venues: [...demoVenues, SHORT_STAY_FIXTURE] });
    return { ...opened, panel: page.getByRole('dialog', { name, exact: true }) };
  };

  test('hotel: rooms and balconies compared on a date, confirmed on this phone, and seen as a guest', async ({ page, baseURL }) => {
    const { errors, panel } = await open(page, baseURL, 'dv-17', 'Lancemore Crossley St');
    await expect(panel.getByRole('tabpanel', { name: 'Today' }).getByRole('heading', { name: 'Before you host' })).toBeVisible();
    await expect(panel.locator('[data-partner-open]')).toHaveCount(0);
    await expect(panel.getByRole('heading', { name: 'Hours not set' })).toHaveCount(0);
    // The building from above, who has the sun, and each side's day on one row.
    await expect(panel.locator('[data-partner-picture] [data-building-sun]')).toBeVisible();
    await expect(panel.getByRole('tabpanel', { name: 'Today' }).getByRole('heading', { name: /rooms have the sun$/ })).toBeVisible();
    await expect(panel.locator('[data-partner-side]')).toHaveCount(4);
    await expect(panel.locator('[data-partner-side] [data-side-lane]')).toHaveCount(4);
    // A hotel's second tab holds its rooms, so it says Rooms.
    await expect(panel.getByRole('tablist', { name: 'Partner preview sections' }).getByRole('tab')).toHaveText(['Today', 'Rooms', 'Listing']);
    await panel.getByRole('tab', { name: 'Rooms' }).click();
    await expect(panel.getByRole('heading', { name: 'Rooms and balconies', exact: true })).toBeVisible();
    // It starts from the sunniest and shadiest sides on today's date, unnamed, and says what isn't known.
    const compare = panel.getByRole('article', { name: 'Room type A gets 4h 49m more sun on Mon 19 Oct' });
    await expect(compare).toContainText('North side · Level 5');
    await expect(compare).toContainText('Room name not set · A and B');
    await expect(compare).toContainText('Sun modelled at Level 5 only · A and B');
    await expect(compare.locator('.ss-partner-room-status')).toHaveText(['Not confirmed yet', 'Not confirmed yet']);
    // One row of times, and a day lane in each room type's row.
    await expect(compare.locator('[data-side-ticks]')).toHaveCount(1);
    const roomRows = compare.locator('.ss-partner-compare-room');
    await expect(roomRows).toHaveCount(2);
    for (const index of [0, 1]) await expect(roomRows.nth(index).locator('[data-side-lane]')).toHaveCount(1);
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Not recorded. Guests aren’t told about a pool.');

    // A lobby bar in the listing keeps specials and events; outdoor furniture, service hours, areas and menu are a venue's.
    await panel.getByRole('tab', { name: 'Listing' }).click();
    for (const key of ['special', 'events']) await expect(panel.locator(`[data-partner-row="${key}"]`)).toHaveCount(1);
    for (const key of ['outdoor', 'hours', 'areas', 'menu']) await expect(panel.locator(`[data-partner-row="${key}"]`)).toHaveCount(0);
    const specialRow = panel.locator('[data-partner-row="special"]');
    await specialRow.click();
    await expect(panel.getByText('Your listing mentions a lobby bar, so specials and events stay here.')).toBeVisible();
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(specialRow).toBeFocused();

    await panel.getByRole('tab', { name: 'Rooms' }).click();
    await panel.getByLabel('Date to check').fill('2026-11-21');
    // The rooms task lands on the Rooms tab with the room name field focused.
    await panel.getByRole('tab', { name: 'Today' }).click();
    await panel.getByRole('button', { name: /^Name the two room types/ }).click();
    await expect(panel.getByRole('tab', { name: 'Rooms' })).toHaveAttribute('aria-selected', 'true');
    await expect(panel.getByLabel('Room name').first()).toBeFocused();
    const rooms = panel.locator('.ss-partner-room-fields');
    // Typed key by key, as a manager would: the space between words must survive each save.
    await rooms.nth(0).getByLabel('Room name').pressSequentially('King room');
    await expect(rooms.nth(0).getByLabel('Room name')).toHaveValue('King room');
    await rooms.nth(0).getByLabel('Side of the building').selectOption('dv-17-facade-0');
    await rooms.nth(0).getByRole('button', { name: 'Balcony', exact: true }).click();
    await rooms.nth(1).getByLabel('Room name').fill('Twin room');
    await rooms.nth(1).getByLabel('Side of the building').selectOption('dv-17-facade-2');
    await rooms.nth(1).getByRole('button', { name: 'Window only' }).click();
    // Confirming waits for the floors.
    await expect(rooms.nth(0)).toContainText('To confirm, add its floors.');
    await expect(rooms.nth(0).getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
    await expectTouchTargets(panel.locator('.ss-partner-room-fields button, .ss-partner-room-fields input, .ss-partner-room-fields select, .ss-partner-stay-date input'));
    const done = panel.getByRole('article', { name: 'King room gets 1h 41m more sun on Sat 21 Nov' });
    await expect(done).toContainText('3h 43m');
    await expect(done).toContainText('Balcony roof not modelled · A');
    await panel.getByRole('region', { name: 'Shared pool' }).getByRole('button', { name: 'Rooftop pool' }).click();
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Up to 14h 10m of sun on Sat 21 Nov under open sky');
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Nearby towers not modelled');
    await panel.getByRole('tab', { name: 'Today' }).click();
    await expect(panel.getByRole('button', { name: /^Finish your room types/ })).not.toHaveAttribute('data-done');

    // The guest card shows the two room types for that date, still marked modelled.
    const viewSwitch = panel.getByRole('group', { name: 'Partner preview view' });
    await viewSwitch.getByRole('button', { name: 'Guest view' }).tap();
    const guest = panel.getByRole('region', { name: 'Lancemore Crossley St guest card preview' });
    const stay = guest.getByRole('region', { name: 'Balcony and window sun' });
    await expect(stay).toContainText('Modelled · Hotel-confirmed (next) · On-site checked (not yet)');
    await expect(stay).toContainText('King room');
    await expect(stay).toContainText('Twin room');
    await expect(stay).toContainText('Sat 21 Nov');
    await expectOwnIds(page, 'Lancemore Crossley St');

    // Floors, then confirm each mapping: it stays on this phone and says it isn't published.
    await viewSwitch.getByRole('button', { name: 'Edit' }).tap();
    await panel.getByRole('tab', { name: 'Rooms' }).click();
    await rooms.nth(0).getByLabel('Lowest floor').fill('3');
    await rooms.nth(0).getByLabel('Highest floor').fill('12');
    await rooms.nth(0).getByRole('button', { name: 'Confirm King room' }).click();
    await expect(rooms.nth(0)).toContainText('Confirmed on this phone, 19 Oct · not published');
    await rooms.nth(1).getByLabel('Lowest floor').fill('9');
    await rooms.nth(1).getByLabel('Highest floor').fill('2');
    await expect(rooms.nth(1)).toContainText('To confirm, add floors, lowest first.');
    await rooms.nth(1).getByLabel('Lowest floor').fill('2');
    await rooms.nth(1).getByLabel('Highest floor').fill('9');
    await rooms.nth(1).getByRole('button', { name: 'Confirm Twin room' }).click();
    await expect(done.locator('.ss-partner-room-status')).toHaveText([
      'Levels 3–12 · Confirmed on this phone, 19 Oct · not published', 'Levels 2–9 · Confirmed on this phone, 19 Oct · not published']);
    // Changing a confirmed room type takes its confirmation away.
    await rooms.nth(1).getByRole('button', { name: 'Juliet balcony' }).click();
    await expect(done.locator('.ss-partner-room-status').nth(1)).toHaveText('Levels 2–9 · Not confirmed yet');
    await rooms.nth(1).getByRole('button', { name: 'Confirm Twin room' }).click();
    await panel.getByRole('tab', { name: 'Today' }).click();
    await expect(panel.getByRole('button', { name: /^Room types confirmed/ })).toHaveAttribute('data-done', 'true');

    // One tap from the Rooms tab to the guest card on the date being checked: what guests would see once it's published.
    await panel.getByRole('tab', { name: 'Rooms' }).click();
    await panel.getByRole('button', { name: 'See Sat 21 Nov as a guest' }).click();
    await expect(guest).toBeVisible();
    // Both room types have a balcony now (the twin's is a Juliet), so the card says Balcony sun.
    const confirmed = guest.getByRole('region', { name: 'Balcony sun', exact: true });
    await expect(confirmed).toContainText('Sat 21 Nov');
    await expect(confirmed).toContainText('Confirmed by the hotel');
    await expect(confirmed).not.toContainText('Hotel-confirmed (next)');

    // Closing and reopening keeps the answers on this device.
    await panel.getByRole('button', { name: 'Close partner preview' }).click();
    await page.getByRole('article', { name: 'Lancemore Crossley St', exact: true }).getByRole('button', { name: /^Run Lancemore Crossley St\?/ }).click();
    await panel.getByRole('tab', { name: 'Rooms' }).click();
    await expect(panel.getByRole('article', { name: 'King room gets 1h 41m more sun on Sat 21 Nov' })).toBeVisible();
    await expect(panel.locator('.ss-partner-compare .ss-partner-room-status').first()).toContainText('Confirmed on this phone, 19 Oct · not published');
    expect(errors).toEqual([]);
  });

  test('short stay: one home, its private balcony’s sun as a lane, and a garden the host places', async ({ page, baseURL }) => {
    const { errors, panel } = await open(page, baseURL, SHORT_STAY_FIXTURE.id, SHORT_STAY_FIXTURE.venueName);
    await expect(panel.getByRole('tabpanel', { name: 'Today' }).getByRole('heading', { name: 'Before you host' })).toBeVisible();
    // A home doesn't have specials, events, service hours or outdoor furniture to manage.
    await panel.getByRole('tab', { name: 'Listing' }).click();
    for (const key of ['special', 'events', 'hours', 'outdoor']) await expect(panel.locator(`[data-partner-row="${key}"]`)).toHaveCount(0);
    await expect(panel.locator('[data-partner-row="access"]')).toHaveCount(1);

    await panel.getByRole('tab', { name: 'Sun' }).click();
    await expect(panel.getByRole('heading', { name: 'Your home', exact: true })).toBeVisible();
    const balcony = panel.getByRole('article', { name: 'Private balcony · 6h 28m of sun' });
    await expect(balcony).toContainText('North-west side · Level 1');
    await expect(balcony.locator('[data-side-ticks]')).toHaveCount(1);
    await expect(balcony.locator('[data-side-lane]')).toHaveCount(1);
    await expect(panel.locator('.ss-partner-stay .ss-partner-unknowns')).toContainText('Whether the garden is private or shared');

    // The garden task lands on the Sun tab at the question.
    await panel.getByRole('tab', { name: 'Today' }).click();
    await panel.getByRole('button', { name: /^Who can use the garden\?/ }).click();
    await expect(panel.getByRole('tab', { name: 'Sun' })).toHaveAttribute('aria-selected', 'true');
    await expect(panel.getByRole('button', { name: 'Only these guests' })).toBeFocused();
    await expectTouchTargets(panel.locator('.ss-partner-garden button, .ss-partner-stay-date input'));
    await panel.getByRole('button', { name: 'Shared with other residents' }).click();
    await expect(panel.getByRole('article', { name: 'Other outdoor areas' })).toContainText('Shared garden');
    await panel.getByRole('tab', { name: 'Today' }).click();
    await expect(panel.getByRole('button', { name: /^Garden answered/ })).toHaveAttribute('data-done', 'true');

    await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
    const guest = panel.getByRole('region', { name: `${SHORT_STAY_FIXTURE.venueName} guest card preview` });
    await expect(guest.getByText('Shared garden', { exact: true })).toHaveCount(1);
    await expect(guest.getByText('Garden', { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('pub: the listing’s bar hours are read, and what’s on is one tap from Today', async ({ page, baseURL }) => {
    const { errors, panel } = await open(page, baseURL, 'dv-18', 'The Corner Hotel');
    const today = panel.getByRole('tabpanel', { name: 'Today' });
    await expect(today.getByRole('heading', { name: 'Opens 12pm tomorrow', exact: true })).toBeVisible();
    await expect(today).toContainText('12pm to late');
    await expect(today).toContainText('Rooftop bar hours from your listing');
    await expect(today).toContainText('What’s on Nothing added yet');

    // The Listing tab reads the listing's hours, and the row opens them in a sheet.
    await panel.getByRole('tab', { name: 'Listing' }).click();
    const hoursRow = panel.locator('[data-partner-row="hours"]');
    await expect(hoursRow).toContainText('12pm to late');
    await expect(hoursRow).toContainText('From your listing');
    await hoursRow.click();
    await expect(panel.locator('[data-partner-sheet="hours"]').getByRole('heading', { name: 'Service hours' })).toBeFocused();
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(hoursRow).toBeFocused();

    await panel.getByRole('tab', { name: 'Today' }).click();
    await today.getByRole('button', { name: 'Add an event' }).click();
    const events = panel.locator('[data-partner-sheet="events"]');
    await expect(events.getByRole('heading', { name: 'Tonight & events' })).toBeFocused();
    await events.getByLabel('Event title').fill('Local bands');
    await events.getByLabel('Event kind').selectOption('live-music');
    await events.getByLabel('Event date').fill('2026-10-20');
    await events.getByLabel('Event starts').fill('20:00');
    await events.getByRole('button', { name: 'Add event' }).click();
    await events.getByRole('button', { name: 'Done' }).click();
    await expect(today).toContainText('What’s on Local bands · Tomorrow 8pm');
    await expect(panel.getByRole('button', { name: /^Event added/ })).toContainText('“Local bands” · Tomorrow 8pm');
    await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
    await expect(panel.getByRole('region', { name: 'The Corner Hotel guest card preview' }).locator('.ss-venue-fact').filter({ hasText: 'Local bands' }))
      .toContainText('Tomorrow 8pm · Live music');
    expect(errors).toEqual([]);
  });

  test('café: the morning service and a café special; no what’s-on row', async ({ page, baseURL }) => {
    const { errors, panel } = await open(page, baseURL, 'dv-14', 'Industry Beans Fitzroy');
    const today = panel.getByRole('tabpanel', { name: 'Today' });
    await expect(panel.locator('[data-partner-open]')).toHaveText('Open now · until 3:30pm');
    await expect(today.getByRole('heading', { name: 'Sunny through service', exact: true })).toBeVisible();
    await expect(panel.locator('.ss-partner-service-on')).toHaveCount(0);
    await panel.getByRole('button', { name: /^Add a special/ }).click();
    const special = panel.getByLabel('What’s on special?');
    await expect(special).toHaveAttribute('placeholder', 'e.g. Coffee + pastry $9 before 10am');
    await special.fill('Flat white and a pastry $9 before 10am');
    await expect(panel.getByText('Saved on this device · Preview only')).toBeVisible();
    await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
    await expect(panel.getByRole('region', { name: 'Industry Beans Fitzroy guest card preview' }).getByRole('region', { name: 'Specials', exact: true }))
      .toContainText('Flat white and a pastry $9 before 10am');
    expect(errors).toEqual([]);
  });
});
