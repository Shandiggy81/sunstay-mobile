import assert from 'node:assert/strict';
import test from 'node:test';
import { markerScoreFromMicroclimate, readMicroclimate, resolveSunFraction } from './microclimate.js';
import { shadeByHour } from './outsideToday.js';
import { resolveOverviewScore } from './resolveOverviewScore.js';
import { withSkylinePilot } from './skylinePilot.js';

const industryBeans = { id: 'clue-2024-105929-383', lat: -37.8153876764101, lng: 144.963202782578, typeLabel: 'Cafe' };
const apollo = { id: 'osm-node-12882574782', lat: -37.815966, lng: 144.968977 };
const square = { id: 'dv-31', lat: -37.817740, lng: 144.969156 };
const venues = [industryBeans, apollo, square];
// Industry Beans Lt Collins' stored skyline from the 9 December coverage audit.
const horizon = [
    54.122, 51.347, 47.203, 41.249, 32.911, 16.667, 13.821, 15.779, 75.806,
    83.837, 85.463, 86.323, 86.829, 87.136, 86.666, 86.769, 86.772, 86.673,
    86.457, 86.085, 85.472, 84.432, 82.483, 77.909, 49.35, 16.429, 67.982,
    66.673, 64.479, 61.033, 55.334, 64.737, 71.332, 74.692, 71.486, 66.713,
];
const day = '2026-12-09';
const now = new Date(`${day}T12:00:00+11:00`);
const horizons = new Map([[industryBeans.id, horizon]]);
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

const apply = (weather, profiles = byId) => withSkylinePilot(profiles, { venues, horizons, weather, now });

test('2pm at Industry Beans uses 60 clear-sky minutes on the card, score and map', () => {
    const profiles = apply(weatherFor());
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

test('cloud and rain change the forecast score while preserving the calculated sun windows', () => {
    const cloudy = apply(weatherFor({ cloudAt14: 80 }))[industryBeans.id];
    const rainy = apply(weatherFor({ rainAt14: true }))[industryBeans.id];
    assert.equal(resolveSunFraction(cloudy, previewHour, now), 0.25);
    assert.equal(resolveSunFraction(rainy, previewHour, now), 0);
    assert.deepEqual(cloudy.skylinePilot.daily.windows, rainy.skylinePilot.daily.windows);
});

test('the existing curve remains available across missing forecast, stale geometry and local date rollover', () => {
    const missingHour = apply(weatherFor({ hours: 13 }))[industryBeans.id];
    assert.equal(resolveSunFraction(missingHour, previewHour, now), 0.2);
    const expiredProfiles = { [industryBeans.id]: { ...baseProfile, expires_at: now.toISOString() } };
    assert.equal(apply(weatherFor(), expiredProfiles), expiredProfiles);
    assert.equal(apply({ ...weatherFor(), source: 'demo' }), byId);
    const entry = apply(weatherFor())[industryBeans.id];
    assert.equal(resolveSunFraction(entry, previewHour, new Date('2026-12-09T13:00:00Z')), 0.2);
});
