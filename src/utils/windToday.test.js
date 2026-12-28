import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { outsideToday, rowsForLocalDay, shadeByHour, venueDayWind } from './outsideToday.js';
import { deriveSunForecast, formatHour } from './sunForecastState.js';
import { goodTimes, windTodayChart, windTodayInputs, windTodayLine } from './windToday.js';
import { windBand, windWord } from './venueConditionChips.js';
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
            assert.deepEqual([column.kmh, column.towards], [null, null], column.label);
        }
        assert.equal(chart.readout.sentence, '4pm: no wind forecast for this hour.');
    });

    it('leaves the gusts out when the forecast has none', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ gusts: null }) });
        const chart = windTodayChart(model, { rows });
        assert.ok(chart.columns.every(c => c.gustKmh === null));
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

    it('gives every hour its wind word’s band', () => {
        const { model, rows } = dayFor();
        for (const column of windTodayChart(model, { rows }).columns) assert.equal(column.band, windBand(column.kmh), column.label);
    });

    it('sums up what is left of the morning, afternoon and evening by the windiest hour', () => {
        const wind = hour => (hour < 11 ? 90 : hour < 12 ? 10 : hour === 14 ? 60 : hour < 17 ? 20 : 4);
        const { model, rows } = dayFor({ hourly: hourlyBlock({ wind }) });
        const { columns: hours, parts } = windTodayChart(model, { rows });
        assert.deepEqual(parts.map(part => part.label), ['Morning', 'Afternoon', 'Evening']);
        // The gale before 11am is over, so it isn't in this morning's figure.
        assert.equal(parts[0].kmh, hours.find(c => c.hour === 11).kmh);
        assert.equal(parts[1].kmh, hours.find(c => c.hour === 14).kmh);
        for (const part of parts) assert.equal(part.word, windWord(part.kmh));
        const evening = dayFor({ hour: 18 });
        assert.deepEqual(windTodayChart(evening.model, { rows: evening.rows }).parts.map(part => part.key), ['evening']);
        const gap = dayFor({ hourly: hourlyBlock({ wind: hour => (hour >= 12 && hour < 17 ? null : 10) }) });
        assert.deepEqual(windTodayChart(gap.model, { rows: gap.rows }).parts.map(part => part.key), ['morning', 'evening']);
    });

    it('labels every third hour where the slider’s thumb sits for it', () => {
        const { model, rows } = dayFor();
        const chart = windTodayChart(model, { rows });
        assert.deepEqual(chart.ticks.map(t => [t.hour, t.label]),
            model.lanes.filter(lane => lane.hour % 3 === 0).map(lane => [lane.hour, lane.label]));
        for (const tick of chart.ticks) {
            const index = chart.columns.findIndex(column => column.hour === tick.hour);
            assert.ok(Math.abs(tick.at - index / (chart.columns.length - 1)) < 0.001);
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
    from: null, towards: null, estimated: null, pattern: null, past: null, night: null, chosen: null, sun: null,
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
        assert.deepEqual(times.also, ['12pm – 2pm']);
        assert.equal(times.empty, null);
    });

    it('takes the earlier of two equal runs', () => {
        const times = goodTimes(modelWith(slotsGoodAt([12, 13, 15, 16])), ALL_DAY);
        assert.equal(times.best.range, '12pm – 2pm');
        assert.deepEqual(times.also, ['3pm – 5pm']);
    });

    it('says so when no hour is good', () => {
        const times = goodTimes(modelWith(slotsGoodAt([])), columns([[11, 4]]));
        assert.equal(times.best, null);
        assert.deepEqual(times.also, []);
        assert.equal(times.empty, 'No more hours in today’s forecast are sunny and not too windy.');
    });

    it('runs from now when every hour is good', () => {
        const times = goodTimes(modelWith(slotsGoodAt([11, 12, 13, 14, 15, 16, 17])), ALL_DAY);
        assert.equal(times.best.range, 'Now – 6pm');
        assert.deepEqual(times.also, []);
        // A good hour now that isn't the best stretch is still offered as now.
        assert.deepEqual(goodTimes(modelWith(slotsGoodAt([11, 13, 14])), ALL_DAY).also, ['Now – 12pm']);
    });

    const factsOf = times => times.best.facts.map(fact => `${fact.label} ${fact.value}`);

    it('gives the best stretch’s temperature, wind and gusts', () => {
        const model = modelWith(slotsGoodAt([14, 15, 16]));
        assert.deepEqual(factsOf(goodTimes(model, columns([[14, 8, 20, 15], [15, 9, 29, 16], [16, 12, 25, 16]]))),
            ['Feels like 15–16°C', 'Wind Light', 'Gusts near 30 km/h']);
        assert.deepEqual(factsOf(goodTimes(model, columns([[14, 8, null, 15], [15, 9, null, 16], [16, 12, null, 16]]))),
            ['Feels like 15–16°C', 'Wind Light']);
    });

    it('gives the gusts as the sentence does, and leaves small ones out', () => {
        const model = modelWith(slotsGoodAt([11, 12, 13]));
        const gusty = columns([[11, 8, 12, 15], [12, 9, 33, 16], [13, 10, 20, 16]]);
        assert.match(windTodayLine(model, gusty), /, with gusts near 35 km\/h\.$/);
        assert.equal(factsOf(goodTimes(model, gusty)).at(-1), 'Gusts near 35 km/h');
        const still = modelWith(slotsGoodAt([14, 15]));
        assert.deepEqual(factsOf(goodTimes(still, columns([[14, 2, 3, 15], [15, 3, 5, 15]]))), ['Feels like 15°C', 'Wind Calm']);
        assert.deepEqual(factsOf(goodTimes(still, columns([[14, 8, 18, 15], [15, 9, 19, 16]]))), ['Feels like 15–16°C', 'Wind Light']);
    });

    it('has nothing to judge without wind', () => {
        assert.equal(goodTimes(modelWith(slotsGoodAt([12, 13])), null), null);
    });

    it('offers no good time after dark', () => {
        const { model, rows } = dayFor({ hour: 21 });
        const times = goodTimes(model, windTodayChart(model, { rows }));
        assert.equal(times.best, null);
        assert.deepEqual(times.also, []);
        assert.equal(times.empty, 'No more hours in today’s forecast are sunny and not too windy.');
    });

    it('looks past six hours for the best stretch', () => {
        const { model, rows } = dayFor({ hour: 8, hourly: hourlyBlock({ wind: () => 8 }) });
        const times = goodTimes(model, windTodayChart(model, { rows }));
        assert.ok(times.best.end >= 16, times.best.range);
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
        assert.deepEqual(times.also, ['Now – 1pm']);
    });

    it('still finds the good hours when now has no wind forecast', () => {
        const { times } = gappy(h => (h === 11 ? null : 10));
        assert.equal(times.best.range, '12pm – 8pm');
        assert.equal(times.empty, null);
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
        assert.deepEqual(times.also, []);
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
        assert.deepEqual(inputs.now, { kmh: 6, openKmh: dayWind.openAirKmh, gustKmh: dayWind.gustKmh, direction: dayWind.direction, feelsLike: 18, warningLevel: dayWind.warning.level });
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
        assert.deepEqual(advice.also, ['12pm – 2pm']);
    });

    it('gives a heat explanation only when it rules out otherwise good trading hours', () => {
        const hot = modelWith(slotsGoodAt([12, 13, 14, 15, 16, 17]), { extremeHeatHours: [12, 13, 14, 15, 16, 17] });
        const open = goodTimes(hot, ALL_DAY, { minuteNow: 11 * 60, windows: [{ start: 720, end: 1020 }] });
        assert.equal(open.best, null);
        assert.match(open.empty, /extreme heat/i);
        assert.deepEqual(open.also, []);
        const closed = goodTimes(hot, ALL_DAY, { minuteNow: 11 * 60, windows: [{ start: 1080, end: 1380 }] });
        assert.equal(closed.best, null);
        assert.doesNotMatch(closed.empty, /extreme heat/i);
    });
});

describe('gusts in visit advice', () => {
    const gustsAt = (...hours) => ({ columns: ALL_DAY.columns.map(column => ({ ...column, tooGusty: hours.includes(column.hour) })) });

    it('leaves out the hours that are too gusty and says so when none is left', () => {
        const slots = slotsGoodAt([11, 12, 13, 14, 15, 16, 17]);
        const split = goodTimes(modelWith(slots), gustsAt(11, 14));
        assert.equal(split.best.range, '3pm – 6pm');
        assert.deepEqual(split.also, ['12pm – 2pm']);
        const none = goodTimes(modelWith(slots), gustsAt(11, 12, 13, 14, 15, 16, 17));
        assert.deepEqual([none.best, none.why], [null, 'gusts']);
        assert.match(none.empty, /^Too gusty/);
        // Gusts outside trading hours aren't the reason there is no time to visit.
        const shut = goodTimes(modelWith(slots), gustsAt(11, 12, 13, 14, 15, 16, 17), { minuteNow: 11 * 60, windows: [{ start: 1080, end: 1380 }] });
        assert.equal(shut.why, 'none');
    });

    it('marks an hour the card warns about, or with gusts of 50 km/h here, at any venue', () => {
        const { model, rows } = dayFor({ hourly: hourlyBlock({ wind: () => 10, gusts: () => 15 }) });
        const markedWith = (change, now) => windTodayChart(model, { rows: rows.map(row => (row.hour === 14 ? { ...row, ...change } : row)), now })
            .columns.filter(column => column.tooGusty).map(column => column.hour);
        const gust = kmh => ({ windExposure: { effectiveGustMs: kmh / 3.6 } });
        assert.deepEqual(markedWith({}), []);
        assert.deepEqual(markedWith(gust(49)), []);
        assert.deepEqual(markedWith(gust(50)), [14]);
        assert.deepEqual(markedWith({ windWarning: { level: 'orange' } }), [14]);
        // Now follows the warning the card is showing.
        assert.deepEqual(markedWith({}, { kmh: 12, gustKmh: 35, warningLevel: 'orange' }), [model.nowHour]);
        assert.deepEqual(markedWith({}, { kmh: 12, gustKmh: 35, warningLevel: 'yellow' }), []);
    });
});
