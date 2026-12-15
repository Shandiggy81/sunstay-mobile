import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { config as edgeConfig } from '../../netlify/edge-functions/skyline-pilot.js';
import { markerScoreFromMicroclimate, readMicroclimate, resolveSunFraction } from './microclimate.js';
import { shadeByHour } from './outsideToday.js';
import { resolveOverviewScore } from './resolveOverviewScore.js';
import {
    readServerSkylinePilot, skylinePilotAgeMs, skylinePilotRefreshDelay, withServerSkylinePilot, SKYLINE_PILOT_GRACE_MS,
} from './skylinePilot.js';
import { skylinePilotResponse } from './skylinePilotEndpoint.js';

const industryBeans = { id: 'clue-2024-105929-383', lat: -37.8153876764101, lng: 144.963202782578, typeLabel: 'Cafe' };
const apollo = { id: 'osm-node-12882574782', lat: -37.815966, lng: 144.968977 };
const square = { id: 'dv-31', lat: -37.817740, lng: 144.969156 };
// Industry Beans Lt Collins' stored skyline from the 9 December coverage audit.
const horizon = [
    54.122, 51.347, 47.203, 41.249, 32.911, 16.667, 13.821, 15.779, 75.806,
    83.837, 85.463, 86.323, 86.829, 87.136, 86.666, 86.769, 86.772, 86.673,
    86.457, 86.085, 85.472, 84.432, 82.483, 77.909, 49.35, 16.429, 67.982,
    66.673, 64.479, 61.033, 55.334, 64.737, 71.332, 74.692, 71.486, 66.713,
];
const day = '2026-12-09';
const now = new Date(`${day}T12:00:00+11:00`);
const previewHour = 14 * 60;
const baseProfile = {
    geometry_confidence: 0.99,
    sun_hour_fraction: Array(24).fill(0.2),
    sun_now: 0.2,
    effective_sun: 0.2,
    weather_computed_at: now.toISOString(),
};
const byId = { [industryBeans.id]: { ...baseProfile, id: industryBeans.id }, [apollo.id]: { ...baseProfile, id: apollo.id } };

function weatherFor({ cloudAt14 = 0, rainAt14 = false, hours = 24 } = {}) {
    return {
        source: 'open-meteo',
        utcOffsetSeconds: 11 * 3600,
        hourly: {
            time: Array.from({ length: hours }, (_, hour) => `${day}T${String(hour).padStart(2, '0')}:00`),
            cloud_cover: Array.from({ length: hours }, (_, hour) => hour === 14 ? cloudAt14 : 0),
            precipitation_probability: Array.from({ length: hours }, (_, hour) => hour === 14 && rainAt14 ? 90 : 0),
        },
    };
}

const profileRows = [
    { venue_id: industryBeans.id, venues: industryBeans, sun_horizon_deg: horizon, geometry_confidence: 0.99 },
    { venue_id: apollo.id, venues: apollo, sun_horizon_deg: null, geometry_confidence: 0.99 },
];
const request = new Request('https://preview.example/api/skyline-pilot');
const config = {
    VITE_SUPABASE_URL: 'https://sunstay.example',
    VITE_SUPABASE_ANON_KEY: 'public-test-key',
};

function run(weather, options = {}) {
    return skylinePilotResponse(request, {
        context: 'deploy-preview',
        env: key => config[key],
        now: () => now,
        fetchImpl: async (url, { headers }) => {
            assert.equal(url.origin, config.VITE_SUPABASE_URL);
            assert.equal(url.pathname, '/rest/v1/microclimate_profiles');
            assert.equal(headers.apikey, config.VITE_SUPABASE_ANON_KEY);
            assert.equal(url.searchParams.get('venue_id'), 'in.(clue-2024-105929-383,dv-20,dv-22)');
            return Response.json(profileRows);
        },
        loadWeather: async () => weather,
        ...options,
    });
}
async function apply(weather, profiles = byId) {
    const response = await run(weather);
    assert.equal(response.status, 200);
    const result = readServerSkylinePilot(await response.json(), +now);
    return withServerSkylinePilot(profiles, result, now);
}

test('2pm at Industry Beans uses 60 clear-sky minutes on the card, score and map', async () => {
    const profiles = await apply(weatherFor());
    const entry = profiles[industryBeans.id];
    const daily = entry.skylinePilot.daily;
    assert.equal(entry.skylinePilot.date, day);
    assert.equal(shadeByHour({ windows: daily.windows }).hours[14], 1);
    assert.equal(markerScoreFromMicroclimate(readMicroclimate(entry, previewHour, now)), 100);
    assert.equal(resolveOverviewScore({ microclimateEntry: entry, todMinutes: previewHour, now }).score, 100);
    assert.equal(byId[industryBeans.id].sun_hour_fraction[14] * 60, 12);
    assert.equal(profiles[apollo.id], byId[apollo.id]);
    assert.equal(resolveSunFraction(profiles[apollo.id], previewHour, now), 0.2);
    assert.equal(profiles[square.id], undefined);
    assert.equal(resolveSunFraction(profiles[square.id], previewHour, now), null);
});

test('cloud and rain change the forecast score while preserving the calculated sun windows', async () => {
    const cloudy = (await apply(weatherFor({ cloudAt14: 80 })))[industryBeans.id];
    const rainy = (await apply(weatherFor({ rainAt14: true })))[industryBeans.id];
    assert.equal(cloudy.skylinePilot.forecast.hours[14].kind, 'cloud');
    assert.equal(rainy.skylinePilot.forecast.hours[14].kind, 'rain');
    assert.equal(resolveSunFraction(cloudy, previewHour, now), 0.25);
    assert.equal(resolveSunFraction(rainy, previewHour, now), 0);
    assert.deepEqual(cloudy.skylinePilot.daily.windows, rainy.skylinePilot.daily.windows);
});

test('the existing curve remains available across missing forecast, stale data and local date rollover', async () => {
    const missingHour = (await apply(weatherFor({ hours: 13 })))[industryBeans.id];
    assert.equal(resolveSunFraction(missingHour, previewHour, now), 0.2);
    const expiredProfiles = { [industryBeans.id]: { ...baseProfile, expires_at: now.toISOString() } };
    assert.equal(await apply(weatherFor(), expiredProfiles), expiredProfiles);
    assert.equal(await apply({ ...weatherFor(), source: 'demo' }), byId);
    const entry = (await apply(weatherFor()))[industryBeans.id];
    assert.equal(resolveSunFraction(entry, previewHour, new Date('2026-12-09T13:00:00Z')), 0.2);
});

test('disabled deployments never make upstream requests', async () => {
    const fail = async () => assert.fail('A disabled pilot must not access an upstream service');
    const production = await run(weatherFor(), { context: 'production', fetchImpl: fail, loadWeather: fail });
    const disabled = await run(weatherFor(), {
        env: key => key === 'SUNSTAY_SKYLINE_PILOT' ? 'off' : config[key],
        fetchImpl: fail,
        loadWeather: fail,
    });
    assert.equal(production.status, 404);
    assert.equal(disabled.status, 404);
});

test('server response failures and expired hourly results fall back to the existing curve', async () => {
    const unavailable = await run(weatherFor(), { loadWeather: async () => { throw new Error('Weather unavailable'); } });
    assert.equal(unavailable.status, 503);
    assert.equal(withServerSkylinePilot(byId, readServerSkylinePilot(await unavailable.json(), +now), now), byId);
    const response = await run(weatherFor());
    const result = readServerSkylinePilot(await response.json(), +now);
    const refreshing = withServerSkylinePilot(byId, result, new Date(result.expiresAt));
    assert.equal(refreshing[industryBeans.id].skylinePilot, result.venues[industryBeans.id]);
    assert.equal(withServerSkylinePilot(byId, result, new Date(result.expiresAt + SKYLINE_PILOT_GRACE_MS)), byId);
});

test('the browser hook uses an older-Safari-compatible abort signal', () => {
    const hookSource = readFileSync(new URL('../hooks/useServerSkylinePilot.js', import.meta.url), 'utf8');
    assert.doesNotMatch(hookSource, /AbortSignal\.(?:any|timeout)/);
});

test('a result generated 90 seconds before the hour stays applied during the scheduled refresh', async () => {
    const at = new Date(`${day}T10:58:30+11:00`);
    const profiles = { [industryBeans.id]: { ...byId[industryBeans.id], weather_computed_at: at.toISOString() } };
    const response = await run(weatherFor(), { now: () => at });
    const payload = await response.json();
    assert.equal(payload.generatedAt, +at);
    assert.equal(payload.expiresAt - payload.generatedAt, 90_000);
    const result = readServerSkylinePilot(payload, +at);
    assert.equal(skylinePilotRefreshDelay(result, +at), 90_000);
    const refreshing = withServerSkylinePilot(profiles, result, new Date(+at + 90_000));
    assert.equal(refreshing[industryBeans.id].skylinePilot, result.venues[industryBeans.id]);
});

test('a phone six minutes ahead measures expiry from receipt', async () => {
    const response = await run(weatherFor());
    const payload = await response.json();
    const receivedAt = +now + 6 * 60_000;
    const result = readServerSkylinePilot(payload, receivedAt);
    assert.equal(result.expiresAt, receivedAt + payload.expiresAt - payload.generatedAt);
    const profiles = withServerSkylinePilot(byId, result, new Date(receivedAt));
    assert.equal(profiles[industryBeans.id].skylinePilot, result.venues[industryBeans.id]);
});

test('the decoder rejects missing timestamps and invalid lifetimes', async () => {
    const response = await run(weatherFor());
    const payload = await response.json();
    assert.equal(readServerSkylinePilot({ ...payload, generatedAt: undefined }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt - 1 }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt + 300_001 }, +now), null);
    assert.equal(readServerSkylinePilot(payload, NaN), null);
});

test('refresh delay retries after five minutes and clamps short and long lifetimes', () => {
    assert.equal(skylinePilotRefreshDelay(null, +now), 300_000);
    assert.equal(skylinePilotRefreshDelay({ expiresAt: +now + 1_000 }, +now), 5_000);
    assert.equal(skylinePilotRefreshDelay({ expiresAt: +now + 600_000 }, +now), 300_000);
});

test('the grace window cannot carry an earlier pilot reading into the next Melbourne day', async () => {
    const at = new Date(`${day}T23:59:45+11:00`);
    const profiles = { [industryBeans.id]: { ...byId[industryBeans.id], weather_computed_at: at.toISOString() } };
    const response = await run(weatherFor(), { now: () => at });
    const result = readServerSkylinePilot(await response.json(), +at);
    const beforeMidnight = withServerSkylinePilot(profiles, result, at);
    assert.equal(beforeMidnight[industryBeans.id].skylinePilot, result.venues[industryBeans.id]);
    assert.equal(withServerSkylinePilot(profiles, result, new Date(result.expiresAt)), profiles);
});

test('the skyline pilot route opts into manual edge caching', () => {
    assert.equal(edgeConfig.path, '/api/skyline-pilot');
    assert.equal(edgeConfig.cache, 'manual');
});

function assertCacheHeaders(response, seconds) {
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const expected = seconds ? `public, s-maxage=${seconds}, must-revalidate` : null;
    assert.equal(response.headers.get('Netlify-CDN-Cache-Control'), expected);
}

for (const [time, seconds] of [
    ['12:00:00', 60],
    ['10:58:30', 60],
    ['10:59:40', 20],
    ['10:59:59.500', 0],
]) {
    test(`a reading at ${time} Melbourne time allows ${seconds} seconds of edge caching`, async () => {
        const response = await run(weatherFor(), { now: () => new Date(`${day}T${time}+11:00`) });
        assert.equal(response.status, 200);
        assertCacheHeaders(response, seconds);
    });
}

test('disabled, disallowed and unavailable responses bypass the edge cache', async () => {
    const post = new Request(request.url, { method: 'POST' });
    const cases = [
        [await run(weatherFor(), { context: 'production' }), 404, 'disabled'],
        [await skylinePilotResponse(post, {}), 405, 'method_not_allowed'],
        [await run(weatherFor(), { env: () => undefined }), 503, 'unconfigured'],
        [await run(weatherFor(), { fetchImpl: async () => new Response(null, { status: 503 }) }), 503, 'unavailable'],
    ];
    for (const [response, status, reason] of cases) {
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { status: reason });
        assertCacheHeaders(response, 0);
    }
});

test('Age accepts only whole seconds and converts them to milliseconds', () => {
    assert.equal(skylinePilotAgeMs('0'), 0);
    assert.equal(skylinePilotAgeMs('42'), 42_000);
    for (const invalid of [null, '', '-3', '1.5', 'abc', ' 1', '1e2']) {
        assert.equal(skylinePilotAgeMs(invalid), 0);
    }
});

test('cache age reduces the lifetime on the phone and an expired copy refreshes promptly', async () => {
    const response = await run(weatherFor());
    const payload = await response.json();
    const receivedAt = +now + 6 * 60_000;
    assert.equal(readServerSkylinePilot(payload, receivedAt).expiresAt, receivedAt + 300_000);
    assert.equal(readServerSkylinePilot(payload, receivedAt, 120_000).expiresAt, receivedAt + 180_000);
    for (const ageMs of [300_000, 400_000]) {
        const result = readServerSkylinePilot(payload, receivedAt, ageMs);
        assert.equal(result.expiresAt, receivedAt);
        assert.equal(skylinePilotRefreshDelay(result, receivedAt), 5_000);
    }
});
