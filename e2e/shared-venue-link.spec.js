import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

const id = 'shared-link-replay-only';
const name = 'Shared Link Test Venue';
const venue = { id, venueName: name, lat: -37.812, lng: 144.964, typeCategory: 'Cafe' };
const other = { ...venue, id: 'another-venue', venueName: 'A different venue' };
const link = '/?venue=' + id + '&from=messenger';
const notice = page => page.locator('[data-shared-venue-notice]');

async function boot(page, baseURL, responses) {
    let attempts = 0;
    await page.clock.setFixedTime(NOW);
    await page.context().routeWebSocket('**', socket => socket.close());
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/rest/v1/venues') {
            const result = responses[Math.min(attempts++, responses.length - 1)];
            return result === null
                ? route.fulfill({ status: 503, json: { code: 'TEST', message: 'Temporary lookup failure' } })
                : route.fulfill({ json: result });
        }
        if (url.hostname === 'api.open-meteo.com') return route.fulfill({ json: weather });
        return route.abort('blockedbyclient');
    });
    await page.goto(link);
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
