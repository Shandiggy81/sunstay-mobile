import { test, expect } from '@playwright/test';
import { weather, NOW } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

async function boot(page, baseURL, { unavailable = false, delayedVenues = false, venues = null, roomReply } = {}) {
    const errors = [];
    let venueRequest;
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(NOW);
    await page.context().routeWebSocket('**', socket => socket.close());
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') {
            return unavailable ? route.fulfill({ status: 503, body: 'offline fixture' }) : route.fulfill({ json: weather });
        }
        if (url.origin === FAKE_SUPABASE_URL && delayedVenues && url.pathname.endsWith('/venues')) {
            venueRequest = route;
            return;
        }
        if (url.origin === FAKE_SUPABASE_URL && venues && url.pathname.endsWith('/venues')) {
            const id = url.searchParams.get('id');
            if (roomReply && id?.startsWith('in.')) return roomReply(route, id);
            const rows = id?.startsWith('eq.') ? venues.filter(v => id === 'eq.' + v.id)
                : id ? venues.map(({ id, roomTypes }) => ({ id, roomTypes }))
                : venues.map(({ roomTypes, ...brief }) => brief);
            return route.fulfill({ json: rows });
        }
        return route.abort('blockedbyclient');
    });
    await page.goto('/');
    await expect(page.getByRole('img', { name: 'SunStay', exact: true })).toBeVisible();
    await expect(page.getByText(unavailable ? 'Live weather unavailable' : '23°', { exact: true }).first()).toBeVisible();
    if (page.viewportSize().width < 1024) await openList(page);
    return { errors, venueRequest: () => venueRequest };
}

const list = page => page.locator('.ss-mobile-sheet');
async function openList(page) {
    const button = page.getByRole('button', { name: /Show venue list$/ });
    if (await button.isVisible()) await button.click();
    await expect(list(page).locator('#mobile-discovery-results')).toBeVisible();
}
const rows = page => list(page).getByRole('button', { name: /^Venue: / });
// The whole row: Compare sits beside the row's button, not inside it.
const cards = page => list(page).locator('.ss-venue-list-card');
const PROPERTY_FIXTURES = [
    { id: 'fixture-home', venueName: 'Fixture Home', typeCategory: 'Residential', typeLabel: 'Residential', lat: -37.81, lng: 144.96, tags: [] },
    { id: 'fixture-hotel', venueName: 'Fixture Hotel', typeCategory: 'Hotel', typeLabel: 'Hotel', lat: -37.81, lng: 144.96, tags: [] },
];

test('Homes explains missing inventory and lets the user browse again', async ({ page, baseURL }, testInfo) => {
    const { errors } = await boot(page, baseURL, { venues: [PROPERTY_FIXTURES[1]] });
    await expect(page.locator('#home-list-context')).toContainText('Venue listings');
    await openList(page);
    await list(page).getByRole('button', { name: 'Homes', exact: true }).tap();
    await expect(list(page).getByRole('heading', { name: 'No homes in these listings', exact: true })).toBeVisible();
    await expect(list(page).getByRole('heading', { name: 'A bit too specific!', exact: true })).toHaveCount(0);
    const browse = list(page).getByRole('button', { name: 'Browse all venues', exact: true });
    const target = await browse.boundingBox();
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath('homes-empty-390.png') });
    await browse.tap();
    await expect(rows(page)).toHaveCount(1);
    await expect(list(page).getByRole('button', { name: 'Homes', exact: true })).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
});

test('Homes remains visible when Stays is selected too, with matching list count', async ({ page, baseURL }, testInfo) => {
    const { errors } = await boot(page, baseURL, { venues: PROPERTY_FIXTURES });
    await expect(page.locator('#home-list-context')).toContainText('Venue listings');
    await openList(page);
    await list(page).getByRole('button', { name: 'Homes', exact: true }).tap();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Fixture Home');
    await list(page).getByRole('button', { name: 'Stays', exact: true }).tap();
    await expect(list(page).locator('.ss-mobile-sheet-head')).toContainText('2 venues');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: 'Fixture Home' })).toBeVisible();
    await expect(cards(page).filter({ hasText: 'Fixture Home' }).getByRole('button', { name: 'Compare', exact: true })).toHaveCount(0);
    await expect(cards(page).filter({ hasText: 'Fixture Hotel' }).getByRole('button', { name: 'Compare', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: testInfo.outputPath('homes-and-stays-390.png') });
    await page.getByRole('combobox', { name: 'Search venues', exact: true }).fill('zzzz-no-match');
    await list(page).getByRole('button', { name: 'Stays', exact: true }).tap();
    await expect(list(page).getByRole('heading', { name: 'No homes match this search', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
});

test('Homes waits for listings before declaring missing inventory', async ({ page, baseURL }) => {
    const { errors, venueRequest } = await boot(page, baseURL, { delayedVenues: true });
    await openList(page);
    await list(page).getByRole('button', { name: 'Homes', exact: true }).tap();
    await expect(list(page).getByRole('heading', { name: 'Checking for homes', exact: true })).toBeVisible();
    await expect.poll(venueRequest).toBeTruthy();
    await venueRequest().fulfill({ json: [PROPERTY_FIXTURES[0]] });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Fixture Home');
    expect(errors).toEqual([]);
});

test('experience shortcuts use the existing stay/date controls and comparisons', async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL);
    await page.getByRole('button', { name: 'Sunny stays Compare sun potential', exact: true }).tap();
    await expect(list(page).locator('#mobile-discovery-results')).toBeVisible();
    await expect(list(page).getByRole('button', { name: 'Stays', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const picker = list(page).locator('.ss-stay-picker');
    await expect(picker.getByRole('button', { name: 'Most sun', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await picker.getByRole('button', { name: /choose stay date$/ }).tap();
    await picker.getByRole('button', { name: 'Tomorrow', exact: true }).tap();
    await expect(list(page).locator('#home-list-context')).toContainText('Tomorrow · Tue 20 Oct · Most sun · Melbourne time');
    await cards(page).nth(0).getByRole('button', { name: 'Compare', exact: true }).tap();
    await cards(page).nth(1).getByRole('button', { name: 'Compare', exact: true }).tap();
    await picker.getByRole('button', { name: 'Compare (2/3)', exact: true }).tap();
    const comparison = page.getByRole('dialog', { name: 'Compare · Most sun', exact: true });
    await expect(comparison).toBeVisible();
    await expect(comparison.getByText('Tue 20 Oct', { exact: false }).first()).toBeVisible();
    await comparison.getByRole('button', { name: 'Close comparison', exact: true }).tap();
    await expect(comparison).toBeHidden();
    expect(errors).toEqual([]);
});

test('future room sun uses the selected date and marks geometry as potential sunlight', async ({ page, baseURL }, testInfo) => {
    const { errors } = await boot(page, baseURL);
    await page.getByRole('button', { name: 'Morning stays Explore room sun', exact: true }).tap();
    const picker = list(page).locator('.ss-stay-picker');
    await picker.getByRole('button', { name: /choose stay date$/ }).tap();
    await picker.getByLabel('Pick a date', { exact: true }).fill('2026-10-22');
    await picker.getByRole('button', { name: /choose stay date$/ }).tap();
    await expect(list(page).locator('#home-list-context')).toContainText('Thu 22 Oct · Morning coffee · Melbourne time');
    await rows(page).first().tap();
    const card = page.getByRole('article');
    await expect(card).toBeVisible();
    await card.getByRole('heading', { name: 'Sun by side of the building', exact: true }).scrollIntoViewIfNeeded();
    await expect(card.getByText('Thu 22 Oct · Melbourne time', { exact: true }).first()).toBeVisible();
    await expect(card.getByText(/of potential sun .* on Thu 22 Oct$/).first()).toBeVisible();
    await expect(card.getByText(/of potential sun .* today$/)).toHaveCount(0);
    await expect(card.getByText(/No weather forecast is shown here/).first()).toBeVisible();
    await expect(card.getByRole('img', { name: /Marker shows now/ })).toHaveCount(0);
    const screenshot = testInfo.outputPath('future-room-sun-390.png');
    await page.screenshot({ path: screenshot });
    await testInfo.attach('Selected-date room sun at 390×844', { path: screenshot, contentType: 'image/png' });
    expect(errors).toEqual([]);
});

test('Stays keeps the list and successful estimates during failed and partial room lookups', async ({ page, baseURL }) => {
    const venues = ['east', 'west'].map(id => ({ ...PROPERTY_FIXTURES[1], id, venueName: 'Hotel ' + id }));
    const requests = [];
    const { errors } = await boot(page, baseURL, {
        venues,
        roomReply: (route, id) => { requests.push({ route, id }); },
    });
    await expect(page.locator('#home-list-context')).toContainText('Venue listings');
    await list(page).getByRole('button', { name: 'Stays', exact: true }).tap();
    const east = rows(page).filter({ hasText: 'Hotel east' });
    const west = rows(page).filter({ hasText: 'Hotel west' });
    const retry = list(page).getByRole('button', { name: 'Retry estimates' });
    const checkCount = async () => {
        await expect(list(page).locator('.ss-mobile-sheet-head')).toContainText('2 venues');
        await expect(rows(page)).toHaveCount(2);
    };
    await expect.poll(() => requests.length).toBe(1);
    await checkCount();
    await expect(east).toHaveAccessibleName(/Loading sun estimate/);
    await requests[0].route.fulfill({ status: 503, json: { message: 'offline' } });
    await expect(east).toHaveAccessibleName(/Sun estimate unavailable/);
    await expect(west).toHaveAccessibleName(/Sun estimate unavailable/);
    await checkCount();

    await retry.tap();
    await expect.poll(() => requests.length).toBe(2);
    const profile = id => ({ id, roomTypes: [{ id: 'side', name: 'East room', orientation: 'E' }] });
    await requests[1].route.fulfill({ json: [profile('east')] });
    await expect(east).toHaveAccessibleName(/Morning /);
    await expect(west).toHaveAccessibleName(/Sun estimate unavailable/);
    await checkCount();
    await retry.tap();
    await expect.poll(() => requests.length).toBe(3);
    expect(requests[2].id).toBe('in.(west)');
    await expect(east).toHaveAccessibleName(/Morning /);
    await requests[2].route.fulfill({ json: [profile('west')] });
    await expect(west).toHaveAccessibleName(/Morning /);
    await expect(retry).toHaveCount(0);
    await checkCount();
    expect(errors).toEqual([]);
});

for (const pending of [true, false]) {
    test('hotel card restores its Stays row without Retry when the room batch is ' + (pending ? 'pending' : 'missing a hotel'), async ({ page, baseURL }) => {
        const venues = ['east', 'west'].map(id => ({
            ...PROPERTY_FIXTURES[1], id, venueName: 'Hotel ' + id, venue_description: 'Room details for ' + id,
            roomTypes: [{ id: 'side', name: 'East room', orientation: 'E' }],
        }));
        const requests = [];
        const { errors } = await boot(page, baseURL, {
            venues, roomReply: route => { requests.push(route); },
        });
        await expect(page.locator('#home-list-context')).toContainText('Venue listings');
        await list(page).getByRole('button', { name: 'Stays', exact: true }).tap();
        const east = rows(page).filter({ hasText: 'Hotel east' });
        const west = rows(page).filter({ hasText: 'Hotel west' });
        const retry = list(page).getByRole('button', { name: 'Retry estimates' });
        await expect.poll(() => requests.length).toBe(1);
        if (!pending) {
            await requests[0].fulfill({ json: [venues[1]] });
            await expect(east).toHaveAccessibleName(/Sun estimate unavailable/);
            await expect(retry).toBeVisible();
        }
        await east.tap();
        const card = page.getByRole('article', { name: 'Hotel east', exact: true });
        await expect(card.getByText('Room details for east')).toBeVisible();
        // The card opens on the side that suits the sun moment, so its close button is the small header's.
        await expect(card.getByText('Sunniest side for your sun moment')).toBeInViewport();
        await card.getByRole('button', { name: 'Close venue details' }).tap();
        await expect(card).toHaveCount(0);
        await openList(page);
        await expect(east).toHaveAccessibleName(/Morning /);
        if (pending) {
            await expect(west).toHaveAccessibleName(/Loading sun estimate/);
            await requests[0].fulfill({ status: 503, json: { message: 'offline' } });
            await expect(west).toHaveAccessibleName(/Sun estimate unavailable/);
            await expect(east).toHaveAccessibleName(/Morning /);
            await expect(retry).toBeVisible();
        } else {
            await expect(west).toHaveAccessibleName(/Morning /);
            await expect(retry).toHaveCount(0);
        }
        expect(requests).toHaveLength(1);
        expect(errors).toEqual([]);
    });
}

test('stay comparison distinguishes unavailable sunlight from a modelled zero without a winner', async ({ page, baseURL }, testInfo) => {
    const fixtures = [
        { id: 'unknown-a', venueName: 'Unknown Hotel A' },
        { id: 'unknown-b', venueName: 'Unknown Hotel B' },
        { id: 'blocked', venueName: 'Modelled Hotel', roomTypes: [{ id: 'east', name: 'East room', orientation: 'E',
            obstructions: [{ start: 0, end: 360, minAltitude: 90 }] }] },
    ].map(venue => ({ ...PROPERTY_FIXTURES[1], ...venue }));
    const { errors } = await boot(page, baseURL, { venues: fixtures });
    await expect(page.locator('#home-list-context')).toContainText('Venue listings');
    await page.getByRole('button', { name: 'Morning stays Explore room sun', exact: true }).tap();
    await expect(rows(page).filter({ hasText: 'Unknown Hotel A' })).toHaveAccessibleName(/Sun estimate unavailable/);
    await expect(rows(page).filter({ hasText: 'Modelled Hotel' })).toHaveAccessibleName(/No morning sun this day/);

    for (const name of ['Unknown Hotel A', 'Unknown Hotel B']) {
        await cards(page).filter({ hasText: name }).getByRole('button', { name: 'Compare', exact: true }).tap();
    }
    const compare = count => list(page).getByRole('button', { name: `Compare (${count}/3)`, exact: true });
    const dialog = page.getByRole('dialog', { name: 'Compare · Morning coffee', exact: true });
    await compare(2).tap();
    await expect(dialog.getByRole('columnheader').filter({ hasText: 'Sun estimate unavailable' })).toHaveCount(2);
    await expect(dialog.getByText('Best stay', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Close comparison', exact: true }).tap();

    await cards(page).filter({ hasText: 'Modelled Hotel' }).getByRole('button', { name: 'Compare', exact: true }).tap();
    await compare(3).tap();
    const zero = dialog.getByRole('cell', { name: '0m', exact: true });
    await expect(zero).toBeVisible();
    const headers = (await zero.getAttribute('headers')).split(' ');
    await expect(dialog.locator(`[id="${headers[0]}"]`)).toContainText('Modelled Hotel');
    await expect(dialog.locator(`[id="${headers[1]}"]`)).toHaveText('Total sun');
    await expect(dialog.getByText('No qualifying sun', { exact: true })).toHaveCount(1);
    await expect(dialog.getByText('Best stay', { exact: true })).toHaveCount(0);
    const shot = testInfo.outputPath('stay-comparison-evidence-390.png');
    await page.screenshot({ path: shot, animations: 'disabled' });
    await testInfo.attach('Modelled zero and unavailable sunlight', { path: shot, contentType: 'image/png' });
    expect(errors).toEqual([]);
});

test('a stay without sunset sun keeps the selected date in the card, report and shared link', async ({ page, baseURL }, testInfo) => {
    const { errors } = await boot(page, baseURL);
    await list(page).getByRole('button', { name: 'Stays', exact: true }).tap();
    const picker = list(page).locator('.ss-stay-picker');
    await picker.getByRole('button', { name: 'Sunset drinks', exact: true }).tap();
    await picker.getByRole('button', { name: /choose stay date$/ }).tap();
    await picker.getByLabel('Pick a date', { exact: true }).fill('2027-07-15');
    await picker.getByRole('button', { name: /choose stay date$/ }).tap();

    const search = page.getByRole('combobox', { name: 'Search venues', exact: true });
    await search.fill('Pullman Melbourne City Centre');
    await search.press('Enter');
    const row = rows(page).filter({ hasText: 'Pullman Melbourne City Centre' });
    await expect(row).toHaveAccessibleName(/No sunset sun this day/);
    await row.tap();
    const card = page.getByRole('article', { name: 'Pullman Melbourne City Centre', exact: true });
    await expect(card.getByText('Thu 15 Jul · Melbourne time', { exact: true }).first()).toBeVisible();
    await expect(card.getByText(/of potential sun .* on Thu 15 Jul$/).first()).toBeVisible();
    await expect(card.locator('[data-scene-pill]')).toHaveText('Thu 15 Jul, 11am');

    await card.getByRole('button', { name: 'See the sun report', exact: true }).tap();
    const report = page.locator('.ss-sun-report');
    await expect(report.getByText('Sun report · Thu 15 Jul', { exact: true })).toBeVisible();
    await expect(report.getByText(/^Direct sun on Thu 15 Jul/)).toBeVisible();
    await expect(report.locator('.ss-building-sun__time-pill')).toHaveText('11am');
    await expect(report.getByText('Hours of direct sun on the 15th of each month, 2027').first()).toBeVisible();
    await expect(report.locator('.ss-year-chart__now-label')).toHaveCount(0);
    await expect(page).toHaveURL(/reportDate=2027-07-15/);
    const reportUrl = page.url();
    const shot = testInfo.outputPath('winter-stay-sun-report-390.png');
    await page.screenshot({ path: shot });
    await testInfo.attach('Selected July date in the Sun Report', { path: shot, contentType: 'image/png' });

    await report.getByRole('button', { name: 'Back', exact: true }).tap();
    await expect(report).toBeHidden();
    await expect(card.getByText('Thu 15 Jul · Melbourne time', { exact: true }).first()).toBeVisible();
    await page.goto(reportUrl);
    await expect(report.getByText(/^Direct sun on Thu 15 Jul/)).toBeVisible();
    expect(errors).toEqual([]);
});

test('keyboard presets, missing weather and empty results stay usable', async ({ page, baseURL }) => {
    const { errors } = await boot(page, baseURL, { unavailable: true });
    const finder = page.getByRole('region', { name: 'Find your kind of day', exact: true });
    await expect(page.locator('#home-list-context')).toContainText('Sample listings · forecast unavailable');
    const options = finder.getByRole('group', { name: 'Find an experience', exact: true }).getByRole('button');
    const targets = await options.evaluateAll(buttons => buttons.map(button => ({ w: button.getBoundingClientRect().width, h: button.getBoundingClientRect().height })));
    expect(targets).toHaveLength(4);
    expect(targets.every(target => target.w >= 44 && target.h >= 44)).toBe(true);
    await options.first().focus();
    await page.keyboard.press('Tab');
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(list(page).getByRole('button', { name: 'Cosy', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page).locator('#mobile-discovery-results')).toBeFocused();
    await page.getByRole('combobox', { name: 'Search venues', exact: true }).fill('zzzz-no-such-venue');
    await expect(list(page).getByRole('button', { name: /clear filters/i })).toBeVisible();
    await expect(list(page).locator('#home-list-context')).toContainText('forecast unavailable');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    expect(errors).toEqual([]);
});

test('loading and successful live-source states have honest labels', async ({ page, baseURL }) => {
    const { errors, venueRequest } = await boot(page, baseURL, { delayedVenues: true });
    const finder = page.getByRole('region', { name: 'Find your kind of day', exact: true });
    await expect(page.locator('#home-list-context')).toContainText('Loading listings');
    await expect.poll(venueRequest).toBeTruthy();
    await venueRequest().fulfill({ json: [{ id: 'fixture-cafe', venue_name: 'Fixture Cafe', lat: -37.81, lng: 144.96,
        typeLabel: 'Cafe', typeCategory: 'Bar', tags: ['Outdoor Seating'] }] });
    await expect(page.locator('#home-list-context')).toContainText('Venue listings · Open-Meteo forecast');
    await expect(page.locator('#home-list-context')).not.toContainText('Sample listings');
    expect(errors).toEqual([]);
});

for (const [width, height] of [[320, 568], [768, 1024], [1440, 1024]]) {
    test.describe(`experience discovery at ${width}px`, () => {
        test.use({ viewport: { width, height }, isMobile: width < 1024 });
        test('fits and keeps the stay intent tappable', async ({ page, baseURL }) => {
            const { errors } = await boot(page, baseURL);
            if (width >= 768) {
                const header = await page.locator('header.ss-map-first-topbar').boundingBox();
                expect(header.width).toBeLessThanOrEqual(358);
            }
            if (width >= 1024) {
                const clipped = await page.locator('.ss-sidebar .ss-experience-options > button')
                    .evaluateAll(buttons => buttons.some(button => button.scrollWidth > button.clientWidth));
                expect(clipped).toBe(false);
            }
            await page.getByRole('button', { name: 'Morning stays Explore room sun', exact: true }).click();
            const picker = page.locator('.ss-stay-picker').filter({ visible: true });
            await expect(picker.getByRole('button', { name: 'Morning coffee', exact: true })).toHaveAttribute('aria-pressed', 'true');
            if (width === 320) {
                await picker.getByRole('button', { name: /choose stay date$/ }).tap();
                await picker.getByLabel('Pick a date', { exact: true }).fill('2026-10-22');
                await expect(picker.getByLabel('Pick a date', { exact: true })).toHaveValue('2026-10-22');
                const scroller = list(page).locator('[data-virtuoso-scroller="true"]');
                expect((await scroller.boundingBox()).height).toBeGreaterThan(44);
                await picker.getByRole('button', { name: /choose stay date$/ }).tap();
                await expect(rows(page).first()).toBeVisible();
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            expect(errors).toEqual([]);
        });
    });
}
