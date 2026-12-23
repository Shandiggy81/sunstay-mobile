import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { weather } from './fixtures/weather.js';

test('verified report: sign in, post, filter as a guest, turn off; no preview leakage', async ({ page, baseURL }) => {
  const errors = [];
  const now = Date.parse('2026-10-19T02:00:00Z');
  const name = 'The Corner Hotel';
  const writes = [];
  const area = { id: 'roof', name: 'Rooftop', kind: 'open', kinds: ['sunshine', 'umbrellas'] };
  const report = { venueId: 'dv-18', areaId: area.id, area: area.name, areaKind: area.kind,
    kind: 'sunshine', source: 'venue_staff', confirmed: true, updatedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 1800000).toISOString() };
  let active = false;
  let createUser;
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(now);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.addInitScript(preview => localStorage.setItem('ss-partner-live-preview', JSON.stringify(preview)),
    { savedAt: now, features: { 'dv-18': { areaUpdates: [{ ...report, kind: 'umbrellas' }] } } });
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com') return route.fulfill({ json: weather });
    if (url.origin !== FAKE_SUPABASE_URL) return route.abort('blockedbyclient');
    const rpc = url.pathname.split('/').at(-1);
    if (rpc === 'otp') {
      createUser = request.postDataJSON().create_user;
      return route.fulfill({ json: {} });
    }
    if (rpc === 'verify') return route.fulfill({ json: {
      access_token: 'fake-access', refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600,
      user: { id: 'manager-fixture', email: 'staff@example.invalid' },
    } });
    if (rpc === 'managed_report_areas') return route.fulfill({ json: [area] });
    if (rpc === 'guest_area_reports') return route.fulfill({ json: active ? [report] : [] });
    if (rpc === 'set_area_report') {
      writes.push(request.postDataJSON());
      active = writes.at(-1).p_minutes > 0;
      return route.fulfill({ status: 204 });
    }
    return route.abort('blockedbyclient');
  });
  await page.goto('/?venue=dv-18');
  const card = page.getByRole('dialog', { name: name + ' details' });
  const open = card.getByRole('button', { name: /^Run The Corner Hotel/ });
  await open.click();
  const panel = page.getByRole('dialog', { name, exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('switch', { name: /Sun on seating/ })).toHaveCount(0);
  await panel.getByLabel('Manager email').fill('staff@example.invalid');
  await panel.getByRole('button', { name: 'Send sign-in code' }).click();
  await panel.getByLabel('Email code').fill('123456');
  await panel.getByRole('button', { name: 'Verify code' }).click();
  expect(createUser).toBe(false);
  const sun = panel.getByRole('switch', { name: /Sun on seating/ });
  await expect(sun).toHaveAttribute('aria-checked', 'false');
  await expect(panel.getByRole('switch', { name: /Umbrellas up/ })).toHaveAttribute('aria-checked', 'false');
  await sun.click();
  await expect(card.locator('.ss-venue-live-note')).toContainText('Sun on seating · Rooftop');
  await expect(card.locator('.ss-venue-live-note')).toContainText('Reported by venue staff');
  await panel.getByRole('button', { name: 'Close partner preview' }).click();
  await card.getByRole('button', { name: 'Close venue details' }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const filters = page.getByRole('dialog', { name: 'Filters' });
  await filters.getByRole('button', { name: 'Sun on seating' }).click();
  await filters.getByRole('button', { name: 'Show 1 venue', exact: true }).click();
  await page.getByRole('button', { name: /Show venue list$/ }).click();
  await page.getByRole('button', { name: /^Venue: .*Sun on seating .*venue report/ }).first().click();
  await open.click();
  await sun.click();
  await expect(card.locator('.ss-venue-live-note')).toHaveCount(0);
  expect(writes.map(w => [w.p_venue, w.p_area, w.p_kind, w.p_minutes])).toEqual([
    ['dv-18', 'roof', 'sunshine', 30], ['dv-18', 'roof', 'sunshine', 0],
  ]);
  expect(errors).toEqual([]);
});
