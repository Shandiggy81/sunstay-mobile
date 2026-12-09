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

async function openPartnerPreview(page, baseURL, { venue, name, now, forecast, rows = null, venues = null }) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (forecast && url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    // Venue readings (venues_in_bbox rows) only when a test supplies them.
    if (rows && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rpc/venues_in_bbox')) return route.fulfill({ json: rows });
    // Venue rows only when a test supplies them (the demo list plus a short-stay home).
    if (venues && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rest/v1/venues')) return route.fulfill({ json: venues });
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
    const cards = [document.querySelector(`#root [role="dialog"][aria-label="${venueName} details"]`),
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
  await expect(today.getByRole('heading', { name: 'Open now', exact: true })).toBeVisible();
  await expect(today).toContainText('Until 5pm · Sunny, 23°, dry through service');
  await expect(today).toContainText('Hours from your listing');
  // One line under the name says what this is and where changes go, instead of the editor's "Preview only" pills.
  // (The guest view keeps its own pill.)
  await expect(panel.locator('.ss-partner-subtitle')).toHaveText(/ · Partner preview, changes stay on this phone$/);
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
  await todayTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(sunTab).toBeFocused();
  await expect(sunTab).toHaveAttribute('aria-selected', 'true');
  await expect(todayTab).toHaveAttribute('aria-selected', 'false');
  await expect(panel.getByRole('tabpanel', { name: 'Today' })).toBeHidden();

  // The Sun tab is the guest card's day: the same scene and its pill, then the map pin switches as rows.
  const sun = panel.getByRole('tabpanel', { name: 'Sun' });
  await expect(sun.getByRole('heading', { name: 'Your sun today' })).toBeVisible();
  await expect(sun.locator('[data-outside-today]')).toBeVisible();
  await expect(sun.locator('[data-clay-scene]').first()).toBeVisible();
  await expect(sun.locator('[data-scene-pill]').first()).toBeVisible();
  // The wind section sits under the scene, as on the guest card.
  await expect(sun.locator('[data-wind-today]')).toBeVisible();
  await expect(sun.getByRole('slider', { name: 'Wind hour', exact: true })).toBeVisible();
  await expect(sun.getByRole('heading', { name: 'Right now on your map pin' })).toBeVisible();
  await expectTouchTargets(sun.getByRole('switch'));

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

test('rainy evening: the next service warns about rain before opening', async ({ page, baseURL }) => {
  const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-25', name: 'La La Land Windsor', now: melbourne(16, 10), forecast: rainy });
  const today = panel.getByRole('tabpanel', { name: 'Today' });
  await expect(today.getByRole('heading', { name: 'Opens 5pm', exact: true })).toBeVisible();
  await expect(today).toContainText('Until 1am · Rain likely from 6pm · 80% chance · 14°');
  await expect(today).toContainText('Plan for wet arrivals');
  expect(errors).toEqual([]);
});

test('missing data: no forecast and unreadable hours are asked for, not guessed', async ({ page, baseURL }) => {
  const tulk = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now: melbourne(12, 15), forecast: null });
  const today = tulk.panel.getByRole('tabpanel', { name: 'Today' });
  await expect(today.getByRole('heading', { name: 'Open now', exact: true })).toBeVisible();
  await expect(today).toContainText('Until 5pm · Forecast unavailable right now');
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
  { status: 'fresh', computedMinutesAgo: 10, expiresMinutesAgo: null, line: 'Venue reading · on your guest card' },
]) {
  test(`${reading.status === 'expired' ? 'an' : 'a'} ${reading.status} venue reading next to a fresh forecast: each gets its own status`, async ({ page, baseURL }) => {
    const now = melbourne(12, 15);
    const row = { id: 'dv-20', sun_now: 0.92, effective_sun: 0.92, geometry_confidence: 0.8,
      weather_computed_at: new Date(now - reading.computedMinutesAgo * 60000).toISOString(),
      ...(reading.expiresMinutesAgo == null ? {} : { expires_at: new Date(now - reading.expiresMinutesAgo * 60000).toISOString() }) };
    const { errors, panel } = await openPartnerPreview(page, baseURL, { venue: 'dv-20', name: 'Mr Tulk', now, forecast: sunny, rows: [row] });
    const today = panel.getByRole('tabpanel', { name: 'Today' });
    await expect(today.getByRole('img', { name: 'Forecast, Updated just now, Source Open-Meteo' })).toBeVisible();
    await expect(today).toContainText(reading.line);
    await expect(today.getByRole('img', { name: 'Calculated, Updated 10 minutes ago, Source SunStay venue reading' }))
      .toHaveCount(reading.status === 'fresh' ? 1 : 0);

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

  test('hotel: two room types compared on a date as day lanes, the shared pool kept apart', async ({ page, baseURL }) => {
    const { errors, panel } = await open(page, baseURL, 'dv-17', 'Lancemore Crossley St');
    await expect(panel.getByRole('tabpanel', { name: 'Today' }).getByRole('heading', { name: 'Before you host' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: /^(Open now|Opens|Hours not set)/ })).toHaveCount(0);
    await panel.getByRole('tab', { name: 'Sun' }).click();
    await expect(panel.getByRole('heading', { name: 'Room sun', exact: true })).toBeVisible();
    // It starts from the sunniest and shadiest sides on today's date, unnamed, and says what isn't known.
    const compare = panel.getByRole('article', { name: 'Room type A gets 4h 49m more sun on Mon 19 Oct' });
    await expect(compare).toContainText('North side · Level 5');
    await expect(compare).toContainText('Room name not set · A and B');
    await expect(compare).toContainText('Sun modelled at Level 5 only · A and B');
    // One row of times, and a day lane in each room type's row.
    await expect(compare.locator('[data-side-ticks]')).toHaveCount(1);
    const roomRows = compare.locator('.ss-partner-compare-room');
    await expect(roomRows).toHaveCount(2);
    for (const index of [0, 1]) await expect(roomRows.nth(index).locator('[data-side-lane]')).toHaveCount(1);
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Not recorded. Guests aren’t told about a pool.');

    // A lobby bar in the listing keeps specials and events; outdoor furniture and service hours are a venue's.
    await panel.getByRole('tab', { name: 'Listing' }).click();
    for (const key of ['special', 'events']) await expect(panel.locator(`[data-partner-row="${key}"]`)).toHaveCount(1);
    for (const key of ['outdoor', 'hours']) await expect(panel.locator(`[data-partner-row="${key}"]`)).toHaveCount(0);
    const specialRow = panel.locator('[data-partner-row="special"]');
    await specialRow.click();
    await expect(panel.getByText('Your listing mentions a lobby bar, so specials and events stay here.')).toBeVisible();
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(specialRow).toBeFocused();

    await panel.getByRole('tab', { name: 'Sun' }).click();
    await panel.getByLabel('Date to check').fill('2026-11-21');
    // The rooms task lands on the Sun tab with the room name field focused.
    await panel.getByRole('tab', { name: 'Today' }).click();
    await panel.getByRole('button', { name: /^Name the two room types/ }).click();
    await expect(panel.getByRole('tab', { name: 'Sun' })).toHaveAttribute('aria-selected', 'true');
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
    await expectTouchTargets(panel.locator('.ss-partner-room-fields button, .ss-partner-room-fields input, .ss-partner-room-fields select, .ss-partner-stay-date input'));
    const done = panel.getByRole('article', { name: 'King room gets 1h 41m more sun on Sat 21 Nov' });
    await expect(done).toContainText('3h 43m');
    await expect(done).toContainText('Balcony roof not modelled · A');
    await panel.getByRole('region', { name: 'Shared pool' }).getByRole('button', { name: 'Rooftop pool' }).click();
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Up to 14h 10m of sun on Sat 21 Nov under open sky');
    await expect(panel.getByRole('region', { name: 'Shared pool' })).toContainText('Nearby towers not modelled');
    await panel.getByRole('tab', { name: 'Today' }).click();
    await expect(panel.getByRole('button', { name: /^Room types compared/ })).toHaveAttribute('data-done', 'true');

    // The guest card now shows the two room types for that date, still marked modelled.
    await panel.getByRole('group', { name: 'Partner preview view' }).getByRole('button', { name: 'Guest view' }).tap();
    const guest = panel.getByRole('region', { name: 'Lancemore Crossley St guest card preview' });
    const stay = guest.getByRole('region', { name: 'Balcony and window sun' });
    await expect(stay).toContainText('Modelled · Hotel-confirmed (next) · On-site checked (not yet)');
    await expect(stay).toContainText('King room');
    await expect(stay).toContainText('Twin room');
    await expect(stay).toContainText('Sat 21 Nov');
    await expectOwnIds(page, 'Lancemore Crossley St');

    // Closing and reopening keeps the answers on this device.
    await panel.getByRole('button', { name: 'Close partner preview' }).click();
    await page.getByRole('article', { name: 'Lancemore Crossley St', exact: true }).getByRole('button', { name: /^Run Lancemore Crossley St\?/ }).click();
    await panel.getByRole('tab', { name: 'Sun' }).click();
    await expect(panel.getByRole('article', { name: 'King room gets 1h 41m more sun on Sat 21 Nov' })).toBeVisible();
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
    await expect(today.getByRole('heading', { name: 'Open now', exact: true })).toBeVisible();
    await expect(today).toContainText('Until 3:30pm');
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
