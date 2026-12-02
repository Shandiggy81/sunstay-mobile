import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HILL_BASELINE, HILL_WIDTH, outsideHill } from './outsideHill.js';
import { outsideToday, shadeByHour } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { deriveSunForecast } from './sunForecastState.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The same Melbourne summer-time day as outsideToday.test.js (UTC+11).
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };

function hourlyBlock({ cloud = () => 10, rainChance = () => 5 } = {}) {
    const time = [];
    for (let i = 0; i < 48; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(() => 1), precipitation: series(() => 0),
        temperature_2m: series(() => 20), wind_speed_10m: series(() => 20), wind_direction_10m: series(() => 350),
        wind_gusts_10m: series(() => 30), relative_humidity_2m: series(() => 50),
    };
}

function modelFor({ hour = 11, hourly = hourlyBlock(), windows = null, selectedMinutes = null, sunrise = at(6, 2), sunset = at(20, 5), raining = false } = {}) {
    const forecast = deriveSunForecast({
        hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour), sunrise, sunset,
        current: raining ? { isRaining: true, rainChance: 90 } : undefined,
    });
    const rows = generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 30 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) });
    const model = outsideToday({
        forecast,
        shade: windows ? shadeByHour({ windows, timeZone: TZ }) : null,
        windRows: rows,
        selectedMinutes,
    });
    return { model, sky: skyNow(forecast) };
}

// The hill's height at each hour's centre: the end point of every curve step.
function heights(hill) {
    const out = new Map();
    for (const [, x, y] of hill.path.matchAll(/C [\d.-]+ [\d.-]+ [\d.-]+ [\d.-]+ ([\d.-]+) ([\d.-]+)/g)) out.set(Number(x), Number(y));
    return out;
}
const centre = (model, hour) => {
    const first = model.lanes[0].hour;
    const hours = model.lanes.length;
    return Math.round(((hour + 0.5 - first) / hours) * HILL_WIDTH * 10) / 10;
};

const WINDOWS = [{ start: at(10, 30), end: at(13, 15) }, { start: at(16), end: at(16, 45) }];

describe('outsideHill', () => {
    it('rises only in the hours this spot gets sun, highest nearest midday', () => {
        const { model, sky } = modelFor({ windows: WINDOWS });
        const hill = outsideHill(model, { sky });
        assert.equal(hill.width, HILL_WIDTH);
        assert.equal(hill.baseline, HILL_BASELINE);
        const y = heights(hill);
        for (const hour of [10, 11, 12, 16]) assert.ok(y.get(centre(model, hour)) < HILL_BASELINE, `${hour}:00 rises`);
        // 1:15pm ends a quarter of the 1pm hour: under the part-sun share, so flat like the card's "shade".
        for (const hour of [8, 9, 13, 14, 15, 17, 18]) assert.equal(y.get(centre(model, hour)), HILL_BASELINE, `${hour}:00 stays flat`);
        assert.equal(hill.peak.x, centre(model, 12));
        assert.equal(hill.peak.icon, 'sun');
        assert.ok(hill.peak.y >= HILL_BASELINE - 68 && hill.peak.y < HILL_BASELINE);
        assert.match(hill.path, /^M 0 104 C .* Z$/);
    });

    it('never rises in an hour the card calls shade or night', () => {
        const { model, sky } = modelFor({ windows: WINDOWS });
        const y = heights(outsideHill(model, { sky }));
        for (const lane of model.lanes) {
            if (lane.sun === 'shade' || lane.sun === 'dark' || lane.sun === 'dawn') assert.equal(y.get(centre(model, lane.hour)), HILL_BASELINE, `${lane.label} is ${lane.sun}`);
        }
    });

    it('turns cloudy and rainy hours pale, with their own icons, and keeps the clay sun for sunny ones', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour >= 9 && hour < 12 ? 95 : 10), rainChance: hour => (hour >= 13 && hour < 16 ? 90 : 5) });
        const { model, sky } = modelFor({ hourly });
        const hill = outsideHill(model, { sky });
        const x = hour => Math.round(((hour - model.lanes[0].hour) / model.lanes.length) * HILL_WIDTH * 10) / 10;
        assert.deepEqual(hill.blocked, [{ x0: x(9), x1: x(12), kind: 'cloud' }, { x0: x(13), x1: x(16), kind: 'rain' }]);
        assert.deepEqual(hill.icons.map(icon => `${icon.hour}:${icon.icon}`), ['6:sun', '9:cloud', '12:sun', '15:rain', '18:sun']);
        assert.deepEqual(hill.legend.map(item => item.key), ['sun', 'clear-sky', 'night']);
        assert.equal(hill.legend.find(item => item.key === 'clear-sky').label, 'Clear-sky sun');
    });

    it('puts night before sunrise and after sunset, and a moon on a night hour that is labelled', () => {
        const { model, sky } = modelFor({ sunrise: at(7, 10), sunset: at(19, 40) });
        const hill = outsideHill(model, { sky });
        const first = model.lanes[0].hour;
        const x = hour => Math.round(((hour - first) / model.lanes.length) * HILL_WIDTH * 10) / 10;
        assert.equal(first, 6);
        assert.deepEqual(hill.nights, [{ x0: 0, x1: x(7 + 10 / 60) }, { x0: x(19 + 40 / 60), x1: HILL_WIDTH }]);
        assert.equal(hill.icons[0].hour, 6);
        assert.equal(hill.icons[0].icon, 'night');
    });

    it('labels every third hour at the centre of its column, where the wind bars sit', () => {
        const { model, sky } = modelFor({ windows: WINDOWS });
        const hill = outsideHill(model, { sky });
        assert.deepEqual(hill.ticks.map(tick => tick.label), ['6am', '9am', '12pm', '3pm', '6pm']);
        for (const tick of hill.ticks) assert.equal(tick.x, centre(model, tick.hour));
        assert.equal(hill.columns.length, model.lanes.length);
        assert.equal(hill.columns[0].x0, 0);
        assert.equal(hill.columns.at(-1).x1, HILL_WIDTH);
    });

    it('says Now on a clear morning, names the rain when it is raining, and names a picked hour', () => {
        const clear = modelFor({ windows: WINDOWS });
        const now = outsideHill(clear.model, { sky: clear.sky }).marker;
        assert.equal(now.label, 'Now');
        assert.equal(now.x, Math.round(clear.model.marker * HILL_WIDTH * 10) / 10);
        assert.equal(now.blocked, false);

        const wet = modelFor({ hourly: hourlyBlock({ rainChance: () => 90 }), raining: true });
        const rainy = outsideHill(wet.model, { sky: wet.sky });
        assert.equal(rainy.marker.label, 'Now · raining');
        assert.equal(rainy.marker.blocked, true);
        assert.equal(rainy.peak.icon, 'rain');
        assert.deepEqual(rainy.legend.map(item => item.key), ['clear-sky', 'night']);

        const later = modelFor({ windows: WINDOWS, selectedMinutes: 15 * 60 });
        const picked = outsideHill(later.model, { sky: later.sky }).marker;
        assert.equal(picked.label, '3pm');
        assert.equal(picked.x, centre(later.model, 15));
    });

    it('keeps the pill inside the box at the ends of the day', () => {
        const wet = modelFor({ hour: 5, hourly: hourlyBlock({ rainChance: () => 90 }), raining: true });
        const { marker } = outsideHill(wet.model, { sky: wet.sky });
        const half = (marker.label.length * 7 + 18) / 2;
        assert.ok(marker.labelX >= half && marker.labelX <= HILL_WIDTH - half, `${marker.label} at ${marker.labelX}`);
    });

    it('draws no hill for a spot in shade all day, and says shade', () => {
        const { model, sky } = modelFor({ windows: [] });
        const hill = outsideHill(model, { sky });
        assert.equal(hill.path, null);
        assert.equal(hill.peak, null);
        assert.deepEqual(hill.legend.map(item => item.key), ['shade', 'night']);
    });

    it('shows the open sky when the buildings are not mapped', () => {
        const { model, sky } = modelFor();
        const hill = outsideHill(model, { sky });
        assert.equal(model.shadeSource, null);
        const y = heights(hill);
        for (const hour of [7, 10, 13, 16, 19]) assert.ok(y.get(centre(model, hour)) < HILL_BASELINE, `${hour}:00 rises`);
    });

    it('returns null without lanes to draw', () => {
        assert.equal(outsideHill(null), null);
        assert.equal(outsideHill({ lanes: [] }), null);
    });
});
