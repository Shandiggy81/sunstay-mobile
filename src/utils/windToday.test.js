import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { outsideHill } from './outsideHill.js';
import { outsideToday, rowsForLocalDay } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { deriveSunForecast } from './sunForecastState.js';
import { windTodayChart } from './windToday.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The same Melbourne summer-time day as outsideHill.test.js (UTC+11).
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };
const round3 = x => Math.round(x * 1000) / 1000;

function hourlyBlock({ wind = () => 20, gusts = hour => wind(hour) + 12, direction = () => 225, cloud = () => 10, hours = 48 } = {}) {
    const time = [];
    for (let i = 0; i < hours; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(() => 5), weather_code: series(() => 1), precipitation: series(() => 0),
        temperature_2m: series(() => 20), wind_speed_10m: series(wind), wind_direction_10m: series(direction),
        ...(gusts ? { wind_gusts_10m: series(gusts) } : {}), relative_humidity_2m: series(() => 50),
    };
}

// The card's pipeline: today's sky, the venue's wind rows from local midnight, and the shared day model.
function dayFor({ hour = 11, hourly = hourlyBlock(), selectedMinutes = null } = {}) {
    const forecast = deriveSunForecast({ hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour), sunrise: at(6, 2), sunset: at(20, 5) });
    const rows = rowsForLocalDay(generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 225, 32 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) }), DAY, TZ);
    const model = outsideToday({ forecast, windRows: rows, selectedMinutes });
    return { model, rows, sky: skyNow(forecast) };
}

describe('windTodayChart', () => {
    it('draws one column per hour of the card’s range, each with its own arrow', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ direction: () => 225 }) });
        const chart = windTodayChart(model, { rows });
        assert.deepEqual(chart.columns.map(c => c.hour), model.lanes.map(l => l.hour));
        const known = chart.columns.filter(c => c.kmh != null);
        assert.ok(known.length > 0);
        for (const column of known) {
            assert.equal(column.towards, 45, column.label);
            assert.equal(column.from, 'SW', column.label);
        }
    });

    it('scales bars and gust ghosts to the day’s strongest gust, with a 45 km/h floor', () => {
        const gale = dayFor({ hourly: hourlyBlock({ wind: () => 70, gusts: () => 120 }) });
        const chart = windTodayChart(gale.model, { rows: gale.rows });
        assert.equal(Math.max(...chart.columns.map(c => c.gustLevel)), 1);
        for (const column of chart.columns) assert.equal(column.level, round3(column.kmh / chart.scaleKmh), column.label);
        const calm = dayFor({ hourly: hourlyBlock({ wind: () => 5 }) });
        assert.equal(windTodayChart(calm.model, { rows: calm.rows }).scaleKmh, 45);
    });

    it('takes now’s column from the live reading', () => {
        const { model, rows } = dayFor();
        const chart = windTodayChart(model, { rows, now: { kmh: 7, gustKmh: 19, direction: 180, feelsLike: 17 } });
        const column = chart.columns.find(c => c.hour === 11);
        assert.deepEqual([column.kmh, column.gustKmh, column.towards, column.feelsLike, column.estimated], [7, 19, 0, 17, false]);
    });

    it('leaves hours without a wind forecast as gaps, and says so when one is chosen', () => {
        const { model, rows } = dayFor({
            hourly: hourlyBlock({ wind: h => (h >= 15 ? null : 20), gusts: h => (h >= 15 ? null : 32) }),
            selectedMinutes: 16 * 60,
        });
        const chart = windTodayChart(model, { rows });
        const late = chart.columns.filter(c => c.hour >= 15);
        assert.ok(late.length > 0);
        for (const column of late) {
            assert.deepEqual([column.kmh, column.level, column.gustLevel, column.towards], [null, 0, 0, null], column.label);
        }
        assert.equal(chart.readout.sentence, '4pm: no wind forecast for this hour.');
    });

    it('leaves the gusts out when the forecast has none', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ gusts: null }) });
        const chart = windTodayChart(model, { rows });
        assert.ok(chart.columns.every(c => c.gustKmh === null));
        assert.deepEqual(chart.legend.map(entry => entry.key), ['wind']);
        assert.doesNotMatch(chart.readout.detail, /Gusts/);
        assert.doesNotMatch(chart.readout.sentence, /gusts/);
    });

    it('reads the chosen hour out in words', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ direction: () => 225 }), selectedMinutes: 15 * 60 });
        const chart = windTodayChart(model, { rows });
        assert.equal(chart.readout.when, '3pm');
        assert.match(chart.readout.sentence, /^3pm: \d+ km\/h here from the south-west, gusts \d+ km\/h\. (Calm|Light wind|Breezy)\.$/);
        const now = dayFor();
        assert.equal(windTodayChart(now.model, { rows: now.rows }).readout.when, 'Now · 11am');
    });

    it('draws the sun strip on venue cards only', () => {
        const { model, rows } = dayFor();
        const plain = windTodayChart(model, { rows });
        assert.ok(plain.columns.every(c => c.sun === null));
        assert.ok(!plain.legend.some(entry => entry.key === 'sun'));
        const sunny = windTodayChart(model, { rows, showSun: true });
        const lane = hour => model.lanes.find(l => l.hour === hour);
        const sunColumns = sunny.columns.filter(c => lane(c.hour).sun === 'sun');
        assert.ok(sunColumns.length > 0);
        for (const column of sunColumns) {
            assert.deepEqual(column.sun, { clear: lane(column.hour).share, forecast: lane(column.hour).share }, column.label);
        }
        const nights = sunny.columns.filter(c => c.night);
        assert.ok(nights.length > 0);
        for (const column of nights) assert.deepEqual(column.sun, { clear: 0, forecast: 0 }, column.label);
        assert.equal(sunny.legend.at(-1).key, 'sun');
        const grey = dayFor({ hourly: hourlyBlock({ cloud: () => 95 }) });
        assert.ok(windTodayChart(grey.model, { rows: grey.rows, showSun: true }).columns.every(c => c.sun.forecast === 0));
    });

    it('labels the same hours as the hill', () => {
        const { model, rows, sky } = dayFor();
        const chart = windTodayChart(model, { rows });
        assert.deepEqual(chart.ticks.map(t => [t.hour, t.label]), outsideHill(model, { sky }).ticks.map(t => [t.hour, t.label]));
    });

    it('returns null without a model or any wind', () => {
        assert.equal(windTodayChart(null), null);
        const still = dayFor({ hourly: hourlyBlock({ wind: () => null, gusts: () => null }) });
        assert.equal(windTodayChart(still.model, { rows: still.rows }), null);
    });
});
