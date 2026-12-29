import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { weather } from './fixtures/weather.js';
import { useRecordingMap, holdRecordingMap } from './fixtures/recordingMap.js';
import { demoVenues } from '../src/data/demoVenues.js';

// Ask Sunny's "Show on map" hands the real ChatWidget's picks to App and on to the map.
// Ids dv-29, dv-30 and dv-31 are the live rows for these three places; the coordinates are
// test values. The laneway has no coordinates, so the map can't pin it.
const NOW = new Date('2026-10-19T08:06:00Z');
const PICKS = ['dv-29', 'dv-30', 'dv-31'];
const venues = [
  ...demoVenues,
  { id: 'dv-29', venueName: 'NGV International', typeLabel: 'Gallery', suburb: 'Southbank', lat: -37.822595, lng: 144.9689, tags: ['Indoor Warmth'] },
  { id: 'dv-30', venueName: 'ACMI', typeLabel: 'Gallery', suburb: 'Melbourne', lat: -37.8176, lng: 144.969, tags: [] },
  { id: 'dv-31', venueName: 'Federation Square', typeLabel: 'Square', suburb: 'Melbourne', lat: -37.81774, lng: 144.969156, tags: [] },
  { id: 'fixture-no-coords', venueName: 'Unmapped Laneway Bar', typeLabel: 'Bar', suburb: 'Melbourne', lat: null, lng: null, tags: [] },
];
const pan = venueId => ({ name: 'panToVenue', args: { venueId } });
const replies = {
  picks: { reply: 'Try these three near the river.', toolCalls: [{ name: 'setFilters', args: { tags: ['Rooftop'] } }, ...PICKS.map(pan)] },
  textOnly: { reply: 'Nothing else I can see fits that, sorry.', toolCalls: [] },
  unknown: { reply: 'Have a look at this one.', toolCalls: [pan('not-a-venue')] },
  unmappable: { reply: 'This laneway bar might suit.', toolCalls: [pan('fixture-no-coords')] },
};

async function boot(page, baseURL, { holdMap = false } = {}) {
  const queue = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  const releaseMap = holdMap ? await holdRecordingMap(page) : null;
  if (!holdMap) await useRecordingMap(page);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === baseURL) return route.fallback();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: weather });
    if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/rest/v1/venues') {
      const id = url.searchParams.get('id');
      return route.fulfill({ json: id ? venues.filter(v => id === 'eq.' + v.id) : venues });
    }
    if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/functions/v1/chat-sunny') {
      const headers = { 'access-control-allow-origin': baseURL, 'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type, apikey, authorization' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      return route.fulfill({ json: queue.shift() ?? replies.textOnly, headers });
    }
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  if (holdMap) await expect(summary(page)).toHaveAttribute('aria-label', /^60 venues\b/);
  else await expect.poll(() => mapLog(page).then(log => log?.visibleIds.includes('dv-29'))).toBe(true);
  return { queue, errors, releaseMap };
}

const mapLog = page => page.evaluate(() => window.mapLog && structuredClone(window.mapLog));
const visible = async page => (await mapLog(page)).visibleIds.slice().sort();
const launcher = page => page.getByRole('button', { name: 'Ask Sunny', exact: true });
const search = page => page.getByRole('combobox', { name: 'Search venues', exact: true });
const summary = page => page.getByRole('button', { name: /Show venue list$/ });
const sheetCount = page => page.locator('.ss-mobile-sheet .ss-mobile-sheet-head .ss-home-count');
const sheetRows = page => page.locator('.ss-mobile-sheet').getByRole('button', { name: /^Venue: / });
const showOnMap = dialog => dialog.getByRole('log').getByRole('button', { name: 'Show on map', exact: true });

async function openChat(page) {
  await launcher(page).click();
  const dialog = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Message Sunny' })).toBeVisible();
  return dialog;
}

async function ask(dialog, queue, text, reply) {
  queue.push(reply);
  const input = dialog.getByRole('textbox', { name: 'Message Sunny' });
  await input.fill(text);
  await input.press('Enter');
  await expect(dialog.getByRole('log').getByText(reply.reply, { exact: true })).toBeVisible();
}

async function searchRooftops(page) {
  await search(page).fill('rooftop');
  await search(page).press('Escape');
  await expect.poll(async () => {
    const ids = await visible(page);
    return ids.length > 0 && ids.includes('dv-02') && !PICKS.some(id => ids.includes(id));
  }).toBe(true);
}

test('Show on map pins exactly Sunny\'s mappable picks and fits them, whatever the filters and search', async ({ page, baseURL }) => {
  const { queue, errors } = await boot(page, baseURL);
  await searchRooftops(page);
  const searchedPins = await visible(page);

  let dialog = await openChat(page);
  await ask(dialog, queue, 'Which galleries by the river are worth a look?', replies.picks);
  const cards = dialog.getByRole('list', { name: 'Suggested venues' }).getByRole('button');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAccessibleName(/^Open NGV International\./);
  await expect(showOnMap(dialog)).toHaveCount(1);

  const fitsBefore = (await mapLog(page)).fits.length;
  await showOnMap(dialog).tap();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => visible(page)).toEqual([...PICKS].sort());
  const log = await mapLog(page);
  expect(log.fits.slice(fitsBefore)).toEqual([PICKS]);
  // The map's first-fit focus carries the same picks while they show.
  expect(log.focusIds).toEqual(PICKS);
  // Sunny's Rooftop filter and the search are both still on; they just don't touch these pins.
  expect(JSON.parse(log.filterKey)).toEqual([['Rooftop'], 'rooftop']);
  await expect(search(page)).toHaveValue('rooftop');

  // The sheet counts the same three picks as the map, not the filtered result.
  await expect(summary(page)).toHaveAttribute('aria-label', /^3 venues\b/);

  // Reopening Sunny brings the filtered pins back, and the fresh chat offers no old action.
  dialog = await openChat(page);
  await expect.poll(() => visible(page)).not.toEqual([...PICKS].sort());
  expect((await mapLog(page)).focusIds).toBeNull();
  expect(PICKS.some(id => searchedPins.includes(id))).toBe(false);
  // Rooftop filter (from Sunny) plus the "rooftop" search: the usual filtered pins.
  const filteredPins = await visible(page);
  expect(filteredPins.length).toBeGreaterThan(0);
  expect(filteredPins.some(id => PICKS.includes(id))).toBe(false);
  await expect(showOnMap(dialog)).toHaveCount(0);

  // A later answer with no places, or only places the map can't pin, hides the earlier action.
  await ask(dialog, queue, 'Which galleries by the river are worth a look?', replies.picks);
  await expect(showOnMap(dialog)).toHaveCount(1);
  await ask(dialog, queue, 'Anything open past midnight on the water?', replies.textOnly);
  await expect(showOnMap(dialog)).toHaveCount(0);
  await ask(dialog, queue, 'What about the one on the corner of Flinders Lane?', replies.picks);
  await expect(showOnMap(dialog)).toHaveCount(1);
  await ask(dialog, queue, 'And the place with the green door?', replies.unknown);
  await expect(showOnMap(dialog)).toHaveCount(0);
  await ask(dialog, queue, 'Somewhere hidden down a laneway, quiet please?', replies.unmappable);
  await expect(dialog.getByRole('button', { name: /^Open Unmapped Laneway Bar\./ })).toBeVisible();
  await expect(showOnMap(dialog)).toHaveCount(0);
  const fitsNow = (await mapLog(page)).fits.length;
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // No action was offered, so nothing was fitted and the usual filtered pins stay.
  expect((await mapLog(page)).fits.length).toBe(fitsNow);
  expect(await visible(page)).toEqual(filteredPins);
  // And the sheet counts the filtered result again.
  await expect(summary(page)).toHaveAttribute('aria-label', new RegExp(`^${filteredPins.length} venues?\\b`));
  expect(errors).toEqual([]);
});

test('Clear all after Show on map brings back every pin and the full list', async ({ page, baseURL }) => {
  const { queue, errors } = await boot(page, baseURL);
  const allLabel = (await summary(page).getAttribute('aria-label')).match(/^[\d,]+ venues?/)[0];
  expect(allLabel).not.toBe('3 venues');
  const baselinePins = await visible(page);
  expect(baselinePins).toEqual(expect.arrayContaining(PICKS));
  expect(baselinePins.length).toBeGreaterThan(PICKS.length);
  await searchRooftops(page);
  const dialog = await openChat(page);
  await ask(dialog, queue, 'Which galleries by the river are worth a look?', replies.picks);
  await showOnMap(dialog).tap();
  await expect.poll(() => visible(page)).toEqual([...PICKS].sort());

  // The open list holds exactly Sunny's picks, though the search and Rooftop filter are on.
  await summary(page).click();
  await expect(sheetCount(page)).toHaveText('3 venues');
  await expect(sheetRows(page)).toHaveCount(3);
  const names = (await sheetRows(page).allTextContents()).join(' | ');
  for (const name of ['NGV International', 'ACMI', 'Federation Square']) expect(names).toContain(name);

  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.locator('.ss-filter-sheet');
  await expect(sheet).toHaveCSS('transform', 'none');
  await sheet.getByRole('button', { name: 'Clear all', exact: true }).tap();
  await sheet.getByRole('button', { name: /^Show \d+ venues?$/ }).tap();
  await expect(sheet).toBeHidden();
  await expect(search(page)).toHaveValue('');
  // Clear all leaves the map exactly as it was before any search, filter or Sunny.
  await expect.poll(() => visible(page)).toEqual(baselinePins);
  expect(JSON.parse((await mapLog(page)).filterKey)).toEqual([[], '']);
  expect((await mapLog(page)).focusIds).toBeNull();
  // The override has cleared: the list counts every venue again, and not just the picks.
  await expect(sheetCount(page)).toHaveText(allLabel);
  // The list is virtualized (a few rows render at a time), so check what it holds: the usual
  // venues are back, not only Sunny's three picks.
  const pickNames = ['NGV International', 'ACMI', 'Federation Square'];
  await expect.poll(async () => (await sheetRows(page).allTextContents())
    .some(text => !pickNames.some(name => text.includes(name)))).toBe(true);
  await expect(page.getByRole('button', { name: 'Load more venues' })).toBeVisible();
  expect(errors).toEqual([]);
});

// The lazy map can arrive after the guest has used Ask Sunny. App's fitVenues call can't land
// then (no map yet), so App must hand Sunny's picks to the map as its focusVenues prop. These
// tests check that prop on a stand-in only: they don't run VenueMap or Mapbox's fitBounds.
// Which venues VenueMap's first fit frames from it is unit-tested (src/utils/initialMapFit.js);
// the effect glue and real Mapbox load timing are not tested here.
test('Show on map before the map chunk arrives passes the picks as the map\'s focus prop', async ({ page, baseURL }) => {
  const { queue, errors, releaseMap } = await boot(page, baseURL, { holdMap: true });
  await searchRooftopsWithoutMap(page);
  const dialog = await openChat(page);
  await ask(dialog, queue, 'Which galleries by the river are worth a look?', replies.picks);
  await showOnMap(dialog).tap();
  await expect(dialog).toHaveCount(0);
  expect(await mapLog(page)).toBeUndefined(); // no map yet, so nothing could be fitted
  await expect(summary(page)).toHaveAttribute('aria-label', /^3 venues\b/);

  releaseMap();
  await expect.poll(() => mapLog(page).then(log => log?.mounted ?? false)).toBe(true);
  const log = await mapLog(page);
  expect(log.focusIds).toEqual(PICKS);
  expect(log.visibleIds.slice().sort()).toEqual([...PICKS].sort());
  expect(log.fits).toEqual([]);
  expect(errors).toEqual([]);
});

test('a new search before the map chunk arrives clears the focus prop and the picks', async ({ page, baseURL }) => {
  const { queue, errors, releaseMap } = await boot(page, baseURL, { holdMap: true });
  await searchRooftopsWithoutMap(page);
  const dialog = await openChat(page);
  await ask(dialog, queue, 'Which galleries by the river are worth a look?', replies.picks);
  await showOnMap(dialog).tap();
  await expect(summary(page)).toHaveAttribute('aria-label', /^3 venues\b/);

  await search(page).fill('fitzroy');
  await search(page).press('Escape');
  await expect(summary(page)).not.toHaveAttribute('aria-label', /^3 venues\b/);

  releaseMap();
  await expect.poll(() => mapLog(page).then(log => log?.mounted ?? false)).toBe(true);
  const log = await mapLog(page);
  expect(log.focusIds).toBeNull();
  expect(log.visibleIds.length).toBeGreaterThan(0);
  expect(log.visibleIds.some(id => PICKS.includes(id))).toBe(false);
  expect(JSON.parse(log.filterKey)).toEqual([['Rooftop'], 'fitzroy']);
  expect(errors).toEqual([]);
});

async function searchRooftopsWithoutMap(page) {
  await search(page).fill('rooftop');
  await search(page).press('Escape');
  await expect(summary(page)).not.toHaveAttribute('aria-label', /^60 venues\b/);
}
