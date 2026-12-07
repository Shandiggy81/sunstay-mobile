import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_CHART_BASELINE, DAY_CHART_PEAK, DAY_CHART_WIDTH } from './dayChart.js';
import { outsideHill } from './outsideHill.js';
import { outsideToday, rowsForLocalDay } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { deriveSunForecast } from './sunForecastState.js';
import { windDayChart } from './windDay.js';
import { rowWindKmh } from './windComfortView.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The same Melbourne summer-time day as outsideHill.test.js (UTC+11).
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };

function hourlyBlock({ wind = () => 20, gusts = hour => wind(hour) + 12, direction = () => 225, hours = 48 } = {}) {
    const time = [];
    for (let i = 0; i < hours; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(() => 10), precipitation_probability: series(() => 5), weather_code: series(() => 1), precipitation: series(() => 0),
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

// A curve's height at each hour's centre: the end point of every curve step.
function heights(path) {
    const out = new Map();
    for (const [, x, y] of path.matchAll(/C [\d.-]+ [\d.-]+ [\d.-]+ [\d.-]+ ([\d.-]+) ([\d.-]+)/g)) out.set(Number(x), Number(y));
    return out;
}
const centre = (model, hour) => Math.round(((hour + 0.5 - model.lanes[0].hour) / model.lanes.length) * DAY_CHART_WIDTH * 10) / 10;
const rowAt = (rows, hour) => rows.find(row => row.hour === hour);

describe('windDayChart', () => {
    it('draws the wind hour by hour as the forecast has it, not shaped like the sun', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ wind: hour => 4 + 3 * hour }) });
        const chart = windDayChart(model, { rows });
        // The windsock rides the windiest hour: the last one, on a wind that builds all day.
        assert.equal(chart.peak.x, Math.min(centre(model, model.lanes.at(-1).hour), DAY_CHART_WIDTH - 24));
        const area = heights(chart.area);
        const ys = model.lanes.map(lane => area.get(centre(model, lane.hour)));
        // A wind that builds all day rises all day, through sunset, instead of falling to zero there.
        for (let i = 1; i < ys.length; i += 1) assert.ok(ys[i] < ys[i - 1], `rises at ${model.lanes[i].label}`);
        // The first hour's wind runs flat to the left edge rather than climbing from calm.
        assert.match(chart.area, new RegExp(`^M 0 ${DAY_CHART_BASELINE} L 0 ${ys[0]} C `));
        assert.ok(ys[0] < DAY_CHART_BASELINE);
        assert.match(chart.area, new RegExp(`L ${DAY_CHART_WIDTH} ${DAY_CHART_BASELINE} Z$`));
    });

    it('shares the hill’s axis, nights and marker, so the two graphs line up', () => {
        for (const selectedMinutes of [null, 8 * 60, 15 * 60]) {
            const { model, rows, sky } = dayFor({ hour: 21, selectedMinutes });
            const hill = outsideHill(model, { sky });
            const chart = windDayChart(model, { rows });
            assert.deepEqual(chart.ticks, hill.ticks);
            assert.deepEqual(chart.nights, hill.nights);
            assert.equal(chart.marker.x, hill.marker.x);
            assert.ok(chart.nights.length > 0);
            // The daytime colours fill exactly what the nights leave.
            assert.deepEqual(chart.days, [{ x0: chart.nights[0].x1, x1: chart.nights[1].x0 }]);
            assert.deepEqual(chart.legend.map(item => item.key), ['wind', 'gust', 'night']);
        }
    });

    it('lays the gusts above the wind, and leaves them out when the forecast has none', () => {
        const { model, rows } = dayFor();
        const chart = windDayChart(model, { rows });
        const wind = heights(chart.area);
        const gusts = heights(chart.gustLine);
        for (const lane of model.lanes) {
            const x = centre(model, lane.hour);
            assert.ok(gusts.get(x) < wind.get(x), `gusts above the wind at ${lane.label}`);
        }
        assert.ok(chart.gustArea.startsWith(`M 0 ${DAY_CHART_BASELINE} L`));

        const calm = dayFor({ hourly: hourlyBlock({ gusts: null }) });
        const without = windDayChart(calm.model, { rows: calm.rows });
        assert.equal(without.gustLine, null);
        assert.equal(without.gustArea, null);
        assert.ok(!without.legend.some(item => item.key === 'gust'));
        assert.doesNotMatch(without.readout.sentence, /gusts/);
    });

    it('says where the wind comes from on every third hour', () => {
        const { model, rows } = dayFor();
        const chart = windDayChart(model, { rows });
        assert.deepEqual(chart.directions.map(({ hour, x }) => ({ hour, x })), chart.ticks.map(({ hour, x }) => ({ hour, x })));
        for (const direction of chart.directions) {
            assert.equal(direction.from, 'SW');
            // An arrow turned this far points the way a south-westerly blows: to the north-east.
            assert.equal(direction.towards, 45);
        }
    });

    it('puts the chosen hour’s wind in the pill and the readout, and now’s from the panel', () => {
        const { model, rows } = dayFor({ selectedMinutes: 15 * 60 });
        const chart = windDayChart(model, { rows });
        const row = rowAt(rows, 15);
        const kmh = rowWindKmh(row);
        const gusts = Math.round(row.windExposure.effectiveGustMs * 3.6);
        assert.equal(chart.marker.label, `3pm · ${kmh} km/h`);
        assert.equal(chart.readout.sentence, `3pm: ${kmh} km/h here from SW, gusts ${gusts}. ${chart.readout.word}, feels like ${row.feelsLike}°.`);
        assert.equal(chart.readout.when, '3pm');
        assert.deepEqual(chart.faded, []);

        const now = dayFor({ hour: 11 });
        const live = windDayChart(now.model, { rows: now.rows, now: { kmh: 18, gustKmh: 31, direction: 0, feelsLike: 17 } });
        assert.equal(live.marker.label, 'Now · 18 km/h');
        assert.equal(live.readout.sentence, 'Now: 18 km/h here from N, gusts 31. Light wind, feels like 17°.');
        // The current hour on the curve is the panel's reading too.
        assert.equal(heights(live.area).get(centre(now.model, 11)), Math.round((DAY_CHART_BASELINE - (18 / live.scaleKmh) * DAY_CHART_PEAK) * 10) / 10);
    });

    it('keeps a calm day low and sheltered, and fits a gale to the box with the windsock', () => {
        const calm = dayFor({ hourly: hourlyBlock({ wind: () => 3, gusts: () => 5 }) });
        const still = windDayChart(calm.model, { rows: calm.rows });
        assert.ok([...heights(still.area).values()].every(y => y >= DAY_CHART_BASELINE - 10));
        assert.ok(still.icons.length > 0 && still.icons.every(icon => icon.icon === 'wind-sheltered'));
        assert.equal(still.peak.icon, 'wind-sheltered');
        // The 36px clay icon stays clear of the time labels on a calm day.
        assert.equal(still.peak.y, DAY_CHART_BASELINE - 26);
        // A steady day has no windiest hour to point at, so the icon sits mid-day, not on the first hour.
        assert.ok(Math.abs(still.peak.x - DAY_CHART_WIDTH / 2) <= DAY_CHART_WIDTH / calm.model.lanes.length);

        const gale = dayFor({ hourly: hourlyBlock({ wind: () => 80, gusts: () => 110 }) });
        const strong = windDayChart(gale.model, { rows: gale.rows });
        assert.ok(strong.scaleKmh > 45);
        assert.equal(Math.min(...heights(strong.gustLine).values()), DAY_CHART_BASELINE - DAY_CHART_PEAK);
        assert.ok(strong.icons.every(icon => icon.icon === 'windsock'));
        assert.equal(strong.peak.icon, 'windsock');
        assert.ok(strong.peak.x >= 24 && strong.peak.x <= DAY_CHART_WIDTH - 24);
    });

    it('leaves the chart blank after the forecast ends', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ hours: 18 }), selectedMinutes: 19 * 60 });
        const chart = windDayChart(model, { rows });
        const last = model.lanes.at(-1).hour;
        assert.ok(last >= 19);
        const from = Math.round(((18 - model.lanes[0].hour) / model.lanes.length) * DAY_CHART_WIDTH * 10) / 10;
        assert.deepEqual(chart.faded, []);
        assert.deepEqual(chart.solid, [{ x0: 0, x1: from }]);
        assert.ok(chart.area.endsWith(`L ${from} ${DAY_CHART_BASELINE} Z`));
        assert.equal(chart.readout.sentence, '7pm: no wind forecast for this hour.');
    });

    it('breaks the wind and gust paths at missing samples and keeps confirmed zero', () => {
        const hourly = hourlyBlock({
            wind: hour => hour === 15 ? null : hour === 16 ? 0 : 20,
            gusts: hour => hour === 14 ? null : 32,
        });
        const { model, rows } = dayFor({ hourly, selectedMinutes: 16 * 60 });
        const chart = windDayChart(model, { rows });
        const wind = heights(chart.area);
        const gusts = heights(chart.gustLine);
        assert.equal(chart.area.match(/M /g).length, 2);
        assert.equal(chart.gustLine.match(/M /g).length, 2);
        assert.equal(wind.has(centre(model, 15)), false);
        assert.equal(gusts.has(centre(model, 14)), false);
        assert.equal(gusts.has(centre(model, 15)), false);
        assert.equal(wind.get(centre(model, 16)), DAY_CHART_BASELINE);
        assert.equal(chart.readout.kmh, 0);
    });

    it('returns null when there is no wind to draw', () => {
        const { model } = dayFor();
        const bare = outsideToday({ forecast: deriveSunForecast({ hourly: hourlyBlock(), utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(11), sunrise: at(6, 2), sunset: at(20, 5) }) });
        assert.equal(windDayChart(bare, { rows: [] }), null);
        assert.equal(windDayChart(null), null);
        assert.ok(windDayChart(model, { rows: [] }));
    });
});
