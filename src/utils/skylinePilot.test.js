import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { config as edgeConfig } from '../../netlify/edge-functions/skyline-pilot.js';
import { markerScoreFromMicroclimate, readMicroclimate, resolveSunFraction } from './microclimate.js';
import { freshMicroclimateRows } from './microclimateProvenance.js';
import { shadeByHour } from './outsideToday.js';
import { resolveOverviewScore } from './resolveOverviewScore.js';
import {
    applySkylineWeather, calculateSkylineGeometry, nextSkylinePilot, readServerSkylinePilot,
    shouldRefreshSkylinePilot, skylinePilotAgeMs, skylinePilotRefreshDelay, withServerSkylinePilot,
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

const venuesById = { [industryBeans.id]: industryBeans, [apollo.id]: apollo };

function weatherFor({ cloudAt14 = 0, rainAt14 = false, hours = 24, date = day } = {}) {
    return {
        source: 'open-meteo',
        utcOffsetSeconds: 11 * 3600,
        hourly: {
            time: Array.from({ length: hours }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`),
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

function run(options = {}) {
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
        ...options,
    });
}

async function apply(weather, profiles = byId) {
    const response = await run();
    assert.equal(response.status, 200);
    const result = readServerSkylinePilot(await response.json(), +now);
    return withServerSkylinePilot(profiles, result, now, { weather, venuesById });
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

test('cloud and rain change the phone score while preserving the calculated sun windows', () => {
    const geometry = calculateSkylineGeometry({ venue: industryBeans, confidence: 0.99, horizon, now });
    const score = weather => applySkylineWeather(geometry, { venue: industryBeans, weather, now });
    const cloudy = score(weatherFor({ cloudAt14: 80 }));
    const rainy = score(weatherFor({ rainAt14: true }));
    assert.equal(geometry.clearHours[14], 1);
    assert.equal(resolveSunFraction({ ...baseProfile, skylinePilot: cloudy }, previewHour, now), 0.25);
    assert.equal(resolveSunFraction({ ...baseProfile, skylinePilot: rainy }, previewHour, now), 0);
    assert.equal(cloudy.daily, geometry.daily);
    assert.equal(rainy.daily, geometry.daily);
    assert.equal('forecast' in cloudy, false);
});

test('the existing curve remains available across missing forecast, stale data and local date rollover', async () => {
    const missingHour = (await apply(weatherFor({ hours: 13 })))[industryBeans.id];
    assert.equal(resolveSunFraction(missingHour, previewHour, now), 0.2);
    // The shared rule drops a stale row, and the pilot doesn't bring it back.
    const held = freshMicroclimateRows({ [industryBeans.id]: { ...baseProfile, expires_at: now.toISOString() } }, now);
    assert.equal(held[industryBeans.id], undefined);
    assert.equal(await apply(weatherFor(), held), held);
    const entry = (await apply(weatherFor()))[industryBeans.id];
    assert.equal(resolveSunFraction(entry, previewHour, new Date('2026-12-09T13:00:00Z')), 0.2);
});

test('a return after an hour keeps the pilot score until the new readings arrive', async () => {
    const response = await run();
    const result = readServerSkylinePilot(await response.json(), +now);
    // useVenuesInBbox hands out the same rows until its new read finishes, although they are 70 minutes old by now.
    const back = new Date(+now + 70 * 60_000);
    const entry = withServerSkylinePilot(byId, result, back, { weather: weatherFor(), venuesById })[industryBeans.id];
    assert.equal(markerScoreFromMicroclimate(readMicroclimate(entry, previewHour, back)), 100);
});

test('the endpoint fetches profiles once and returns only geometry', async t => {
    const fetchImpl = t.mock.fn(async () => Response.json(profileRows));
    const loadWeather = t.mock.fn();
    const response = await run({ fetchImpl, loadWeather });
    assert.equal(response.status, 200);
    assert.equal(fetchImpl.mock.callCount(), 1);
    assert.equal(fetchImpl.mock.calls[0].arguments[0].pathname, '/rest/v1/microclimate_profiles');
    assert.equal(loadWeather.mock.callCount(), 0);
    const { venues } = await response.json();
    assert.deepEqual(Object.keys(venues), [industryBeans.id]);
    const reading = venues[industryBeans.id];
    assert.deepEqual(Object.keys(reading).sort(), ['clearHours', 'daily', 'date', 'horizon']);
    assert.equal(reading.clearHours.length, 24);
    assert.equal(reading.clearHours[14], 1);
});

test('disabled deployments never make upstream requests', async () => {
    const fail = async () => assert.fail('A disabled pilot must not access an upstream service');
    const production = await run({ context: 'production', fetchImpl: fail });
    const disabled = await run({
        env: key => key === 'SUNSTAY_SKYLINE_PILOT' ? 'off' : config[key],
        fetchImpl: fail,
    });
    assert.equal(production.status, 404);
    assert.equal(disabled.status, 404);
});

test('profile fetch failures fall back to the existing curve', async () => {
    const unavailable = await run({ fetchImpl: async () => { throw new Error('Profiles unavailable'); } });
    assert.equal(unavailable.status, 503);
    const result = readServerSkylinePilot(await unavailable.json(), +now);
    assert.equal(withServerSkylinePilot(byId, result, now, { weather: weatherFor(), venuesById }), byId);
});

test('only a known venue with usable hourly phone weather gets a pilot score', async () => {
    const response = await run();
    const result = readServerSkylinePilot(await response.json(), +now);
    const live = weatherFor();
    for (const weather of [null, { ...live, source: 'demo' }, { ...live, unavailable: true },
        { ...live, error: true }, weatherFor({ hours: 0 })]) {
        assert.equal(withServerSkylinePilot(byId, result, now, { weather, venuesById }), byId);
    }
    assert.equal(withServerSkylinePilot(byId, result, now, { weather: live, venuesById: {} }), byId);
});

test('current rain on the phone overrides a clear forecast hour', async () => {
    const at = new Date(`${day}T14:15:00+11:00`);
    const response = await run({ now: () => at });
    const result = readServerSkylinePilot(await response.json(), +at);
    const profiles = { [industryBeans.id]: { ...baseProfile, weather_computed_at: at.toISOString() } };
    const score = weather => withServerSkylinePilot(profiles, result, at, { weather, venuesById })[industryBeans.id];
    assert.equal(score(weatherFor()).skylinePilot.hours[14], 1);
    assert.equal(score({ ...weatherFor(), precipitation: 1 }).skylinePilot.hours[14], 0);
});

test('the browser hook uses an older-Safari-compatible abort signal', () => {
    const hookSource = readFileSync(new URL('../hooks/useServerSkylinePilot.js', import.meta.url), 'utf8');
    assert.doesNotMatch(hookSource, /AbortSignal\.(?:any|timeout)/);
});

for (const [generated, expiry] of [
    ['2026-12-09T10:00:00+11:00', '2026-12-09T11:00:00+11:00'],
    ['2026-12-09T10:58:30+11:00', '2026-12-09T11:58:30+11:00'],
    ['2026-12-09T23:30:00+11:00', '2026-12-10T00:00:00+11:00'],
    ['2026-04-05T23:30:00+10:00', '2026-04-06T00:00:00+10:00'],
    ['2026-10-04T23:30:00+11:00', '2026-10-05T00:00:00+11:00'],
]) {
    test(`geometry generated at ${generated} expires after an hour or at Melbourne midnight`, async () => {
        const response = await run({ now: () => new Date(generated) });
        const payload = await response.json();
        assert.equal(payload.generatedAt, Date.parse(generated));
        assert.equal(payload.expiresAt, Date.parse(expiry));
    });
}

test('a phone six minutes ahead measures expiry from receipt', async () => {
    const response = await run();
    const payload = await response.json();
    const receivedAt = +now + 6 * 60_000;
    const result = readServerSkylinePilot(payload, receivedAt);
    assert.equal(result.expiresAt, receivedAt + payload.expiresAt - payload.generatedAt);
    const profiles = withServerSkylinePilot(byId, result, new Date(receivedAt), { weather: weatherFor(), venuesById });
    assert.equal(profiles[industryBeans.id].skylinePilot.daily, result.venues[industryBeans.id].daily);
    assert.equal(profiles[industryBeans.id].skylinePilot.hours[14], 1);
});

test('the decoder rejects missing timestamps and invalid lifetimes', async () => {
    const response = await run();
    const payload = await response.json();
    assert.equal(readServerSkylinePilot({ ...payload, generatedAt: undefined }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt - 1 }, +now), null);
    assert.equal(readServerSkylinePilot({ ...payload, expiresAt: payload.generatedAt + 3_600_001 }, +now), null);
    assert.equal(readServerSkylinePilot(payload, NaN), null);
});

test('the decoder validates every clear hour and discards server scores and forecasts', async () => {
    const response = await run();
    const payload = await response.json();
    const reading = payload.venues[industryBeans.id];
    reading.hours = Array(24).fill(0);
    reading.forecast = { hours: [] };
    const decode = () => readServerSkylinePilot(payload, +now).venues[industryBeans.id];
    assert.deepEqual(Object.keys(decode()).sort(), ['clearHours', 'daily', 'date', 'horizon']);
    reading.clearHours = Array(23).fill(1);
    assert.equal(decode(), undefined);
    for (const invalid of [null, 1.1, -0.1, NaN, '1']) {
        reading.clearHours = [...Array(23).fill(1), invalid];
        assert.equal(decode(), undefined);
    }
});

test('a return to the page refreshes missing or expired geometry', () => {
    const result = { expiresAt: +now };
    assert.equal(shouldRefreshSkylinePilot(null, +now), true);
    assert.equal(shouldRefreshSkylinePilot(result, +now - 1), false);
    assert.equal(shouldRefreshSkylinePilot(result, +now), true);
    assert.equal(shouldRefreshSkylinePilot(result, +now + 1), true);
});

test('a failed refresh keeps the last geometry and retries after five minutes', () => {
    const current = { date: day, expiresAt: +now - 1, venues: {} };
    for (const status of [undefined, 200, 500, 503]) {
        assert.deepEqual(nextSkylinePilot(current, { status, reading: null }, +now), { result: current, delay: 300_000 });
    }
    assert.deepEqual(nextSkylinePilot(null, {}, +now), { result: null, delay: 300_000 });
});

test('a new reading replaces the last one, and a switched-off pilot clears it', () => {
    const current = { date: day, expiresAt: +now, venues: {} };
    const reading = { date: day, expiresAt: +now + 600_000, venues: {} };
    assert.deepEqual(nextSkylinePilot(current, { status: 200, reading }, +now), { result: reading, delay: 600_000 });
    assert.deepEqual(nextSkylinePilot(current, { status: 404, reading: null }, +now), { result: null, delay: 3_600_000 });
});

test('refresh delay clamps short and long lifetimes', () => {
    assert.equal(skylinePilotRefreshDelay({ expiresAt: +now + 1_000 }, +now), 5_000);
    assert.equal(skylinePilotRefreshDelay({ expiresAt: +now + 7_200_000 }, +now), 3_600_000);
});

test('fresh venue data keeps expired geometry for the rest of the Melbourne day only', async () => {
    const response = await run();
    const result = readServerSkylinePilot(await response.json(), +now);
    const applyAt = (at, weather) => {
        const profiles = { [industryBeans.id]: { ...baseProfile, weather_computed_at: at.toISOString() } };
        return withServerSkylinePilot(profiles, result, at, { weather, venuesById })[industryBeans.id];
    };
    const later = new Date(result.expiresAt + 3 * 3_600_000);
    assert.equal(applyAt(later, weatherFor()).skylinePilot.hours[14], 1);
    const midnight = new Date('2026-12-10T00:00:00+11:00');
    assert.equal(applyAt(midnight, weatherFor({ date: '2026-12-10' })).skylinePilot, undefined);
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
    ['23:59:40', 20],
    ['23:59:59.500', 0],
]) {
    test(`a reading at ${time} Melbourne time allows ${seconds} seconds of edge caching`, async () => {
        const response = await run({ now: () => new Date(`${day}T${time}+11:00`) });
        assert.equal(response.status, 200);
        assertCacheHeaders(response, seconds);
    });
}

test('disabled, disallowed and unavailable responses bypass the edge cache', async () => {
    const post = new Request(request.url, { method: 'POST' });
    const cases = [
        [await run({ context: 'production' }), 404, 'disabled'],
        [await skylinePilotResponse(post, {}), 405, 'method_not_allowed'],
        [await run({ env: () => undefined }), 503, 'unconfigured'],
        [await run({ fetchImpl: async () => new Response(null, { status: 503 }) }), 503, 'unavailable'],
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
    const response = await run();
    const payload = await response.json();
    const receivedAt = +now + 6 * 60_000;
    assert.equal(readServerSkylinePilot(payload, receivedAt).expiresAt, receivedAt + 3_600_000);
    assert.equal(readServerSkylinePilot(payload, receivedAt, 120_000).expiresAt, receivedAt + 3_480_000);
    for (const ageMs of [3_600_000, 4_000_000]) {
        const result = readServerSkylinePilot(payload, receivedAt, ageMs);
        assert.equal(result.expiresAt, receivedAt);
        assert.equal(skylinePilotRefreshDelay(result, receivedAt), 5_000);
    }
});
