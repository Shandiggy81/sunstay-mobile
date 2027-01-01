import { test, expect } from '@playwright/test';
import { boot, melbourne } from './fixtures/venueCard.js';
import { useRecordingMap } from './fixtures/recordingMap.js';
import { useReadyMap } from './fixtures/readyMap.js';

// On a computer the venue card is a panel: beside the list from 1200px, over it in a narrower window.
// The map is a stand-in (recordingMap.js), so this checks what the app tells the map, not the camera.
test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

const panel = page => page.locator('[data-venue-dock]');
const title = page => panel(page).getByRole('heading', { level: 2 }).first();
const rows = page => page.locator('.ss-sidebar').getByRole('button', { name: /^Venue: / });
const close = page => panel(page).getByRole('button', { name: 'Close venue details' });
const sunny = page => page.getByRole('button', { name: 'Ask Sunny', exact: true });
const search = page => page.getByRole('combobox', { name: 'Search venues', exact: true });
const map = page => page.evaluate(() => ({ selected: window.mapLog.selectedId, covered: window.mapLog.coveredLeft }));
const nameOf = async row => (await row.getAttribute('aria-label')).replace(/^Venue: /, '');

async function start(page, baseURL) {
  await useRecordingMap(page);
  const { errors } = await boot(page, baseURL, melbourne(12));
  await expect(rows(page).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.mapLog?.visibleIds.length ?? 0)).toBeGreaterThan(5);
  return errors;
}
async function openRow(page, index) {
  const label = await nameOf(rows(page).nth(index));
  await rows(page).nth(index).click();
  await expect(panel(page)).toBeVisible();
  await expect.poll(async () => label.startsWith(await title(page).innerText())).toBe(true);
}

for (const [width, height] of [[1200, 800], [1280, 800], [1440, 900]]) {
  test(`the card sits between the list and the map at ${width}x${height}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height });
    const errors = await start(page, baseURL);
    await openRow(page, 0);
    const box = await panel(page).boundingBox(), list = await page.locator('.ss-sidebar').boundingBox();
    expect(box).toEqual({ x: 406, y: 16, width: 452, height: height - 32 });
    expect(list.x + list.width).toBeLessThanOrEqual(box.x);
    // The logo, search and Sunny stay, and nothing on the map hides behind the panel.
    await expect(page.getByAltText('SunStay', { exact: true }).first()).toBeVisible();
    await expect(search(page)).toBeVisible();
    expect((await sunny(page).boundingBox()).x).toBeGreaterThan(box.x + box.width);
    expect((await map(page)).covered).toBe(box.x + box.width - 390);
    expect(await panel(page).getAttribute('aria-modal')).toBeNull();
    expect(errors).toEqual([]);
  });
}

test('another row or pin changes the panel, and the list marks the venue', async ({ page, baseURL }) => {
  await start(page, baseURL);
  await openRow(page, 0);
  const first = await title(page).innerText(), firstId = (await map(page)).selected;
  await openRow(page, 1);
  expect(await title(page).innerText()).not.toBe(first);
  await expect(page.locator('.ss-sidebar .ss-venue-list-card--active')).toHaveCount(1);
  await page.evaluate(id => window.tapPin(id), firstId);
  await expect(title(page)).toHaveText(first);
  await expect(page.locator('.ss-map-venue-preview')).toHaveCount(0);
  await expect(panel(page)).toHaveCount(1);
});

test('the cross and Escape close it, and focus goes back to the row', async ({ page, baseURL }) => {
  await start(page, baseURL);
  await openRow(page, 0);
  await expect(close(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(rows(page).first()).toBeFocused();
  expect(await map(page)).toEqual({ selected: null, covered: 0 });
  await openRow(page, 0);
  await close(page).click();
  await expect(panel(page)).toHaveCount(0);
});

test('Tab can leave the panel, and Escape leaves it alone while something else has the key', async ({ page, baseURL }) => {
  await start(page, baseURL);
  await openRow(page, 0);
  await page.keyboard.press('Shift+Tab');
  expect(await panel(page).evaluate(element => element.contains(document.activeElement))).toBe(false);
  // Typing in search, then Sunny, then Filters: one press closes only the top layer.
  await search(page).fill('bar');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeVisible();
  await sunny(page).click();
  const chat = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  // Sunny's message box takes focus a moment after the chat opens.
  await expect(chat.getByRole('textbox', { name: 'Message Sunny' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(chat).toBeHidden();
  await expect(panel(page)).toBeVisible();
  await page.getByRole('button', { name: 'Filters', exact: true }).first().click();
  const filters = page.getByRole('dialog', { name: 'Filters', exact: true });
  await expect(filters).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(filters).toBeHidden();
  await expect(panel(page)).toBeVisible();
  // Focus on the page outside the panel, with nothing else open.
  await sunny(page).focus();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
});

test('the Rain key keeps clear of the panel and Ask Sunny', async ({ page, baseURL }) => {
  await useReadyMap(page); // a loaded layer, so the key shows its colours and opens
  await boot(page, baseURL, melbourne(12));
  const before = await sunny(page).boundingBox();
  await page.getByRole('switch', { name: 'Rain radar', exact: true }).click();
  const key = page.locator('.ss-weather-key');
  await expect(key).toBeVisible();
  await expect(key.locator('button')).toHaveAttribute('aria-expanded', 'true');
  await openRow(page, 0);
  // Ask Sunny stays put: its right edge, as its words can settle a pixel wider once the font loads.
  const after = await sunny(page).boundingBox();
  expect(after.x + after.width).toBeCloseTo(before.x + before.width, 0);
  // It lifts clear of the map's credits, which wrap to two lines beside the panel.
  expect(before.y - after.y).toBeCloseTo(24, 0);
  for (const [width, height] of [[1024, 768], [1200, 800], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await panel(page).boundingBox()).x).toBe(width < 1200 ? 0 : 406);
    const dock = await panel(page).boundingBox(), box = await key.boundingBox(), button = await sunny(page).boundingBox();
    const where = `${width}x${height}`;
    expect(box.x, where).toBeGreaterThanOrEqual(dock.x + dock.width);
    expect(box.x + box.width, where).toBeLessThanOrEqual(width);
    expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, where).toBeLessThanOrEqual(button.y);
    if (process.env.PICS) await page.screenshot({ path: `${process.env.PICS}/key-${width}.png` });
  }
});

test('the map says it failed in the part that shows', async ({ page, baseURL }) => {
  // No stand-in: this build has no map token, so the real map reports it can't load.
  await boot(page, baseURL, melbourne(12));
  const note = page.getByText('Map failed to load', { exact: true });
  for (const width of [1280, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    if (await panel(page).count() === 0) await openRow(page, 0);
    const box = await note.boundingBox(), dock = await panel(page).boundingBox();
    expect(box.x, String(width)).toBeGreaterThan(dock.x + dock.width);
    expect(box.x + box.width, String(width)).toBeLessThan(width);
  }
});

for (const width of [1024, 1100, 1199]) {
  test(`in a ${width}px window the panel covers the list instead`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 768 });
    await start(page, baseURL);
    await openRow(page, 0);
    expect(await panel(page).boundingBox()).toEqual({ x: 0, y: 0, width: 452, height: 768 });
    await expect(page.locator('.ss-sidebar')).toBeHidden();
    expect((await sunny(page).boundingBox()).x).toBeGreaterThan(452);
    expect((await map(page)).covered).toBe(62);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ss-sidebar')).toBeVisible();
    await expect(search(page)).toBeVisible();
    await expect(rows(page).first()).toBeFocused();
  });
}

test('the card follows the window from computer to phone and back', async ({ page, baseURL }) => {
  const errors = await start(page, baseURL);
  await openRow(page, 0);
  const name = await title(page).innerText();
  await page.setViewportSize({ width: 800, height: 800 });
  const sheet = page.getByRole('dialog', { name: `${name} details` });
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await sheet.boundingBox()).width).toBe(800);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(title(page)).toHaveText(name);
  await expect.poll(async () => (await panel(page).locator('article').first().boundingBox()).y).toBe(16);
  expect(errors).toEqual([]);
});
