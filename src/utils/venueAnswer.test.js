import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { outsideAnswer, sunLine } from './venueAnswer.js';
import { outdoorSunSummary } from './outdoorSunSummary.js';
import { outsideToday, shadeByHour } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { sunCondition } from './sunCondition.js';
import { deriveSunForecast } from './sunForecastState.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The clayScene.test.js day: Melbourne summer time (UTC+11), sunrise 6:02am, sunset 8:05pm.
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };
const NOON = [{ start: at(12, 1), end: at(19, 26) }];

/** The card's own day model for an hour, with the condition its list row gives. */
function dayOf({ now = 14, pick = null, cloud = () => 10, rainChance = () => 5, falling = () => 0, wind = () => 20, windows = null, blankFrom = 48, sunrise = at(6, 2), sunset = at(20, 5) } = {}) {
    const time = Array.from({ length: 48 }, (_, i) => `${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map((iso, i) => (i >= blankFrom && i < 24 ? null : fn(Number(iso.slice(11, 13)))));
    const hourly = {
        time, cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(() => 1),
        precipitation: series(falling), temperature_2m: series(() => 20), relative_humidity_2m: series(() => 50),
        wind_speed_10m: series(wind), wind_direction_10m: series(() => 350), wind_gusts_10m: series(hour => (wind(hour) ?? 0) * 1.5),
    };
    const forecast = deriveSunForecast({
        hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(now), sunrise, sunset,
        current: falling(now) > 0 ? { precipitation: falling(now), weather_code: 61, cloud_cover: 100 } : undefined,
    });
    const summary = windows ? outdoorSunSummary({ daily: { windows, sunrise, sunset }, forecast, now: at(now), timeZone: TZ }) : null;
    const model = outsideToday({
        forecast, shade: shadeByHour({ windows, timeZone: TZ }),
        windRows: generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 30 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) }),
        live: { sunKind: (summary ?? forecast.now)?.kind ?? null, rain: skyNow(forecast)?.rain ?? null },
        selectedMinutes: pick == null ? null : pick * 60,
    });
    return { model, windows, condition: sunCondition(model, { windows, timeZone: TZ }) };
}

/** Its headline, then the line under it. */
function answer(options) {
    const { model, condition } = dayOf(options);
    return { headline: model.verdict?.headline ?? null, line: sunLine(model, condition) };
}

/** Everything the top of the card shows. */
function top(options) {
    const { model, condition, windows } = dayOf(options);
    return outsideAnswer(model, condition, { windows, timeZone: TZ });
}

describe('sunLine', () => {
    it('gives the time the sun lasts, or comes back, in the words the list row uses', () => {
        assert.equal(answer({ now: 14, windows: NOON }).line, 'In the sun until 7:26pm');
        assert.equal(answer({ now: 10, windows: NOON }).line, 'In shade · sun from 12:01pm');
        assert.equal(answer({ now: 14, cloud: hour => (hour < 16 ? 100 : 10) }).line, 'Cloudy · sun from 4pm');
        assert.equal(answer({ now: 14, rainChance: hour => (hour < 16 ? 90 : 5) }).line, 'Rain likely · sun from 4pm');
        assert.equal(answer({ now: 5 }).line, 'Before sunrise · sunrise 6:02am');
        assert.equal(answer({ now: 10, pick: 16, rainChance: hour => (hour === 16 ? 90 : 5) }).line, 'Rain likely · sun from 5pm');
        assert.equal(answer({ now: 19, windows: [{ start: at(12), end: at(16) }] }).line, 'In shade for the rest of the day');
    });

    it('says what comes next when those words would only repeat the headline', () => {
        const wet = answer({ now: 14, rainChance: () => 90 });
        assert.match(wet.headline, /^Rain likely/);
        assert.equal(wet.line, 'No more sun today');
        assert.equal(answer({ now: 14, cloud: () => 100 }).line, 'No more sun today');
        // The windows still have sun to come, but the cloud hides all of it.
        assert.equal(answer({ now: 10, windows: NOON, cloud: hour => (hour > 10 ? 100 : 10) }).line, 'No more sun today');
        const dark = answer({ now: 21 });
        assert.match(dark.headline, /^After dark/);
        assert.equal(dark.line, 'The sun has set');
    });

    it('says when some sun still gets through the cloud, as the hour’s own sentence does', () => {
        // 70% cloud is a cloudy hour that keeps part of its sun.
        assert.equal(answer({ now: 14, cloud: hour => (hour < 18 ? 70 : 100) }).line, 'Some sun through the cloud until 6pm');
        assert.equal(answer({ now: 14, cloud: hour => (hour < 16 ? 100 : 70) }).line, 'Some sun through the cloud from 4pm');
    });

    it('promises nothing about hours with no forecast', () => {
        assert.equal(answer({ now: 14, cloud: () => 100, blankFrom: 17 }).line, 'Cloudy');
        assert.equal(answer({ now: 14, rainChance: () => 90, blankFrom: 17 }).line, 'Rain likely');
        assert.equal(answer({ now: 14, cloud: () => 100, wind: hour => (hour < 17 ? 20 : null) }).line, 'Cloudy');
        assert.equal(answer({ now: 10, pick: 18, blankFrom: 17 }).line, 'The forecast does not cover this hour yet');
        assert.equal(sunLine(null, null), 'The forecast does not cover this hour yet');
    });

    it('keeps the full words when no wind means there is no headline to repeat', () => {
        const still = answer({ now: 14, cloud: () => 100, wind: () => null });
        assert.equal(still.headline, null);
        assert.equal(still.line, 'Cloudy');
        assert.equal(answer({ now: 21, wind: () => null }).line, 'After dark');
    });
});

describe('outsideAnswer', () => {
    it('answers for now: a pill, the headline and the sun line', () => {
        const now = top({ now: 14, windows: NOON });
        assert.equal(now.isNow, true);
        assert.equal(now.when, 'Now');
        assert.equal(now.spokenWhen, 'Right now');
        assert.equal(now.state, 'sun');
        assert.match(now.headline, /^Sunny/);
        assert.equal(now.line, 'In the sun until 7:26pm');
    });

    it('answers for the hour the guest picks', () => {
        const picked = top({ now: 14, pick: 10, windows: NOON });
        assert.equal(picked.isNow, false);
        assert.equal(picked.when, '10am');
        assert.equal(picked.spokenWhen, 'At 10am');
        assert.equal(picked.state, 'shade');
        assert.equal(picked.line, 'In shade · sun from 12:01pm');
        assert.equal(picked.slider.value, 10);
        assert.match(picked.slider.valueText, /^10am: /);
    });

    it('gives the slider the same day: its hours, and its sun to the minute', () => {
        const { slider } = top({ now: 14, windows: NOON });
        assert.deepEqual(slider.range, { start: 5, end: 20 });
        assert.equal(slider.value, 14);
        assert.match(slider.valueText, /^Now: Sunny/);
        assert.deepEqual(slider.track.map(part => part.tone), ['night', 'shade', 'sun', 'night']);
        const sun = slider.track[2];
        assert.ok(Math.abs(sun.from - (12 + 1 / 60 - 5) / 15) < 0.002, 'the gold starts at 12:01pm');
        assert.deepEqual(slider.hours.map(hour => hour.label), ['6am', '9am', '12pm', '3pm', '6pm', '8pm']);
    });

    it('colours the slider from the sky alone where the buildings are not mapped', () => {
        const { slider } = top({ now: 14, cloud: hour => (hour >= 16 ? 100 : 10) });
        assert.deepEqual(slider.track.map(part => part.tone), ['night', 'sun', 'hidden', 'night']);
    });

    it('has no headline without the wind to judge, and no answer without a day', () => {
        const still = top({ now: 14, wind: () => null });
        assert.equal(still.headline, null);
        assert.equal(still.state, null);
        assert.equal(still.line, 'In the sun until 8:05pm');
        assert.equal(outsideAnswer(null, null), null);
    });
});
