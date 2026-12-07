// Lives under src/utils/ so it is picked up by the `npm test` glob, which
// covers src/utils/*.test.js and src/hooks/*.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateApparentTemp,
    getComfortZone,
    getWindProfile,
    getWindWarning,
    getWindTrend,
    generateHourlyForecast,
    getOptimalBookingTime,
} from '../data/windIntelligence.js';

const VENUE = { id: 'dv-02', venueName: 'The Emerson Rooftop', vibe: 'rooftop bar', tags: ['rooftop'] };

test('getComfortZone reports Unknown for absent readings', () => {
    for (const input of [null, undefined, '', NaN, 'n/a', {}]) {
        const zone = getComfortZone(input);
        assert.equal(zone.level, 'unknown', `expected unknown for ${String(input)}`);
        assert.equal(zone.label, 'Unknown');
    }
});

test('getComfortZone never reports Extreme Heat for NaN', () => {
    // NaN fails every `<` comparison, so it used to fall through to the final
    // "Extreme Heat" branch and advise indoor seating on missing data.
    assert.notEqual(getComfortZone(NaN).level, 'extreme');
});

test('getComfortZone still classifies real temperatures', () => {
    assert.equal(getComfortZone(5).level, 'cold');
    assert.equal(getComfortZone(13).level, 'cool');
    assert.equal(getComfortZone(19).level, 'mild');
    assert.equal(getComfortZone(25).level, 'warm');
    assert.equal(getComfortZone(30).level, 'hot');
    assert.equal(getComfortZone(40).level, 'extreme');
    assert.equal(getComfortZone(0).level, 'cold', '0 °C is a real reading, not a missing one');
});

test('getComfortZone always returns a fully populated shape', () => {
    for (const input of [null, NaN, 5, 25, 40]) {
        const zone = getComfortZone(input);
        for (const key of ['level', 'label', 'advice', 'color', 'bgColor', 'borderColor', 'icon']) {
            assert.ok(zone[key], `${key} missing for ${String(input)}`);
        }
    }
});

test('calculateApparentTemp returns null rather than NaN for absent inputs', () => {
    assert.equal(calculateApparentTemp(null, 5, 50, 0), null);
    assert.equal(calculateApparentTemp(20, null, 50, 0), null);
    assert.equal(calculateApparentTemp(20, -1, 50, 0), null);
    assert.equal(calculateApparentTemp(undefined, undefined, undefined, 0), null);
    assert.equal(calculateApparentTemp('warm', 5, 50, 0), null);
    assert.equal(calculateApparentTemp(NaN, 5, 50, 0), null);
});

test('calculateApparentTemp treats 0 as a real reading', () => {
    assert.ok(Number.isFinite(calculateApparentTemp(0, 0, 50, 0)));
});

test('calculateApparentTemp defaults unusable humidity to 50%', () => {
    const baseline = calculateApparentTemp(20, 3, 50, 0.2);
    assert.equal(calculateApparentTemp(20, 3, null, 0.2), baseline);
    assert.equal(calculateApparentTemp(20, 3, 'high', 0.2), baseline);
});

test('getWindProfile and getWindWarning survive a missing venue', () => {
    for (const venue of [undefined, null, {}]) {
        const profile = getWindProfile(venue);
        assert.ok(Number.isFinite(profile.exposure));
        assert.ok(Number.isFinite(profile.shelterFactor));
        const warning = getWindWarning(undefined, venue);
        for (const key of ['level', 'label', 'advice', 'color', 'bgColor', 'borderColor', 'icon']) {
            assert.ok(warning[key], `${key} missing`);
        }
        assert.equal(warning.effectiveWind, null);
        assert.equal(warning.level, 'unknown');
    }
});

test('generateHourlyForecast yields 24 rows with unknown wind and comfort when current wind is absent', () => {
    const rows = generateHourlyForecast(undefined, undefined, undefined, VENUE);
    assert.equal(rows.length, 24);
    for (const row of rows) {
        assert.ok(Number.isFinite(row.temp), 'temp must be finite');
        assert.equal(row.feelsLike, null);
        assert.equal(row.wind, null);
        assert.equal(row.windMs, null);
        assert.equal(row.comfort.level, 'unknown');
        assert.equal(row.windWarning.level, 'unknown');
        assert.ok(row.label, 'label must be populated');
    }
});

test('a current reading of zero means calm right now and does not make future hours calm', () => {
    const rows = generateHourlyForecast(20, 0, 50, VENUE);
    assert.equal(rows[0].wind, 0);
    assert.equal(rows[0].windWarning.level, 'green');
    assert.ok(Number.isFinite(rows[0].feelsLike));
    for (const row of rows.slice(1)) assert.equal(row.wind, null);
    assert.equal(getWindTrend(rows), null);
    assert.equal(getOptimalBookingTime(rows), null);
});

test('keeps real zero in an hourly forecast and leaves missing sustained wind unknown with a gust', () => {
    const now = new Date('2026-10-14T04:00:00Z');
    const venue = { ...VENUE, windProfile: { defaultFactor: 1.25 } };
    const hourly = {
        time: ['2026-10-14T15:00', '2026-10-14T16:00', '2026-10-14T17:00'],
        temperature_2m: [20, 20, 20],
        wind_speed_10m: [0, null, 18],
        wind_direction_10m: [180, 180, 270],
        wind_gusts_10m: [null, 48, 30],
    };
    const rows = generateHourlyForecast(20, 8, 50, venue, 180, null, { now, hourly, utcOffsetSeconds: 39600 });
    assert.deepEqual(rows.slice(0, 4).map(row => row.wind), [0, null, 18, null]);
    assert.ok(Number.isFinite(rows[0].feelsLike));
    assert.equal(rows[1].source, 'forecast');
    assert.equal(rows[1].feelsLike, null);
    assert.equal(rows[1].windWarning.level, 'unknown');
    assert.equal(rows[1].windWarning.effectiveWind, null);
    assert.equal(rows[1].windWarning.effectiveGust, 60);
    assert.equal(rows[1].windDirection, 180);
    assert.equal(getOptimalBookingTime(rows), null);
});

test('getWindTrend and getOptimalBookingTime tolerate empty forecasts', () => {
    for (const input of [undefined, null, []]) {
        assert.equal(getWindTrend(input), null);
        assert.equal(getOptimalBookingTime(input), null);
    }
});

test('a forecast drop to zero four hours from now is a real easing trend', () => {
    const rows = [6, 6, 6, 6, 0].map(windMs => ({ windMs }));
    assert.equal(getWindTrend(rows).direction, 'calming');
});

test('outdoor booking suggestions require three consecutive forecast hours without strong wind', () => {
    const now = new Date('2026-10-14T04:00:00Z');
    const venue = { vibe: 'Beer garden' };
    const withWind = (wind, extra = {}) => generateHourlyForecast(22, 5, 50, venue, 0, null, {
        now, utcOffsetSeconds: 39600,
        hourly: {
            time: [15, 16, 17, 18, 19, 20].map(hour => `2026-10-14T${hour}:00`),
            temperature_2m: Array(6).fill(22), wind_speed_10m: wind, ...extra,
        },
    });
    const windy = withWind(Array(6).fill(80));
    assert.equal(windy[0].windWarning.effectiveWind, 44);
    assert.equal(getOptimalBookingTime(windy), null);
    assert.equal(getOptimalBookingTime(withWind([55, 55, 55, 55, 55, 55])), null, '30 km/h here is windy for outdoor seating');
    assert.equal(getOptimalBookingTime(generateHourlyForecast(22, 5, 50, venue, 0, null, { now })), null);
    assert.equal(getOptimalBookingTime(withWind([80, 80, 80, 0, 9, 9])).startHour, 18);
    assert.equal(getOptimalBookingTime(withWind([0, 9, null, 0, 9, null])), null);
});
