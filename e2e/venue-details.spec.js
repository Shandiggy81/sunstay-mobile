import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

const brief = { id: 'test-stay', venueName: 'Test Hotel', lat: -37.81, lng: 144.96, typeCategory: 'Hotel' };
const details = {
    id: brief.id, venue_description: 'A sunny balcony above the gardens.',
    access_step_free_entry: true, opening_hours: '9am to 5pm daily', hoursVerifiedAt: '2026-10-01',
    hoursSourceUrl: 'https://hotel.example/hours',
    roomTypes: [{ id: 'east', name: 'East room', orientation: 'E' }],
};

async function start(page, baseURL, url, { failFirst = false, row = brief, extra = details } = {}) {
    const requests = [];
    await page.clock.setFixedTime(NOW);
    await page.context().routeWebSocket('**', socket => socket.close());
    await page.route('**/*', route => {
        const request = new URL(route.request().url());
        if (request.origin === baseURL) return route.continue();
        if (request.hostname === 'api.open-meteo.com') return route.fulfill({ json: weather });
        if (request.origin === FAKE_SUPABASE_URL && request.pathname === '/rest/v1/venues') {
            const id = request.searchParams.get('id');
            requests.push({ id, fields: request.searchParams.get('select').split(',') });
            if (!id) return route.fulfill({ json: [row] });
            if (failFirst && requests.length === 2) return route.fulfill({ status: 503, json: { message: 'offline' } });
            return route.fulfill({ json: id === 'eq.' + row.id ? [extra] : [] });
        }
        return route.abort('blockedbyclient');
    });
    await page.goto(url);
    return requests;
}

test('a shared card retries independently and reuses details when reopened from the list', async ({ page, baseURL }) => {
    const requests = await start(page, baseURL, '/?venue=test-stay', { failFirst: true });
    const card = page.getByRole('article', { name: brief.venueName, exact: true });
    await card.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(card.getByText(details.venue_description)).toBeVisible();
    await expect(card.getByText('Step-free entry', { exact: true })).toBeAttached();
    expect(requests[0].fields).not.toContain('*');
    expect(requests[0].fields).not.toContain('roomTypes');
    expect(requests[0].fields.some(field => /^(access_|hours|data_source)/.test(field))).toBe(false);
    expect(requests[1].fields).toEqual(expect.arrayContaining(['roomTypes', 'access_step_free_entry', 'hoursSourceUrl']));
    await card.getByRole('button', { name: 'Close venue details' }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole('button', { name: /Show venue list$/ }).click();
    await page.getByRole('button', { name: /^Venue: Test Hotel/ }).click();
    await expect(card.getByText(details.venue_description)).toBeVisible();
    expect(requests.map(r => r.id)).toEqual([null, 'eq.test-stay', 'eq.test-stay']);
});

test("a card never says the venue hasn't confirmed something it is still loading, or couldn't load", async ({ page, baseURL }) => {
    let answer;
    const held = new Promise(resolve => { answer = resolve; });
    await start(page, baseURL, 'about:blank');
    await page.route(url => url.origin === FAKE_SUPABASE_URL && url.searchParams.get('id') === 'eq.' + brief.id, async route => {
        await held;
        return route.fulfill({ status: 503, json: { message: 'offline' } });
    }, { times: 1 });
    await page.goto('/?venue=test-stay');
    const card = page.getByRole('article', { name: brief.venueName, exact: true });
    const unconfirmed = card.getByText(/(not yet|aren't|not) confirmed/);
    await expect(card.getByText('Checking opening hours…', { exact: true })).toBeAttached();
    await expect(card.getByText('Checking access details…', { exact: true })).toBeAttached();
    await expect(unconfirmed).toHaveCount(0);
    answer();
    await expect(card.getByText('We couldn’t load opening hours.', { exact: true })).toBeAttached();
    await expect(card.getByText('We couldn’t load access details.', { exact: true })).toBeAttached();
    await expect(unconfirmed).toHaveCount(0);
    await card.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(card.getByText(details.opening_hours, { exact: true }).last()).toBeAttached();
    await expect(card.getByText('Step-free entry', { exact: true })).toBeAttached();
    await expect(card.getByText(/^(Checking|We couldn’t load)/)).toHaveCount(0);
});

test('access details a partner typed on this device stay up when the venue record fails to load', async ({ page, baseURL }) => {
    await page.addInitScript(id => localStorage.setItem('ss-partner-tools',
        JSON.stringify({ [id]: { access: { access_lift: true }, updatedAt: '2026-10-01T00:00:00Z' } })), brief.id);
    await start(page, baseURL, '/?venue=test-stay', { failFirst: true });
    const card = page.getByRole('article', { name: brief.venueName, exact: true });
    await expect(card.getByText('We couldn’t load opening hours.', { exact: true })).toBeAttached();
    await expect(card.getByText('Lift to every guest area', { exact: true })).toBeAttached();
    await expect(card.getByText('From the partner preview on this device', { exact: true })).toBeAttached();
    await expect(card.getByText('We couldn’t load access details.', { exact: true })).toHaveCount(0);
});

test('a direct hotel report waits for the requested room profile without opening a card', async ({ page, baseURL }) => {
    const requests = await start(page, baseURL, '/?report=test-stay');
    const report = page.getByRole('dialog', { name: brief.venueName, exact: true });
    await expect(report.locator('.ss-sun-report__sides')).toBeVisible();
    expect(requests.map(r => r.id)).toEqual([null, 'eq.test-stay']);
});

test('a report built into the app stays up while the live record loads, then takes its rooms', async ({ page, baseURL }) => {
    const row = { ...brief, id: 'dv-melb-stay-01', venueName: 'Pullman Melbourne City Centre' };
    const gates = {};
    await start(page, baseURL, 'about:blank', { row, extra: { ...details, id: row.id } });
    for (const [name, id] of [['list', null], ['record', 'eq.' + row.id]]) {
        const open = new Promise(resolve => { gates[name] = resolve; });
        await page.route(url => url.origin === FAKE_SUPABASE_URL && url.pathname === '/rest/v1/venues' && url.searchParams.get('id') === id,
            async route => { await open; return route.fallback(); });
    }
    await page.goto('/?report=' + row.id);
    const report = page.getByRole('dialog', { name: row.venueName, exact: true });
    const sides = report.locator('.ss-sun-report__side');
    await expect(sides).toHaveCount(4);
    const asked = page.waitForRequest(request => request.url().includes('id=eq.' + row.id));
    gates.list();
    await asked;
    await expect(report.getByText('Finding your hotel…', { exact: true })).toHaveCount(0);
    await expect(sides).toHaveCount(4);
    gates.record();
    await expect(sides).toHaveCount(1);
});

test('local partner service hours override the cached read without another fetch', async ({ page, baseURL }) => {
    const row = { ...brief, id: 'test-cafe', venueName: 'Local Cafe', typeCategory: 'Bar', typeLabel: 'Cafe' };
    const requests = await start(page, baseURL, '/?venue=test-cafe', { row, extra: { id: row.id, hours: null } });
    await page.getByRole('button', { name: /^Run Local Cafe\?/ }).click();
    const panel = page.getByRole('dialog', { name: row.venueName, exact: true });
    await panel.getByRole('button', { name: /^Add your service hours/ }).click();
    const hours = panel.locator('[data-partner-sheet="hours"]');
    await hours.getByRole('button', { name: 'Mon Closed' }).click();
    await hours.getByLabel('Mon opening time').fill('08:00');
    await hours.getByLabel('Mon closing time').fill('18:00');
    await hours.getByRole('button', { name: 'Preview service hours' }).click();
    await panel.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Hours not set', exact: true })).toHaveCount(0);
    await expect(panel.locator('[data-partner-open]')).toContainText('6pm');
    expect(requests.map(r => r.id)).toEqual([null, 'eq.test-cafe']);
});

test('the card credits its sources and says where to report a mistake', async ({ page, baseURL }) => {
    const row = { ...brief, id: 'test-bar', venueName: 'Local Bar', typeCategory: 'Bar', typeLabel: 'Bar' };
    await start(page, baseURL, '/?venue=test-bar', { row, extra: { id: row.id, data_source: 'osm' } });
    const card = page.getByRole('article', { name: row.venueName, exact: true });
    await expect(card.getByRole('link', { name: 'Weather data by Open-Meteo.com', exact: true })).toHaveAttribute('href', 'https://open-meteo.com/');
    const source = card.getByRole('note', { name: 'Listing source' });
    await expect(source).toContainText('Listing from OpenStreetMap contributors (ODbL). Not yet verified by SunStay.');
    await expect(source.getByRole('link', { name: '© OpenStreetMap contributors', exact: true })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    const mistake = card.getByRole('link', { name: 'Something wrong? Email sunstayglobal@gmail.com', exact: true });
    const mail = new URL(await mistake.getAttribute('href'));
    expect(mail.protocol + mail.pathname).toBe('mailto:sunstayglobal@gmail.com');
    expect(mail.searchParams.get('subject')).toBe('Local Bar on SunStay');
    expect(mail.searchParams.get('body')).toContain(`${baseURL}/?venue=test-bar`);
    for (const link of [mistake, ...await source.getByRole('link').all()]) expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
});
