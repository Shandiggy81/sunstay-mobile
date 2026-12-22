import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AFTER_DARK, conditionDetail, FORECAST_UNAVAILABLE, sunCondition, UNAVAILABLE, venueSunCondition } from './sunCondition.js';
import { sceneStretches, sceneTitle } from './clayScene.js';
import { outdoorSunSummary } from './outdoorSunSummary.js';
import { outsideToday, shadeByHour } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { deriveSunForecast } from './sunForecastState.js';
import { cardSunWindows } from './sunWindowsCard.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The clayScene.test.js day: Melbourne summer time (UTC+11), sunrise 6:02am, sunset 8:05pm.
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };

function hourlyBlock({ cloud = () => 10, rainChance = () => 5, wind = () => 20 } = {}) {
    const time = [];
    for (let i = 0; i < 48; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(() => 1), precipitation: series(() => 0),
        temperature_2m: series(() => 20), wind_speed_10m: series(wind), wind_direction_10m: series(() => 350),
        wind_gusts_10m: series(hour => wind(hour) * 1.5), relative_humidity_2m: series(() => 50),
    };
}
const forecastAt = (hour, hourly = hourlyBlock()) => deriveSunForecast({
    hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour), sunrise: at(6, 2), sunset: at(20, 5),
});
const rowsFor = hourly => generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 30 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) });
const NOON = [{ start: at(12, 1), end: at(19, 26) }];
const minutes = hour => hour * 60;

// The card's own words for the same inputs (VenueCard.jsx): its day model has the wind rows and the live reading.
function cardTitle({ now = 14, pick = null, hourly = hourlyBlock(), curve = null, windows = null, sunFraction = null } = {}) {
    const forecast = forecastAt(now, hourly);
    const daily = windows ? { windows, sunrise: at(6, 2), sunset: at(20, 5) } : null;
    const summary = daily ? outdoorSunSummary({ daily, forecast, now: at(now), timeZone: TZ }) : null;
    const model = outsideToday({
        forecast,
        shade: shadeByHour({ windows, curve, timeZone: TZ }),
        windRows: rowsFor(hourly),
        live: { sunKind: (summary ?? forecast.now)?.kind ?? null, rain: skyNow(forecast)?.rain ?? null, sunFraction, windKmh: 12, feelsLike: 21 },
        selectedMinutes: pick == null ? null : minutes(pick),
    });
    return sceneTitle(model, { stretches: sceneStretches(model, { windows, timeZone: TZ }) })?.text ?? null;
}
const rowCondition = ({ now = 14, pick = null, hourly = hourlyBlock(), ...rest } = {}) => venueSunCondition({
    forecast: forecastAt(now, hourly), timeZone: TZ, selectedMinutes: pick == null ? null : minutes(pick), now: at(now), ...rest,
});

describe('sunCondition', () => {
    const model = (options = {}) => {
        const hourly = options.hourly ?? hourlyBlock(options);
        return outsideToday({
            forecast: forecastAt(options.now ?? 14, hourly), shade: shadeByHour({ windows: options.windows ?? null, timeZone: TZ }),
            windRows: [], live: options.live ?? null, selectedMinutes: options.pick == null ? null : minutes(options.pick),
        });
    };
    const read = options => {
        const { state, text, icon, short } = sunCondition(model(options), { windows: options.windows ?? null, timeZone: TZ });
        return { state, text, icon, short };
    };

    it('says the scene title for the chosen hour, with its clay icon', () => {
        assert.deepEqual(read({ now: 14, windows: NOON }), { state: 'sun', text: 'In the sun until 7:26pm', icon: 'sun', short: 'In the sun' });
        assert.deepEqual(read({ now: 14, windows: [{ start: at(14, 30), end: at(19, 26) }] }), { state: 'part', text: 'Part sun until 3pm', icon: 'sun-cloud', short: 'Part sun' });
        assert.deepEqual(read({ now: 10, windows: NOON }), { state: 'shade', text: 'In shade · sun from 12:01pm', icon: 'shaded', short: 'In shade' });
        assert.deepEqual(read({ now: 13, cloud: hour => (hour === 13 ? 70 : 10) }), { state: 'cloud', text: 'Cloudy · sun from 2pm', icon: 'cloud', short: 'Cloudy' });
        assert.deepEqual(read({ now: 5 }), { state: 'dawn', text: 'Before sunrise · sunrise 6:02am', icon: 'night', short: 'Before sunrise' });
        assert.deepEqual(read({ now: 21 }), { state: 'dark', text: 'After dark', icon: 'night', short: 'After dark' });
    });

    it('says rain likely for a rainy forecast hour, raining only for rain falling now, and when the sun comes back', () => {
        const rain = { now: 11, rainChance: hour => (hour === 11 || hour === 13 ? 95 : 5) };
        assert.deepEqual(read({ ...rain, live: { sunKind: 'rain', rain: 'raining' } }), { state: 'rain', text: 'Raining · sun from 12pm', icon: 'rain', short: 'Raining' });
        assert.equal(read({ ...rain, live: { sunKind: 'rain', rain: 'likely' } }).text, 'Rain likely · sun from 12pm');
        assert.deepEqual(read({ ...rain, pick: 13 }), { state: 'rain', text: 'Rain likely · sun from 2pm', icon: 'rain', short: 'Rain likely' });
        // The sun comes back to the seats, not just the sky: a shaded hour after the rain doesn't count.
        assert.equal(read({ ...rain, pick: 13, windows: [{ start: at(16, 0), end: at(19, 26) }] }).text, 'Rain likely · sun from 4pm');
        // Rain until dark names no time.
        assert.equal(read({ now: 11, rainChance: hour => (hour >= 11 ? 95 : 5), live: { sunKind: 'rain', rain: 'raining' } }).text, 'Raining');
    });

    it('splits the state words from the time that follows them', () => {
        assert.equal(conditionDetail(sunCondition(model({ now: 10, windows: NOON }), { windows: NOON, timeZone: TZ })), 'sun from 12:01pm');
        assert.equal(conditionDetail(sunCondition(model({ now: 5 }))), 'sunrise 6:02am');
        assert.equal(conditionDetail(AFTER_DARK), '');
        assert.equal(conditionDetail(UNAVAILABLE), '');
        assert.equal(conditionDetail(null), '');
    });

    it('follows the time control', () => {
        assert.equal(read({ now: 10, windows: NOON, pick: 15 }).text, 'In the sun until 7:26pm');
        assert.equal(read({ now: 14, windows: NOON, pick: 21 }).text, 'After dark');
        assert.equal(read({ now: 14, pick: 5 }).text, 'Before sunrise · sunrise 6:02am');
    });

    it('says the forecast is unavailable without a model or a known sky, and guesses nothing', () => {
        assert.equal(sunCondition(null), UNAVAILABLE);
        assert.equal(sunCondition({ selectedHour: 14, hourStates: Array(24).fill(null) }), UNAVAILABLE);
        assert.equal(sunCondition({ selectedHour: 14, hourStates: Array(24).fill('glorious') }), UNAVAILABLE);
        const noHourly = outsideToday({ forecast: forecastAt(14, null), shade: null, windRows: [], selectedMinutes: null });
        assert.equal(sunCondition(noHourly), UNAVAILABLE);
        assert.deepEqual({ ...UNAVAILABLE }, { state: 'unknown', text: FORECAST_UNAVAILABLE, spoken: FORECAST_UNAVAILABLE, short: FORECAST_UNAVAILABLE, icon: null });
    });

    it('speaks the separator as a pause', () => {
        assert.equal(sunCondition(model({ now: 10, windows: NOON }), { windows: NOON, timeZone: TZ }).spoken, 'In shade, sun from 12:01pm');
    });

    it('never says a number out of 100 or a score, at any hour of a clear, cloudy or rainy day', () => {
        const days = [hourlyBlock(), hourlyBlock({ cloud: hour => (hour >= 11 && hour < 16 ? 70 : 10) }), hourlyBlock({ rainChance: hour => (hour >= 12 ? 90 : 5) })];
        for (const hourly of days) for (let hour = 0; hour < 24; hour += 1) {
            const { text } = sunCondition(model({ hourly, now: 5, pick: hour, windows: NOON }), { windows: NOON, timeZone: TZ });
            assert.doesNotMatch(text, /score|out of|\/ ?100|%/i, `${hour}: ${text}`);
        }
    });
});

describe('venueSunCondition', () => {
    it("says the card's words for the same venue and hour, from the year-round curve and the reading", () => {
        const curve = Array.from({ length: 24 }, (_, hour) => (hour >= 9 && hour < 16 ? 0.9 : 0.1));
        for (const [now, pick, sunFraction] of [[14, null, 0.9], [11, null, 0.2], [14, 18, 0.9], [10, 15, 0.5], [5, null, null], [21, null, null]]) {
            const expected = cardTitle({ now, pick, curve, sunFraction });
            assert.equal(rowCondition({ now, pick, curve, sunFraction }).text, expected, `${now} ${pick}`);
        }
    });

    it("says the card's words from a café row's minute-rounded building windows", () => {
        const sunDay = cardSunWindows({ windows: NOON, date: DAY, timeZone: TZ, sunrise: at(6, 2), sunset: at(20, 5) });
        assert.equal(typeof sunDay.windows[0].start, 'number');
        for (const [now, pick] of [[14, null], [10, null], [10, 15], [19, null], [14, 21]]) {
            assert.equal(rowCondition({ now, pick, sunDay }).text, cardTitle({ now, pick, windows: NOON }), `${now} ${pick}`);
        }
        assert.equal(rowCondition({ now: 10, sunDay }).text, 'In shade · sun from 12:01pm');
    });

    it('follows the Night badge, keeping the sunrise time before dawn', () => {
        assert.equal(rowCondition({ now: 21, night: true }).text, 'After dark');
        assert.equal(rowCondition({ now: 5, night: true }).text, 'Before sunrise · sunrise 6:02am');
        // The city's sunset passed a minute before this venue's: the row still says it once, as the badge does.
        assert.equal(rowCondition({ now: 19, night: true }).text, 'After dark');
        assert.equal(venueSunCondition({ forecast: null, night: true }), AFTER_DARK);
    });

    it('follows the rain badge, with when the sun comes back', () => {
        const wet = hourlyBlock({ rainChance: hour => (hour >= 14 && hour < 16 ? 95 : 5) });
        assert.equal(rowCondition({ now: 14, hourly: wet, rain: 'raining' }).text, 'Raining · sun from 4pm');
        assert.equal(rowCondition({ now: 14, hourly: wet, rain: 'likely' }).text, 'Rain likely · sun from 4pm');
        assert.equal(rowCondition({ now: 14, hourly: wet, rain: 'likely' }).icon, 'rain');
        assert.equal(rowCondition({ now: 14, hourly: hourlyBlock({ rainChance: () => 95 }), rain: 'likely' }).text, 'Rain likely');
        assert.equal(venueSunCondition({ forecast: null, rain: 'raining' }).text, 'Raining');
    });

    it('says the forecast is unavailable without an hourly forecast', () => {
        assert.equal(rowCondition({ hourly: null }).text, FORECAST_UNAVAILABLE);
        assert.equal(venueSunCondition({ forecast: null }).text, FORECAST_UNAVAILABLE);
        assert.equal(venueSunCondition().text, FORECAST_UNAVAILABLE);
    });
});
