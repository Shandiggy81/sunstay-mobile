import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { weather } from './fixtures/weather.js';
import { demoVenues } from '../src/data/demoVenues.js';

// Sunny's answers through the real ChatWidget: a lunch or a drink never gets a
// gallery, a museum or a square, the sun is only promised when the top bar's sky
// shows it, and an ask nothing matches is answered on the phone, without venues.
// dv-29, dv-30 and dv-31 are the live ids of those three places, which have no
// typeCategory and score high for sun; the coordinates are test values.
const NOW = new Date('2026-10-19T01:30:00Z'); // 12:30pm Melbourne (AEDT)
const LANDMARKS = ['dv-29', 'dv-30', 'dv-31'];
const venues = [
  ...demoVenues,
  { id: 'dv-29', venueName: 'NGV International', typeCategory: null, typeLabel: 'Art gallery', vibe: 'Art gallery', suburb: 'Southbank', lat: -37.822595, lng: 144.9689, tags: ['Free Entry'] },
  { id: 'dv-30', venueName: 'ACMI', typeCategory: null, typeLabel: 'Screen culture museum', vibe: 'Screen culture museum', suburb: 'CBD', lat: -37.8176, lng: 144.969, tags: ['Free Entry'] },
  { id: 'dv-31', venueName: 'Federation Square', typeCategory: null, typeLabel: 'Public square', vibe: 'Public square', suburb: 'CBD', lat: -37.81774, lng: 144.969156, tags: ['Free Entry'] },
];
const LANDMARK_NAMES = /NGV International|ACMI|Federation Square/;
// Fresh readings for the map's venues: the landmarks get the most sun, as they did live,
// and come first, so Sunny's 40-venue cap would keep them if nothing left them out.
const SUN_10_TO_4 = Array.from({ length: 24 }, (_, h) => (h >= 10 && h < 16 ? 1 : 0));
const firstLandmarks = [...venues.slice(-3), ...venues.slice(0, -3)];
const readings = firstLandmarks.filter((v) => v.lat != null).map((v) => {
  const sun = LANDMARKS.includes(v.id) ? 0.99 : 0.7;
  return { id: v.id, name: v.venueName, lat: v.lat, lng: v.lng, sun_now: sun, effective_sun: sun, sun_hour_fraction: SUN_10_TO_4,
    wind_shelter_score: 0.8, effective_wind: 1, comfort_hint: 'sunny_calm', geometry_confidence: 0.9,
    weather_computed_at: new Date(NOW.getTime() - 5 * 60_000).toISOString() };
});

function skyAt(cloudy) {
  const w = structuredClone(weather);
  Object.assign(w.current, { time: '2026-10-19T12:30' });
  if (cloudy) {
    Object.assign(w.current, { weather_code: 3, cloud_cover: 100, shortwave_radiation: 120, uv_index: 2 });
    w.hourly.weather_code = w.hourly.weather_code.map(() => 3);
    w.hourly.cloud_cover = w.hourly.cloud_cover.map(() => 100);
    w.hourly.shortwave_radiation = w.hourly.shortwave_radiation.map((value) => Math.min(value, 120));
  }
  return w;
}

async function boot(page, baseURL, { cloudy = false } = {}) {
  const posts = [];
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', (socket) => socket.close());
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: skyAt(cloudy) });
    if (url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith('/rpc/venues_in_bbox')) return route.fulfill({ json: readings });
    if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/rest/v1/venues') {
      const id = url.searchParams.get('id');
      return route.fulfill({ json: id ? venues.filter((v) => id === `eq.${v.id}`) : venues });
    }
    if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/functions/v1/chat-sunny') {
      const headers = { 'access-control-allow-origin': baseURL, 'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type, apikey, authorization' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      posts.push(request.postDataJSON());
      return route.fulfill({ json: { reply: `Fixture reply ${posts.length}.`, toolCalls: [] }, headers });
    }
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Show venue list$/ })).toHaveAttribute('aria-label', /^59 venues\b/);
  await page.getByRole('button', { name: 'Ask Sunny', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ask Sunny', exact: true });
  const input = dialog.getByRole('textbox', { name: 'Message Sunny' });
  await expect(input).toBeVisible();
  const log = dialog.getByRole('log');
  const send = async (text) => {
    await input.fill(text);
    await input.press('Enter');
  };
  return { posts, log, send };
}

const sentIds = (post) => post.sunnyContext.visibleVenues.map((v) => v.id);
const picksIn = (log) => log.getByRole('list', { name: 'Suggested venues' }).last().getByRole('button');

test('a clear noon: sun-led picks are places to sit, and lunch and drink asks reach Sunny without landmarks', async ({ page, baseURL }) => {
  const { posts, log, send } = await boot(page, baseURL);

  await send('Sunny spot right now');
  await expect(log.getByText(/These are getting the best sun right now\.$/)).toBeVisible();
  await expect(picksIn(log)).toHaveCount(3);
  await expect(picksIn(log).filter({ hasText: LANDMARK_NAMES })).toHaveCount(0);
  expect(posts).toHaveLength(0);

  await send('Lunch in Fitzroy');
  await expect(log.getByText('Fixture reply 1.', { exact: true })).toBeVisible();
  expect(posts[0].sunnyContext.placeAsked).toBe('Fitzroy');
  expect(sentIds(posts[0]).length).toBeGreaterThan(3);
  expect(sentIds(posts[0]).some((id) => LANDMARKS.includes(id))).toBe(false);

  await send('Somewhere outdoors for a drink');
  await expect(log.getByText('Fixture reply 2.', { exact: true })).toBeVisible();
  expect(sentIds(posts[1]).length).toBeGreaterThan(3);
  expect(sentIds(posts[1]).some((id) => LANDMARKS.includes(id))).toBe(false);

  await send('Rooftop bar tonight');
  await expect(log.getByText('Fixture reply 3.', { exact: true })).toBeVisible();
  const tonight = posts[2].sunnyContext.visibleVenues;
  expect(tonight.length).toBeGreaterThan(0);
  expect(tonight.some((v) => LANDMARKS.includes(v.id) || 'sunWindow' in v || 'sunMoments' in v)).toBe(false);

  await send('pram friendly bar in Fitzroy');
  await expect(log.getByText("I can't see a pram friendly bar in Fitzroy listed on the map, so I won't guess. Try another suburb, or check with the venue.", { exact: true })).toBeVisible();
  expect(posts).toHaveLength(3);

  // A gallery question still reaches Sunny with the galleries.
  await send('Which galleries by the river are worth a look?');
  await expect(log.getByText('Fixture reply 4.', { exact: true })).toBeVisible();
  expect(LANDMARKS.every((id) => sentIds(posts[3]).includes(id))).toBe(true);
});

test('an overcast noon: Sunny says cloud is blocking the sun, as the top bar does', async ({ page, baseURL }) => {
  const { posts, log, send } = await boot(page, baseURL, { cloudy: true });

  await send('Sunny spot right now');
  await expect(log.getByText('Cloud is blocking the sun right now. These get the best sun when it clears.', { exact: true })).toBeVisible();
  await expect(log.getByText(/getting the best sun right now/)).toHaveCount(0);
  await expect(picksIn(log).filter({ hasText: LANDMARK_NAMES })).toHaveCount(0);
  expect(posts).toHaveLength(0);
});
