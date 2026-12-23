import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { outsideToday, rowsForLocalDay, shadeByHour, venueDayWind } from './outsideToday.js';
import { deriveSunForecast, formatHour } from './sunForecastState.js';
import { goodTimes, windTodayChart, windTodayInputs, windTodayLine } from './windToday.js';
import { generateHourlyForecast, measuredWindOptions } from '../data/windIntelligence.js';

// Melbourne daylight-saving time (UTC+11).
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
function dayFor({ hour = 11, hourly = hourlyBlock(), selectedMinutes = null, shade = null } = {}) {
    const forecast = deriveSunForecast({ hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour), sunrise: at(6, 2), sunset: at(20, 5) });
    const rows = rowsForLocalDay(generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 225, 32 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) }), DAY, TZ);
    const model = outsideToday({ forecast, shade, windRows: rows, selectedMinutes });
    return { model, rows };
}

describe('windTodayChart', () => {
    it('draws one column per hour of the card’s range, each with its own arrow', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ direction: () => 225 }) });
        const chart = windTodayChart(model, { rows });
        assert.deepEqual(chart.columns.map(c => c.hour), model.lanes.map(l => l.hour));
        const known = chart.columns.filter(c => c.kmh != null);
        assert.ok(known.length > 0);
        assert.equal(chart.date, DAY);
        assert.equal(chart.timezone, TZ);
        assert.equal(known[0].regionalKmh, 20);
        assert.equal(known[0].timestamp, rows.find(row => row.hour === known[0].hour).time.getTime());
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

    it('says so in the readout when the chosen hour is an estimate', () => {
        // The wind swings to the south-west at 4pm; the shelter was measured for the northerly.
        const hourly = hourlyBlock({ direction: hour => (hour >= 16 ? 230 : 350) });
        const entry = { wind_shelter_score: 0.1, weather_computed_at: at(10, 50).toISOString() };
        const forecast = deriveSunForecast({ hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(11), sunrise: at(6, 2), sunset: at(20, 5) });
        const rows = rowsForLocalDay(generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 32 / 3.6,
            { hourly, utcOffsetSeconds: OFFSET, now: at(0), ...measuredWindOptions(entry, 350, at(11)) }), DAY, TZ);
        const model = outsideToday({ forecast, windRows: rows, live: { windSource: 'measured' }, selectedMinutes: 17 * 60 });
        const chart = windTodayChart(model, { rows });
        assert.equal(chart.readout.estimated, true);
        assert.match(chart.readout.detail, /^Estimate · gusts \d+ km\/h · feels like \d+°C$/);
        // A forecast hour reads as before.
        const now = dayFor();
        assert.match(windTodayChart(now.model, { rows: now.rows }).readout.detail, /^Gusts \d+ km\/h · feels like \d+°C$/);
    });

    it('does not call an hour without wind an estimate', () => {
        const { model, rows } = dayFor({ selectedMinutes: 15 * 60 });
        const gap = { ...model, lanes: model.lanes.map(lane => (lane.hour === 15 ? { ...lane, windKmh: null, estimated: true } : lane)) };
        const chart = windTodayChart(gap, { rows });
        const column = chart.columns.find(c => c.hour === 15);
        assert.deepEqual([column.kmh, column.estimated], [null, false]);
        assert.equal(chart.readout.estimated, false);
        assert.doesNotMatch(chart.readout.detail, /Estimate/);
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
        // A grey day sinks the gold to the forecast's share: 95% cover lets (100 − 95) / 80 of each daylight hour through.
        const grey = dayFor({ hourly: hourlyBlock({ cloud: () => 95 }) });
        for (const column of windTodayChart(grey.model, { rows: grey.rows, showSun: true }).columns) {
            assert.equal(column.sun.forecast, column.night ? 0 : 0.0625, column.label);
        }
    });

    it('sinks a cloudy hour’s gold to the forecast’s share, and gives shade none', () => {
        const shade = shadeByHour({ windows: [{ start: at(10, 30), end: at(14, 20) }], timeZone: TZ });
        const { model, rows } = dayFor({ hourly: hourlyBlock({ cloud: hour => (hour === 12 ? 70 : 10) }), shade });
        const column = hour => windTodayChart(model, { rows, showSun: true }).columns.find(c => c.hour === hour);
        assert.deepEqual(column(11).sun, { clear: 1, forecast: 1 });
        assert.deepEqual(column(12).sun, { clear: 1, forecast: 0.375 });
        // 20 minutes in the sun reads as shade in words, so it gets no gold.
        assert.equal(column(14).sun.forecast, 0);
        assert.ok(column(14).sun.clear > 0);
    });

    it('labels every third hour over its column', () => {
        const { model, rows } = dayFor();
        const chart = windTodayChart(model, { rows });
        assert.deepEqual(chart.ticks.map(t => [t.hour, t.label]),
            model.lanes.filter(lane => lane.hour % 3 === 0).map(lane => [lane.hour, lane.label]));
        for (const tick of chart.ticks) {
            const index = chart.columns.findIndex(column => column.hour === tick.hour);
            assert.ok(Math.abs(tick.at - (index + 0.5) / chart.columns.length) < 0.001);
        }
    });

    it('returns null without a model or any wind', () => {
        assert.equal(windTodayChart(null), null);
        const still = dayFor({ hourly: hourlyBlock({ wind: () => null, gusts: () => null }) });
        assert.equal(windTodayChart(still.model, { rows: still.rows }), null);
    });
});

// A chart with only the fields the sentence and good times read: [hour, kmh, gust, feels-like].
const NULL_FIELDS = Object.freeze({
    level: null, gustLevel: null, from: null, towards: null, estimated: null, pattern: null, past: null, night: null, chosen: null, sun: null,
});
const columns = list => ({
    columns: list.map(([hour, kmh = null, gust = null, feels = null]) => ({
        ...NULL_FIELDS, hour, label: formatHour(hour), kmh, gustKmh: gust, feelsLike: feels,
    })),
});
const slot = (hour, good) => ({ hour, label: hour === 11 ? 'Now' : formatHour(hour), words: '', good });
const slotsGoodAt = good => [11, 12, 13, 14, 15, 16, 17].map(hour => slot(hour, good.includes(hour)));
const modelWith = (slots = [], extra = {}) => ({ nowHour: 11, isNow: true, selectedHour: 11, slots, ...extra });
const ALL_DAY = columns([11, 12, 13, 14, 15, 16, 17].map(hour => [hour, 8]));

describe('windTodayLine', () => {
    it('says now’s wind and when it picks up', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, 8, 12], [12, 9, 14], [13, 22, 28]])),
            'Light wind here now. It picks up from 1pm, with gusts near 30 km/h.');
    });

    it('says when it eases, and leaves small gusts out', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, 25, 18], [12, 24, 18], [13, 15, 17]])), 'Breezy here now. It eases from 1pm.');
    });

    it('says when it eases first, and still names a later pick-up', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, 25], [12, 15], [13, 15], [14, 28], [15, 35]])),
            'Breezy here now. It eases from 12pm, then picks up from 2pm.');
    });

    it('says when it stays the same', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, 8, null], [12, 9, null], [13, 10, null]])), 'Light wind here now. It stays much the same.');
    });

    it('skips hours without a forecast, and gives the gusts a sentence of their own', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, 8, 23], [12, null, null]])), 'Light wind here now. Gusts near 25 km/h.');
    });

    it('admits when now has no wind forecast', () => {
        assert.equal(windTodayLine(modelWith(), columns([[11, null, null], [12, 9, null]])), 'Wind forecast unavailable here now.');
        assert.equal(windTodayLine(modelWith(), null), 'Wind forecast unavailable here now.');
    });

    it('adds strong-wind advice only when it applies', () => {
        const advice = 'Hold on to hats and menus. Sheltered or indoor tables are the better pick.';
        assert.equal(windTodayLine(modelWith(), columns([[11, 35, 50]]), { level: 'orange', advice }),
            `Windy here now. Gusts near 50 km/h. ${advice}`);
        assert.equal(windTodayLine(modelWith(), columns([[11, 35, 50]]), { level: 'yellow', advice: 'x' }), 'Windy here now. Gusts near 50 km/h.');
    });
});

describe('goodTimes', () => {
    it('picks the longest run of good hours', () => {
        const times = goodTimes(modelWith(slotsGoodAt([12, 13, 15, 16, 17])), ALL_DAY);
        assert.equal(times.best.range, '3pm – 6pm');
        assert.deepEqual(times.pills.map(pill => pill.label), ['Now', '12pm', '1pm', '3pm', '4pm', '5pm']);
        assert.deepEqual(times.pills.map(pill => pill.best), [false, false, false, true, true, true]);
        assert.equal(times.empty, null);
    });

    it('takes the earlier of two equal runs', () => {
        assert.equal(goodTimes(modelWith(slotsGoodAt([12, 13, 15, 16])), ALL_DAY).best.range, '12pm – 2pm');
    });

    it('says so when no hour is good, and keeps the Now pill', () => {
        const times = goodTimes(modelWith(slotsGoodAt([])), columns([[11, 4]]));
        assert.equal(times.best, null);
        assert.deepEqual(times.pills, [{ hour: 11, label: 'Now', kmh: 4, best: false, pressed: true }]);
        assert.equal(times.empty, 'No more hours in today’s forecast are sunny and not too windy.');
    });

    it('runs from now when every hour is good', () => {
        const times = goodTimes(modelWith(slotsGoodAt([11, 12, 13, 14, 15, 16, 17])), ALL_DAY);
        assert.equal(times.best.range, 'Now – 6pm');
        assert.ok(times.pills.every(pill => pill.best));
    });

    it('says why the best stretch is best', () => {
        const model = modelWith(slotsGoodAt([14, 15, 16]));
        assert.equal(goodTimes(model, columns([[14, 8, 20, 15], [15, 9, 29, 16], [16, 12, 25, 16]])).best.why,
            'Sunny and light wind, gusts near 30 km/h. Feels like 15–16°C.');
        assert.equal(goodTimes(model, columns([[14, 8, null, 15], [15, 9, null, 16], [16, 12, null, 16]])).best.why,
            'Sunny and light wind. Feels like 15–16°C.');
    });

    it('words the gusts as the sentence does, and leaves small ones out', () => {
        const model = modelWith(slotsGoodAt([11, 12, 13]));
        const gusty = columns([[11, 8, 12, 15], [12, 9, 33, 16], [13, 10, 20, 16]]);
        assert.match(windTodayLine(model, gusty), /, with gusts near 35 km\/h\.$/);
        assert.match(goodTimes(model, gusty).best.why, /, gusts near 35 km\/h\./);
        const still = modelWith(slotsGoodAt([14, 15]));
        assert.equal(goodTimes(still, columns([[14, 2, 3, 15], [15, 3, 5, 15]])).best.why, 'Sunny and calm. Feels like 15°C.');
        assert.equal(goodTimes(still, columns([[14, 8, 18, 15], [15, 9, 19, 16]])).best.why, 'Sunny and light wind. Feels like 15–16°C.');
    });

    it('presses the chosen hour, or Now', () => {
        const slots = slotsGoodAt([12, 13, 15, 16, 17]);
        const chosen = goodTimes(modelWith(slots, { isNow: false, selectedHour: 15 }), ALL_DAY);
        assert.deepEqual(chosen.pills.filter(pill => pill.pressed).map(pill => pill.label), ['3pm']);
        const now = goodTimes(modelWith(slots), ALL_DAY);
        assert.deepEqual(now.pills.filter(pill => pill.pressed).map(pill => pill.label), ['Now']);
    });

    it('has nothing to judge without wind', () => {
        assert.equal(goodTimes(modelWith(slotsGoodAt([12, 13])), null), null);
    });

    it('offers no good time after dark', () => {
        const { model, rows } = dayFor({ hour: 21 });
        const times = goodTimes(model, windTodayChart(model, { rows }));
        assert.equal(times.pills.length, 1);
        assert.equal(times.pills[0].label, 'Now');
        assert.equal(times.empty, 'No more hours in today’s forecast are sunny and not too windy.');
    });

    it('looks past six hours for the best stretch', () => {
        const { model, rows } = dayFor({ hour: 8, hourly: hourlyBlock({ wind: () => 8 }) });
        const times = goodTimes(model, windTodayChart(model, { rows }));
        assert.ok(times.pills.at(-1).hour >= 15, `last pill ${times.pills.at(-1).label}`);
    });

    // An hour without a wind forecast (#338) is a gap in the day, not its end.
    const gappy = wind => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ wind, gusts: h => (wind(h) == null ? null : wind(h) + 5) }) });
        const chart = windTodayChart(model, { rows });
        return { model, chart, times: goodTimes(model, chart) };
    };

    it('looks past an hour without a wind forecast, and does not run the best stretch across it', () => {
        const { times } = gappy(h => (h === 13 ? null : 10));
        assert.equal(times.best.range, '2pm – 8pm');
        assert.deepEqual(times.pills.map(pill => pill.label), ['Now', '12pm', '2pm', '3pm', '4pm', '5pm', '6pm', '7pm']);
    });

    it('still finds the good hours when now has no wind forecast', () => {
        const { times } = gappy(h => (h === 11 ? null : 10));
        assert.equal(times.best.range, '12pm – 8pm');
        assert.equal(times.empty, null);
        assert.deepEqual(times.pills[0], { hour: 11, label: 'Now', kmh: null, best: false, pressed: true });
    });

    it('agrees with the sentence when the wind eases after a gap', () => {
        const { model, chart, times } = gappy(h => (h === 14 ? null : h < 14 ? 70 : 10));
        assert.match(windTodayLine(model, chart), /eases from 3pm/);
        assert.equal(times.best.range, '3pm – 8pm');
        assert.equal(times.empty, null);
    });

    it('names no best stretch when only now has a wind reading', () => {
        const hourly = hourlyBlock({ wind: () => null, gusts: () => null });
        const forecast = deriveSunForecast({ hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(11), sunrise: at(6, 2), sunset: at(20, 5) });
        const rows = rowsForLocalDay(generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 225, 32 / 3.6, { hourly, utcOffsetSeconds: OFFSET, now: at(0) }), DAY, TZ);
        const model = outsideToday({ forecast, windRows: rows, live: { windKmh: 8, feelsLike: 19, windFrom: 225 } });
        const times = goodTimes(model, windTodayChart(model, { rows, now: { kmh: 8, direction: 225, feelsLike: 19 } }));
        assert.equal(times.best, null);
        assert.deepEqual(times.pills.map(pill => [pill.label, pill.kmh, pill.best]), [['Now', 8, false]]);
        assert.equal(times.empty, 'No wind forecast for later today.');
    });
});

describe('windTodayInputs', () => {
    // As outsideToday.test.js builds the live weather.
    const weatherFor = hourly => ({ main: { temp: 20, humidity: 50 }, wind: { speed: 20 / 3.6, deg: 350 }, windGusts: 30, hourly, utcOffsetSeconds: OFFSET });
    const dayWindFor = venue => venueDayWind({ weather: weatherFor(hourlyBlock()), venue, dayKey: DAY, timeZone: TZ });

    it('hands the section the day’s rows, now’s reading and the shelter', () => {
        const dayWind = dayWindFor(VENUE);
        const inputs = windTodayInputs({ dayWind, windNow: { kmh: 6 }, feelsLike: 18, venue: VENUE });
        assert.equal(inputs.rows, dayWind.rows);
        assert.deepEqual(inputs.now, { kmh: 6, gustKmh: dayWind.gustKmh, direction: dayWind.direction, feelsLike: 18 });
        assert.equal(inputs.shelter.openKmh, dayWind.openAirKmh);
        assert.equal(inputs.shelter.hereKmh, 6);
        assert.match(inputs.shelter.share, /open-air wind/);
        assert.equal(inputs.warning, dayWind.warning);
    });

    it('has no shelter without a factor, and nothing without the day’s wind', () => {
        assert.equal(windTodayInputs({ dayWind: null }), null);
        const dayWind = dayWindFor(VENUE);
        assert.equal(windTodayInputs({ dayWind: { ...dayWind, factor: null } }).shelter, null);
    });

    it('pales an illustrative profile', () => {
        const venue = { ...VENUE, comfortProfilesIllustrative: true };
        assert.equal(windTodayInputs({ dayWind: dayWindFor(venue), windNow: { kmh: 6 }, venue }).shelter.illustrative, true);
    });
});

describe('extreme heat in visit advice', () => {
    it('does not recommend a hot Now or run a good stretch across hot hours', () => {
        const hot = modelWith(slotsGoodAt([11, 12, 13, 14, 15, 16, 17]), { extremeHeatHours: [11, 14] });
        const advice = goodTimes(hot, ALL_DAY);
        assert.equal(advice.best.range, '3pm – 6pm');
        assert.deepEqual(advice.pills.map(pill => pill.hour), [12, 13, 15, 16, 17]);
    });

    it('gives a heat explanation only when it rules out otherwise good trading hours', () => {
        const hot = modelWith(slotsGoodAt([12, 13, 14, 15, 16, 17]), { extremeHeatHours: [12, 13, 14, 15, 16, 17] });
        const open = goodTimes(hot, ALL_DAY, { minuteNow: 11 * 60, windows: [{ start: 720, end: 1020 }] });
        assert.equal(open.best, null);
        assert.match(open.empty, /extreme heat/i);
        assert.deepEqual(open.pills, []);
        const closed = goodTimes(hot, ALL_DAY, { minuteNow: 11 * 60, windows: [{ start: 1080, end: 1380 }] });
        assert.equal(closed.best, null);
        assert.doesNotMatch(closed.empty, /extreme heat/i);
    });
});
