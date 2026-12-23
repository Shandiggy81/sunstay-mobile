import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

const id = 'shared-link-replay-only';
const name = 'Shared Link Test Venue';
const venue = { id, venueName: name, lat: -37.812, lng: 144.964, typeCategory: 'Cafe' };
const other = { ...venue, id: 'another-venue', venueName: 'A different venue' };
const link = '/?venue=' + id + '&from=messenger';
const notice = page => page.locator('[data-shared-venue-notice]');

async function boot(page, baseURL, responses, target = link) {
    let attempts = 0;
    await page.clock.setFixedTime(NOW);
    await page.context().routeWebSocket('**', socket => socket.close());
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/rest/v1/venues') {
            // Only catalogue pages count towards the initial-load retry budget.
            const selected = url.searchParams.get('id');
            if (selected?.startsWith('eq.')) return route.fulfill({ json: [{ id: selected.slice(3) }] });
            const response = responses[Math.min(attempts++, responses.length - 1)];
            const result = typeof response === 'function' ? await response() : response;
            return result === null
                ? route.fulfill({ status: 503, json: { code: 'TEST', message: 'Temporary lookup failure' } })
                : route.fulfill({ json: result });
        }
        if (url.hostname === 'api.open-meteo.com') return route.fulfill({ json: weather });
        return route.abort('blockedbyclient');
    });
    await page.goto(target);
    return () => attempts;
}

test('a first failure retains the shared venue and the automatic retry opens it', async ({ page, baseURL }) => {
    const attempts = await boot(page, baseURL, [null, [venue]]);
    await expect(notice(page).getByText('Couldn’t load this venue. Try again.')).toBeVisible();
    await expect(page).toHaveURL(/venue=shared-link-replay-only&from=messenger$/);
    await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
    await expect(page).toHaveURL(/venue=shared-link-replay-only&from=messenger$/);
    await expect(notice(page)).toHaveCount(0);
    expect(attempts()).toBe(2);
});

test('after repeated errors a manual retry opens the original venue, not a fallback', async ({ page, baseURL }) => {
    const attempts = await boot(page, baseURL, [null, null, [venue]]);
    await expect.poll(attempts).toBe(2);
    const retry = notice(page).getByRole('button', { name: 'Try again', exact: true });
    await expect(retry).toBeVisible();
    await expect(page).toHaveURL(/venue=shared-link-replay-only&from=messenger$/);
    await expect(page.getByRole('article', { name, exact: true })).toHaveCount(0);
    await retry.tap();
    await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
    await expect(page).toHaveURL(/venue=shared-link-replay-only&from=messenger$/);
    expect(attempts()).toBe(3);
});

test('a successful lookup without the shared venue explains why and lets guests browse', async ({ page, baseURL }) => {
    const attempts = await boot(page, baseURL, [[other]]);
    await expect(notice(page).getByText('This venue isn’t in the current list.')).toBeVisible();
    await expect(notice(page).getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(/venue=shared-link-replay-only&from=messenger$/);
    await notice(page).getByRole('button', { name: 'Browse venues' }).tap();
    await expect(page).toHaveURL(/\?from=messenger$/);
    await expect(notice(page)).toHaveCount(0);
    await expect(page.getByRole('article', { name: other.venueName, exact: true })).toHaveCount(0);
    expect(attempts()).toBe(1);
});


const espyLink = '/?venue=dv-21&from=messenger';
const recoveredEspy = { ...venue, id: 'dv-21', venueName: 'The Espy (live fixture)', opening_hours: 'Fixture hours: 1pm–9pm.',
    hoursVerifiedAt: '2026-12-17', hoursSourceUrl: 'https://example.com/opening-hours' };

test('a shared bundled venue updates its open card as soon as live data returns', async ({ page, baseURL }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await boot(page, baseURL, [null, () => gate], espyLink);
    try {
        const bundled = page.getByRole('article', { name: 'The Espy', exact: true });
        await expect(bundled).toBeVisible();
        await expect(bundled.locator('[data-venue-glance]').getByText(/Sun–Thu 12pm/)).toBeVisible();
        release([recoveredEspy]);
        await expect(page.getByRole('article', { name: recoveredEspy.venueName, exact: true })
            .locator('[data-venue-glance]').getByText(recoveredEspy.opening_hours)).toBeVisible();
        await expect(bundled).toHaveCount(0);
        await expect(page).toHaveURL(/venue=dv-21&from=messenger$/);
    } finally {
        release([recoveredEspy]);
    }
});

test('a retry does not reopen a bundled card the guest closed', async ({ page, baseURL }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const attempts = await boot(page, baseURL, [null, () => gate], espyLink);
    try {
        const bundled = page.getByRole('article', { name: 'The Espy', exact: true });
        await bundled.getByRole('button', { name: 'Close venue details' }).tap();
        await expect(page).toHaveURL(/\?from=messenger$/);
        await expect.poll(attempts).toBe(2);
        const finished = page.waitForResponse(response => response.url().includes('/rest/v1/venues') && response.ok());
        release([recoveredEspy]);
        await finished;
        await expect(page).toHaveURL(/\?from=messenger$/);
        await expect(page.getByRole('article', { name: recoveredEspy.venueName, exact: true })).toHaveCount(0);
    } finally {
        release([recoveredEspy]);
    }
});
