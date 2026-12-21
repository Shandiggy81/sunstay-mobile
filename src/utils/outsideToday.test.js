import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardSunSentence, miniStrip, outsideToday, rowsForLocalDay, shadeByHour, venueDayWind, verdictWindLevel } from './outsideToday.js';
import { sceneTitle } from './clayScene.js';
import { deriveSunForecast } from './sunForecastState.js';
import { windWord } from './venueConditionChips.js';
import { generateHourlyForecast, measuredWindOptions } from '../data/windIntelligence.js';

// A Melbourne summer-time day (UTC+11), built with the app's own forecast and wind code.
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };

function hourlyBlock({ cloud = () => 10, rainChance = () => 5, wind = () => 20, direction = () => 350, temp = () => 20, from = 0 } = {}) {
    const time = [];
    for (let i = from; i < 48; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(() => 1), precipitation: series(() => 0),
        temperature_2m: series(temp), wind_speed_10m: series(wind), wind_direction_10m: series(direction),
        wind_gusts_10m: series(hour => wind(hour) * 1.5), relative_humidity_2m: series(() => 50),
    };
}
const forecastAt = (hour, hourly, minute = 0) => deriveSunForecast({
    hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour, minute), sunrise: at(6, 2), sunset: at(20, 5),
});
const rowsFor = (hourly, options = {}) => generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 30 / 3.6,
    { hourly, utcOffsetSeconds: OFFSET, now: at(0), ...options });
const lane = (model, hour) => model.lanes.find(entry => entry.hour === hour);

describe('verdictWindLevel', () => {
    it('uses the same bands as the list chip words', () => {
        const words = { green: 'Calm', light: 'Light wind', yellow: 'Breezy', orange: 'Windy', red: 'Very windy' };
        for (const kmh of [0, 5.9, 6, 19.9, 20, 29.9, 30, 39.9, 40, 80]) assert.equal(words[verdictWindLevel(kmh)], windWord(kmh), `${kmh} km/h`);
        assert.deepEqual([5, 6, 20, 30, 40].map(verdictWindLevel), ['green', 'light', 'yellow', 'orange', 'red']);
        for (const bad of [null, undefined, NaN, 'fast']) assert.equal(verdictWindLevel(bad), null);
    });
});

describe('shadeByHour', () => {
    it('turns sun windows into the share of each venue-local hour in the sun', () => {
        const { source, hours } = shadeByHour({ windows: [{ start: at(10, 30), end: at(13, 15) }, { start: at(16), end: at(16, 45) }], timeZone: TZ });
        assert.equal(source, 'windows');
        assert.deepEqual([9, 10, 11, 12, 13, 14, 16, 17].map(hour => hours[hour]), [0, 0.5, 1, 1, 0.25, 0, 0.75, 0]);
        assert.equal(hours.length, 24);
    });

    it('reads the same hours for a viewer in another time zone, and ignores broken windows', () => {
        const { hours } = shadeByHour({ windows: [{ start: at(10).getTime(), end: at(11).getTime() }, { start: at(14), end: at(13) }, null, { start: 'x', end: at(15) }], timeZone: TZ });
        assert.equal(hours[10], 1);
        assert.equal(hours.filter(value => value > 0).length, 1);
    });

    it('treats an empty window list as shade all day', () => {
        assert.deepEqual(shadeByHour({ windows: [] }), { source: 'windows', hours: Array(24).fill(0) });
    });

    it('prefers today’s windows, then the year-round curve, then unknown', () => {
        const curve = Array.from({ length: 24 }, (_, hour) => (hour >= 9 && hour < 15 ? 0.8 : 0));
        assert.deepEqual(shadeByHour({ curve }), { source: 'curve', hours: curve });
        assert.equal(shadeByHour({ curve, windows: [{ start: at(6), end: at(20) }], timeZone: TZ }).source, 'windows');
        // An empty list is still today's answer: the buildings block the sun all day.
        assert.deepEqual(shadeByHour({ curve, windows: [] }), { source: 'windows', hours: Array(24).fill(0) });
        assert.equal(shadeByHour({ curve, windows: null }).source, 'curve');
        const gappy = shadeByHour({ curve: curve.map((value, hour) => (hour === 10 ? null : hour === 11 ? 1.4 : value)) });
        assert.equal(gappy.hours[10], null);
        assert.equal(gappy.hours[11], 1);
        for (const bad of [{}, { curve: [1, 2] }, { curve: Array(24).fill(null) }, { curve: 'x' }]) {
            assert.deepEqual(shadeByHour(bad), { source: null, hours: Array(24).fill(null) });
        }
    });
});

describe('rowsForLocalDay', () => {
    it('keeps only the rows of the venue’s own day', () => {
        // A forecast that starts at 2pm today runs to 1pm tomorrow.
        const hourly = hourlyBlock({ from: 14 });
        const rows = generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, null, { hourly, utcOffsetSeconds: OFFSET, now: at(0) });
        assert.equal(rows.length, 24);
        const today = rowsForLocalDay(rows, DAY, TZ);
        assert.deepEqual(today.map(row => row.hour), [14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
        assert.equal(rowsForLocalDay(rows, '2026-11-13', TZ).length, 14);
        // The same instants are a different calendar day for a venue in London.
        assert.notDeepEqual(rowsForLocalDay(rows, DAY, 'Europe/London').map(row => row.hour), today.map(row => row.hour));
    });

    it('ignores rows without a usable time, and bad input', () => {
        assert.deepEqual(rowsForLocalDay([{ time: 'noon' }, { time: new Date(NaN) }, null, {}], DAY, TZ), []);
        for (const bad of [null, undefined, 'rows']) assert.deepEqual(rowsForLocalDay(bad, DAY, TZ), []);
        assert.deepEqual(rowsForLocalDay([{ time: at(9) }], null, TZ), []);
        assert.deepEqual(rowsForLocalDay([{ time: at(9) }], DAY, 'Not/AZone'), []);
    });
});

describe('outsideToday', () => {
    it('offers good times from now to the end of the day, not just six hours', () => {
        const hourly = hourlyBlock({ wind: () => 8 });
        const model = outsideToday({ forecast: forecastAt(8, hourly), windRows: rowsFor(hourly) });
        assert.equal(model.slots[0].label, 'Now');
        assert.ok(model.slots.at(-1).hour >= 19, `last slot ${model.slots.at(-1).label}`);
    });

    it('says where the shade came from', () => {
        const hourly = hourlyBlock();
        const forecast = forecastAt(11, hourly);
        assert.equal(outsideToday({ forecast, windRows: rowsFor(hourly) }).shadeSource, null);
        assert.equal(outsideToday({ forecast, windRows: rowsFor(hourly), shade: shadeByHour({ windows: [] }) }).shadeSource, 'windows');
        assert.equal(outsideToday({ forecast, windRows: rowsFor(hourly), shade: shadeByHour({ curve: Array(24).fill(0.5) }) }).shadeSource, 'curve');
    });

    it('gives one verdict for sun and wind at the current hour on a clear day', () => {
        const hourly = hourlyBlock();
        const model = outsideToday({ forecast: forecastAt(11, hourly, 20), windRows: rowsFor(hourly) });
        assert.equal(model.isNow, true);
        assert.equal(model.nowHour, 11);
        assert.equal(model.selectedHour, 11);
        assert.equal(model.whenLabel, 'Right now');
        // 20 km/h in the open, about 55% of it at an outdoor bar: a light wind.
        assert.equal(model.readout.windWord, 'Light wind');
        assert.equal(model.readout.windKmh, 11);
        assert.equal(model.verdict.state, 'sun');
        assert.equal(model.verdict.headline, 'Sunny with a light wind');
        assert.equal(model.verdict.sunSentence, 'Full sun until 8pm.');
        assert.match(model.verdict.feelsSentence, /^Feels \d+°C with 11 km\/h from the north\.$/);
        assert.equal(model.spoken, 'Now: Sunny with a light wind');
        assert.equal(model.readout.rainChance, 5);
    });

    it('gives each hour its sky and its share of direct sun, for the day graph', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour === 9 ? 95 : 10), rainChance: hour => (hour === 14 ? 90 : 5) });
        const shade = shadeByHour({ windows: [{ start: at(10, 30), end: at(13, 15) }], timeZone: TZ });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), shade });
        const pick = hour => [lane(model, hour).sky, lane(model, hour).share];
        assert.deepEqual(pick(5), ['night', 0]);
        assert.deepEqual(pick(9), ['cloud', 0]);
        assert.deepEqual(pick(10), ['sun', 0.5]);
        assert.deepEqual(pick(12), ['sun', 1]);
        assert.deepEqual(pick(13), ['sun', 0.25]);
        // Rain is the sky; the share is still the buildings' answer on a clear day.
        assert.deepEqual(pick(14), ['rain', 0]);
        assert.deepEqual(pick(20), ['night', 0]);
        // Sunrise 6:02am and sunset 8:05pm, as decimal hours.
        assert.ok(Math.abs(model.sunriseHour - (6 + 2 / 60)) < 1e-9);
        assert.ok(Math.abs(model.sunsetHour - (20 + 5 / 60)) < 1e-9);
    });

    it('draws the day from the hour before sunrise to the hour of sunset', () => {
        const hourly = hourlyBlock();
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly) });
        // Sunrise 6:02am and sunset 8:05pm: 6am is daylight, the 8pm hour is night.
        assert.deepEqual(model.range, { start: 5, end: 20 });
        assert.equal(model.lanes.length, 16);
        assert.deepEqual(model.lanes.slice(0, 3).map(entry => [entry.label, entry.sun]), [['5am', 'dawn'], ['6am', 'sun'], ['7am', 'sun']]);
        assert.deepEqual(model.lanes.slice(-2).map(entry => [entry.label, entry.sun]), [['7pm', 'sun'], ['8pm', 'dark']]);
        assert.ok(model.lanes.every(entry => entry.windKmh === 11 && entry.windBand === 1 && entry.estimated === false));
        // The marker sits in the middle of the 11am column.
        assert.equal(model.marker, (11 - 5 + 0.5) / 16);
    });

    it('shows shade from the venue’s sun windows, and trusts the live reading for now', () => {
        const hourly = hourlyBlock();
        const shade = shadeByHour({ windows: [{ start: at(11, 40), end: at(14, 30) }], timeZone: TZ });
        const forecast = forecastAt(11, hourly, 45);
        const model = outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'sun' } });
        assert.deepEqual([10, 11, 12, 13, 14, 15].map(hour => lane(model, hour).sun), ['shade', 'shade', 'sun', 'sun', 'part', 'shade']);
        // 11am is a third in the sun as an hour, but at 11:45 the venue is in its window.
        assert.equal(model.verdict.state, 'sun');
        assert.equal(model.verdict.sunSentence, 'Full sun until 2pm.');
        // Today's windows say the venue is in the sun now, so the score's year-round reading can't weaken it.
        for (const sunFraction of [0.96, 0.5, 0.2]) {
            assert.equal(outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'sun', sunFraction } }).verdict.state, 'sun');
        }
        const shadedNow = outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'shaded' } });
        assert.equal(shadedNow.verdict.state, 'shade');
        assert.equal(shadedNow.verdict.sunSentence, 'Sun from 12pm.');
    });

    it('with the year-round curve as the shade, the score’s reading for now sets how strong the sun is', () => {
        const hourly = hourlyBlock();
        const forecast = forecastAt(11, hourly, 45);
        const shade = shadeByHour({ curve: Array.from({ length: 24 }, (_, hour) => (hour >= 9 && hour < 15 ? 0.8 : 0)) });
        const stateFor = sunFraction => outsideToday({ forecast, shade, windRows: rowsFor(hourly), live: { sunKind: 'sun', sunFraction } }).verdict.state;
        assert.equal(stateFor(0.96), 'sun');
        assert.equal(stateFor(0.5), 'part');
        assert.equal(stateFor(0.2), 'part');
    });

    it('gives each lane the forecast’s share of its clear-sky sun', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour === 13 ? 70 : 10), rainChance: hour => (hour === 15 ? 80 : 5) });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly) });
        assert.equal(lane(model, 12).forecast, 1);
        assert.equal(lane(model, 13).forecast, 0.375);
        assert.equal(lane(model, 15).forecast, 0);
        assert.equal(lane(model, 5).forecast, 0);
        assert.equal(lane(model, 20).forecast, 0, 'the sunset hour is drawn as night');
        const late = hourlyBlock({ from: 14 });
        assert.equal(lane(outsideToday({ forecast: forecastAt(11, late), windRows: rowsFor(late) }), 12).forecast, null);
    });

    it('never denies the sun its lanes still forecast through cloud', () => {
        // Broken cloud from noon: each hour keeps part of its sun (70% cover gives 0.375). The windows shade the venue from 1 to 3pm.
        const hourly = hourlyBlock({ cloud: hour => (hour >= 12 ? 70 : 10) });
        const forecast = forecastAt(11, hourly);
        const windRows = rowsFor(hourly);
        const windows = { source: 'windows', hours: Array.from({ length: 24 }, (_, hour) => (hour === 13 || hour === 14 ? 0 : 1)) };
        const denials = ['No direct sun expected here today.', 'No more sun here today.'];
        for (const shade of [null, windows]) {
            for (let hour = 12; hour < 20; hour += 1) {
                const model = outsideToday({ forecast, shade, windRows, selectedMinutes: hour * 60 + 30 });
                const gold = model.lanes.some(entry => entry.hour >= hour && ['sun', 'part', 'cloud'].includes(entry.sun) && entry.share * (entry.forecast ?? 0) > 0);
                assert.ok(gold, `${hour}:30 has sun forecast`);
                assert.ok(!denials.includes(model.verdict.sunSentence), `${hour}:30: ${model.verdict.sunSentence}`);
            }
        }
        const say = (shade, hour) => outsideToday({ forecast, shade, windRows, selectedMinutes: hour * 60 + 30 }).verdict.sunSentence;
        assert.equal(say(null, 15), 'Some sun through the cloud for the rest of the day.');
        assert.equal(say(windows, 12), 'Some sun through the cloud until 1pm.');
        assert.equal(say(windows, 13), 'Some sun through the cloud from 3pm.');
        // Overcast hours keep none of their sun, so the card still says so.
        const overcast = hourlyBlock({ cloud: hour => (hour >= 12 ? 100 : 10) });
        const grey = outsideToday({ forecast: forecastAt(11, overcast), windRows: rowsFor(overcast), selectedMinutes: 15 * 60 });
        assert.equal(grey.verdict.sunSentence, 'No direct sun expected here today.');
    });

    it('reads cloud and rain from the card’s own forecast', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour >= 13 && hour < 15 ? 95 : 10), rainChance: hour => (hour >= 15 && hour < 17 ? 80 : 5) });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 13 * 60 + 20 });
        assert.deepEqual([12, 13, 14, 15, 16, 17].map(hour => lane(model, hour).sun), ['sun', 'cloud', 'cloud', 'rain', 'rain', 'sun']);
        assert.equal(model.isNow, false);
        assert.equal(model.selectedHour, 13);
        assert.equal(model.whenLabel, 'At 1pm');
        assert.equal(model.verdict.state, 'cloud');
        assert.equal(model.verdict.headline, 'Cloudy with a light wind');
        assert.equal(model.verdict.sunSentence, 'Sun from 5pm.');
        assert.equal(model.spoken, '1pm: Cloudy with a light wind');
        const rain = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 15 * 60 });
        assert.equal(rain.verdict.headline, 'Rain with a light wind');
        assert.equal(rain.readout.rainChance, 80);
    });

    it('says cloud for now when the live reading does, even over a sunny hour', () => {
        const hourly = hourlyBlock();
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { sunKind: 'cloud' } });
        assert.equal(model.verdict.state, 'cloud');
        assert.equal(lane(model, 11).sun, 'sun', 'the strip keeps the hour’s forecast');
        const raining = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { sunKind: 'rain' } });
        assert.equal(raining.verdict.state, 'rain');
    });

    it('words a rainy now as "Rain likely" unless the reading has rain (sky-now verdict)', () => {
        const hourly = hourlyBlock({ rainChance: hour => (hour === 11 ? 95 : 5) });
        const likely = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { sunKind: 'rain', rain: 'likely' } });
        assert.equal(likely.verdict.state, 'rain');
        assert.equal(likely.verdict.headline, 'Rain likely, light wind');
        assert.equal(likely.spoken, 'Now: Rain likely, light wind');
        const falling = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { sunKind: 'rain', rain: 'raining' } });
        assert.equal(falling.verdict.headline, 'Rain with a light wind');
        // Another hour is a forecast either way, so it keeps the plain words.
        const later = outsideToday({ forecast: forecastAt(9, hourly), windRows: rowsFor(hourly), live: { sunKind: 'sun', rain: null }, selectedMinutes: 11 * 60 });
        assert.equal(later.verdict.headline, 'Rain with a light wind');
    });

    it('uses the card’s live wind and feels-like for now, and the rows for other hours', () => {
        const hourly = hourlyBlock({ wind: hour => (hour >= 14 ? 60 : 20) });
        const live = { sunKind: 'sun', windKmh: 34.4, feelsLike: 12.2, windFrom: 200, windSource: 'type' };
        const now = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live });
        assert.equal(now.readout.windKmh, 34);
        assert.equal(now.readout.windWord, 'Windy');
        assert.equal(now.readout.feelsLike, 12);
        assert.equal(now.verdict.headline, 'Sunny but windy');
        assert.equal(now.verdict.feelsSentence, 'Feels 12°C with 34 km/h from the south.');
        const later = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live, selectedMinutes: 15 * 60 });
        assert.equal(later.readout.windKmh, 33);
        assert.equal(later.verdict.headline, 'Sunny but windy');
        assert.match(later.verdict.feelsSentence, /with 33 km\/h from the north\.$/);
    });

    it('marks hours that fall back from the measured shelter as estimates', () => {
        // The wind swings from north to south-west at 4pm; the shelter was measured for the northerly.
        const hourly = hourlyBlock({ direction: hour => (hour >= 16 ? 230 : 350) });
        const entry = { wind_shelter_score: 0.1, weather_computed_at: at(10, 50).toISOString() };
        const rows = rowsFor(hourly, measuredWindOptions(entry, 350, at(11)));
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rows, live: { sunKind: 'sun', windKmh: 20, feelsLike: 16, windFrom: 350, windSource: 'measured' } });
        assert.equal(lane(model, 12).estimated, false);
        assert.equal(lane(model, 12).windKmh, 20);
        assert.equal(lane(model, 16).estimated, true);
        assert.equal(lane(model, 16).windKmh, 11);
        const later = outsideToday({ forecast: forecastAt(11, hourly), windRows: rows, live: { windSource: 'measured' }, selectedMinutes: 17 * 60 });
        assert.equal(later.readout.estimated, true);
    });

    it('offers daylight slots from now to the end of the day, the first labelled Now', () => {
        const hourly = hourlyBlock({ wind: hour => (hour >= 13 ? 60 : 20) });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 14 * 60 });
        assert.deepEqual(model.slots.slice(0, 6).map(slot => [slot.label, slot.words, slot.good]), [
            ['Now', 'Sunny · Light wind', true], ['12pm', 'Sunny · Light wind', true], ['1pm', 'Sunny · Windy', false],
            ['2pm', 'Sunny · Windy', false], ['3pm', 'Sunny · Windy', false], ['4pm', 'Sunny · Windy', false],
        ]);
        assert.deepEqual(model.slots.slice(6).map(slot => [slot.label, slot.good]), [['5pm', false], ['6pm', false], ['7pm', false]]);
        const evening = outsideToday({ forecast: forecastAt(19, hourly), windRows: rowsFor(hourly) });
        assert.deepEqual(evening.slots.map(slot => slot.label), ['Now']);
        const night = outsideToday({ forecast: forecastAt(22, hourly), windRows: rowsFor(hourly) });
        assert.deepEqual(night.slots, []);
        assert.equal(night.verdict.headline, 'After dark, windy');
        assert.deepEqual(night.range, { start: 5, end: 22 });
    });

    it('says before sunrise in the early morning and widens the strip to include now', () => {
        const hourly = hourlyBlock();
        const model = outsideToday({ forecast: forecastAt(3, hourly), windRows: rowsFor(hourly) });
        assert.equal(model.verdict.state, 'dawn');
        assert.equal(model.verdict.headline, 'Before sunrise, light wind');
        assert.equal(model.verdict.sunSentence, 'Sun from 6am.');
        assert.equal(model.range.start, 3);
        assert.equal(model.marker, 0.5 / model.lanes.length);
    });

    it('does not call an hour sunny when its sky is not in the forecast', () => {
        // The forecast only starts at 2pm, so the morning's sky is unknown.
        const hourly = hourlyBlock({ from: 14 });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly) });
        assert.equal(lane(model, 11).sun, 'unknown');
        assert.equal(lane(model, 15).sun, 'sun');
        assert.equal(model.verdict, null);
        assert.equal(model.spoken, 'Now');
        // The card's own reading for this moment is enough for a verdict.
        const live = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { sunKind: 'sun', windKmh: 8, feelsLike: 19, windFrom: null } });
        assert.equal(live.verdict.headline, 'Sunny with a light wind');
        assert.equal(live.verdict.feelsSentence, 'Feels 19°C with 8 km/h of wind.');
    });

    it('keeps the sun strip when the wind is missing, without inventing a verdict', () => {
        const hourly = hourlyBlock();
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: [] });
        assert.equal(lane(model, 12).sun, 'sun');
        assert.equal(lane(model, 12).windKmh, null);
        assert.equal(lane(model, 12).windBand, null);
        assert.equal(model.verdict, null);
        assert.deepEqual(model.slots, []);
        assert.deepEqual(model.readout, { windWord: null, windKmh: null, feelsLike: null, rainChance: 5, estimated: false, windFrom: null, windPoint: null });
    });

    it('returns null without an hourly sky to draw', () => {
        const noHourly = deriveSunForecast({ hourly: null, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(11), sunrise: at(6, 2), sunset: at(20, 5) });
        assert.equal(outsideToday({ forecast: noHourly, windRows: [] }), null);
        for (const bad of [undefined, null, {}, { forecast: null }, { forecast: { hours: [], nowHour: 11, hasHourly: true } }]) assert.equal(outsideToday(bad), null);
    });

    it('follows the clock only with no selection', () => {
        const hourly = hourlyBlock();
        const rows = rowsFor(hourly);
        const forecast = forecastAt(21, hourly, 30);
        const live = outsideToday({ forecast, windRows: rows });
        const preview = outsideToday({ forecast, windRows: rows, selectedMinutes: 20 * 60 });
        assert.equal(live.isNow, true);
        assert.equal(live.selectedHour, 21);
        assert.equal(preview.isNow, false);
        assert.equal(preview.selectedHour, 20);

        const early = outsideToday({ forecast: forecastAt(3, hourly), windRows: rows, selectedMinutes: 360 });
        assert.equal(early.isNow, false);
        assert.equal(early.selectedHour, 6);
    });

    it('wraps the slider minutes and leaves its inputs untouched', () => {
        const hourly = hourlyBlock();
        const forecast = forecastAt(11, hourly);
        const rows = rowsFor(hourly);
        const before = JSON.stringify([forecast, rows]);
        assert.equal(outsideToday({ forecast, windRows: rows, selectedMinutes: 24 * 60 + 14 * 60 + 59 }).selectedHour, 14);
        assert.equal(outsideToday({ forecast, windRows: rows, selectedMinutes: 11 * 60 + 5 }).isNow, false);
        assert.equal(outsideToday({ forecast, windRows: rows, selectedMinutes: NaN }).isNow, true);
        assert.equal(JSON.stringify([forecast, rows]), before);
    });
});

describe('the hour states the scene draws', () => {
    const WINDOWS = [{ start: at(9, 15), end: at(13, 40) }, { start: at(15, 5), end: at(19, 26) }];
    const DAYS = {
        clear: hourlyBlock(),
        cloudy: hourlyBlock({ cloud: hour => (hour >= 11 && hour < 16 ? 70 : 10) }),
        rain: hourlyBlock({ rainChance: hour => (hour >= 12 && hour < 17 ? 90 : 5) }),
    };

    it('hourStates matches the verdict for every hour of a clear, a cloudy and a rain day', () => {
        for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
            const model = outsideToday({ forecast: forecastAt(5, hourly), shade: shadeByHour({ windows: WINDOWS, timeZone: TZ }),
                windRows: rowsFor(hourly), selectedMinutes: hour * 60 });
            if (model.verdict) assert.equal(model.hourStates[hour], model.verdict.state, `${name} ${hour}`);
        }
    });

    it("now follows the card's live reading, while the lane keeps the hour's average", () => {
        const model = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: rowsFor(hourlyBlock()), live: { sunKind: 'sun' },
            shade: shadeByHour({ windows: [{ start: at(12, 1), end: at(14, 30) }], timeZone: TZ }) });
        assert.equal(lane(model, 14).sun, 'part');
        assert.equal(model.hourStates[14], 'sun');
        assert.equal(model.verdict.state, 'sun');
    });

    it('a missing wind forecast leaves the verdict out but keeps the hour state', () => {
        const model = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: [], selectedMinutes: 15 * 60,
            shade: shadeByHour({ windows: WINDOWS, timeZone: TZ }) });
        assert.equal(model.verdict, null);
        assert.equal(model.hourStates[15], 'sun');
    });

    it('raining is only rain falling in the reading now', () => {
        const hourly = hourlyBlock({ rainChance: hour => (hour === 11 || hour === 13 ? 95 : 5) });
        const make = (live, pick = null) => outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live, selectedMinutes: pick });
        assert.equal(make({ sunKind: 'rain', rain: 'raining' }).raining, true);
        assert.equal(make({ sunKind: 'rain', rain: 'likely' }).raining, false);
        assert.equal(make(null).raining, false);
        assert.equal(make({ sunKind: 'rain', rain: 'raining' }, 13 * 60).raining, false);
    });

    it('the readout says where the wind comes from', () => {
        const hourly = hourlyBlock({ direction: hour => (hour === 15 ? 225 : 350) });
        const later = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 15 * 60 });
        assert.deepEqual([later.readout.windFrom, later.readout.windPoint], [225, 'SW']);
        const now = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), live: { windFrom: 90 } });
        assert.equal(now.readout.windPoint, 'E');
    });
});

describe('cardSunSentence', () => {
    const now = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: rowsFor(hourlyBlock()) });
    const later = outsideToday({ forecast: forecastAt(14, hourlyBlock()), windRows: rowsFor(hourlyBlock()), selectedMinutes: 16 * 60 });

    it("now keeps the card's own sun sentence and adds the feels line", () => {
        assert.equal(cardSunSentence(now, 'Direct sun here until 7:26pm.'), `Direct sun here until 7:26pm. ${now.verdict.feelsSentence}`);
    });

    it("without a title, a chosen hour says that hour's sun and feels lines", () => {
        assert.equal(cardSunSentence(later, 'ignored'), `${later.verdict.sunSentence} ${later.verdict.feelsSentence}`);
    });

    it("a chosen hour whose title names the time keeps only the feels line: the title's minute, not the sentence's whole hour", () => {
        assert.equal(later.verdict.sunSentence, 'Full sun until 8pm.');
        assert.equal(sceneTitle(later).text, 'In the sun until 8pm');
        assert.equal(cardSunSentence(later, 'ignored', sceneTitle(later)), later.verdict.feelsSentence);
        // Cloud now, sun from 5pm: the title says "sun from 5pm", so the sentence doesn't.
        const hourly = hourlyBlock({ cloud: hour => (hour >= 13 && hour < 15 ? 95 : 10), rainChance: hour => (hour >= 15 && hour < 17 ? 80 : 5) });
        const cloud = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 13 * 60 });
        assert.equal(sceneTitle(cloud).text, 'Cloudy · sun from 5pm');
        assert.equal(cardSunSentence(cloud, 'ignored', sceneTitle(cloud)), cloud.verdict.feelsSentence);
    });

    it("a chosen hour whose title names no time keeps that hour's own sun line", () => {
        const hourly = hourlyBlock({ cloud: hour => (hour >= 13 && hour < 15 ? 95 : 10), rainChance: hour => (hour >= 15 && hour < 17 ? 80 : 5) });
        const rain = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly), selectedMinutes: 15 * 60 });
        assert.equal(sceneTitle(rain).text, 'Rain likely');
        assert.equal(cardSunSentence(rain, 'ignored', sceneTitle(rain)), `Sun from 5pm. ${rain.verdict.feelsSentence}`);
    });

    it("before sunrise the title's sunrise stands in for the hour's sun line", () => {
        const dawn = outsideToday({ forecast: forecastAt(3, hourlyBlock()), windRows: rowsFor(hourlyBlock()), selectedMinutes: 5 * 60 });
        assert.equal(dawn.verdict.state, 'dawn');
        assert.equal(sceneTitle(dawn).text, 'Before sunrise · sunrise 6:02am');
        assert.equal(cardSunSentence(dawn, 'ignored', sceneTitle(dawn)), dawn.verdict.feelsSentence);
    });

    it('without a day model it is the sentence for now', () => {
        assert.equal(cardSunSentence(null, 'Sunny now.'), 'Sunny now.');
    });

    it('says when the forecast does not cover the chosen hour', () => {
        assert.equal(cardSunSentence({ ...later, verdict: null }, 'ignored'), 'The forecast does not cover this hour yet.');
    });
});

describe('venueDayWind', () => {
    const weatherFor = hourly => ({ main: { temp: 20, humidity: 50 }, wind: { speed: 20 / 3.6, deg: 350 }, windGusts: 30, hourly, utcOffsetSeconds: OFFSET });

    it('carries now’s gust at the venue and the wind warning', () => {
        const day = venueDayWind({ weather: weatherFor(hourlyBlock()), venue: VENUE, dayKey: DAY, timeZone: TZ });
        const gustMs = day.exposure.effectiveGustMs;
        assert.equal(day.gustKmh, gustMs > 0 ? Math.round(gustMs * 3.6) : null);
        assert.ok(['green', 'yellow', 'orange', 'red'].includes(day.warning.level));
        assert.equal(typeof day.warning.advice, 'string');
        const still = venueDayWind({ weather: { ...weatherFor(hourlyBlock()), windGusts: null }, venue: VENUE, dayKey: DAY, timeZone: TZ });
        assert.equal(still.gustKmh, null);
    });

    it('gives the venue one wind row for each hour of its local day', () => {
        const day = venueDayWind({ weather: weatherFor(hourlyBlock()), venue: VENUE, dayKey: DAY, timeZone: TZ });
        assert.deepEqual(day.rows.map(row => row.hour), Array.from({ length: 24 }, (_, hour) => hour));
        assert.equal(day.openAirKmh, 20);
        assert.equal(day.direction, 350);
        assert.equal(day.factor.source, 'type');
        // The same rows the card tests build by hand.
        assert.deepEqual(day.rows.map(row => row.wind), rowsFor(hourlyBlock()).map(row => row.wind));
    });

    it('uses a fresh measured shelter and keeps only today when the forecast starts late', () => {
        const entry = { wind_shelter_score: 0.1, weather_computed_at: new Date(Date.now() - 600000).toISOString() };
        const day = venueDayWind({ weather: weatherFor(hourlyBlock({ from: 14 })), venue: VENUE, microclimate: entry, dayKey: DAY, timeZone: TZ });
        assert.equal(day.factor.source, 'measured');
        assert.deepEqual(day.rows.map(row => row.hour), [14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    });

    it('returns null without an hourly forecast, a temperature, a day or a real time zone', () => {
        const weather = weatherFor(hourlyBlock());
        for (const input of [undefined, {}, { weather: null, venue: VENUE, dayKey: DAY }, { weather: { ...weather, hourly: null }, venue: VENUE, dayKey: DAY },
            { weather: { ...weather, main: {} }, venue: VENUE, dayKey: DAY }, { weather, venue: VENUE, dayKey: null }, { weather, venue: VENUE, dayKey: DAY, timeZone: 'Not/AZone' }]) {
            assert.equal(venueDayWind(input), null);
        }
    });

    it('keeps the sky when sustained wind is absent from the current and hourly data', () => {
        const hourly = hourlyBlock({ wind: () => null });
        const weather = { ...weatherFor(hourly), wind: { speed: null } };
        const day = venueDayWind({ weather, venue: VENUE, dayKey: DAY, timeZone: TZ });
        assert.equal(day.openAirKmh, null);
        assert.equal(day.exposure.effectiveWindMs, null);
        assert.ok(day.rows.every(row => row.wind === null));
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: day.rows });
        assert.equal(lane(model, 11).sun, 'sun');
        assert.equal(lane(model, 11).windKmh, null);
        assert.equal(model.verdict, null);
        assert.deepEqual(model.slots, []);
    });
});

describe('miniStrip', () => {
    it('draws the row’s day as two banded backgrounds with the chosen hour marked', () => {
        const hourly = hourlyBlock({ cloud: hour => (hour === 13 ? 95 : 10), wind: hour => (hour >= 14 ? 60 : 20) });
        const model = outsideToday({ forecast: forecastAt(11, hourly), windRows: rowsFor(hourly) });
        const strip = miniStrip(model);
        assert.equal(strip.marker, model.marker);
        // 16 hours, one band each: night, sun, a cloudy 1pm, night.
        assert.equal(strip.sun.match(/#[0-9a-f]{6}/g).length, 16);
        assert.match(strip.sun, /^linear-gradient\(to right, #334155 0\.00% 6\.25%, #f59e0b 6\.25% 12\.50%/);
        assert.ok(strip.sun.includes('#cbd5e1 50.00% 56.25%'));
        assert.ok(strip.sun.endsWith('#334155 93.75% 100.00%)'));
        // Light wind until 2pm, then windy.
        assert.ok(strip.wind.includes('#cbd5e1 0.00% 6.25%'));
        assert.ok(strip.wind.includes('#475569 56.25% 62.50%'));
    });

    it('leaves the wind out when there is none, and returns null without lanes', () => {
        const hourly = hourlyBlock();
        assert.equal(miniStrip(outsideToday({ forecast: forecastAt(11, hourly), windRows: [] })).wind, null);
        for (const bad of [null, undefined, {}, { lanes: [] }]) assert.equal(miniStrip(bad), null);
    });
});

it('classifies the current reading and hourly apparent heat without changing chart facts', () => {
    const hourly = hourlyBlock({ wind: () => 8 });
    const temperatures = new Map([[11, 22], [12, 33.9], [13, 34], [14, 39], [15, null]]);
    const rows = rowsFor(hourly).map(row => temperatures.has(row.hour)
        ? { ...row, comfort: row.hour === 12 ? { level: 'hot' } : null, feelsLike: row.hour === 12 ? 34 : temperatures.get(row.hour) } : row);
    const forecast = forecastAt(11, hourly);
    const input = { forecast, windRows: rows, live: { feelsLike: 37, windKmh: 7 } };
    const live = outsideToday(input);
    const picked = outsideToday({ ...input, selectedMinutes: 14 * 60 });
    assert.deepEqual(live.extremeHeatHours, [11, 13, 14]);
    assert.deepEqual(picked.extremeHeatHours, live.extremeHeatHours);
    assert.equal(live.readout.feelsLike, 37);
    assert.equal(picked.readout.feelsLike, 39);
    assert.equal(lane(picked, 14).sky, 'sun');
    assert.equal(lane(picked, 14).windKmh, lane(live, 14).windKmh);
});
