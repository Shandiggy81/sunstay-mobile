import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingSunAt, buildingSunTime, buildingSunView, compassPointAt, reportBuildingSunDay, stayBuildingSunDay } from './buildingSunPlan.js';
import { skyNow } from './skyNow.js';
import { buildStaySunReport, stayRoomTypesDisplay } from './stayRoomTypes.js';
import { sideRows } from './sunReportLayout.js';
import { venueSunForecast } from './venueSun.js';

const venue = {
    typeCategory: 'Hotel', lat: -37.81, lng: 144.96, timeZone: 'Australia/Melbourne',
    roomTypes: [{ id: 'east', orientation: 'E' }, { id: 'west', orientation: 'W' }, { id: 'unknown' },
        { id: 'invalid-overhang', orientation: 'N', overhang: 'unknown' }],
};
const now = new Date('2026-10-19T00:00:00Z');
const date = '2027-07-15';
const cardDay = () => stayBuildingSunDay({ venue, rooms: venue.roomTypes, date, display: stayRoomTypesDisplay(venue) });

test('the stay view and report use the same estimated windows on the selected date', () => {
    const card = cardDay();
    const report = buildStaySunReport(venue, { date, now });
    const print = reportBuildingSunDay(venue, report, sideRows(report.rooms, { timeZone: report.timeZone }));
    const cardTime = buildingSunTime(card, now);
    const view = buildingSunAt(card, cardTime, now, 14);
    const reportView = buildingSunAt(print, buildingSunTime(print, now), now, 14);
    assert.equal(cardTime.live, false);
    assert.equal(view.when, '2pm');
    assert.equal(view.arc.forward, false);
    assert.equal(view.sun.bearing, reportView.sun.bearing);
    assert.equal(view.rotation, reportView.rotation);
    for (const side of view.sides) {
        const other = reportView.sides.find(result => result.id === side.id);
        assert.deepEqual([side.totalMinutes, side.window, side.lit], [other.totalMinutes, other.window, other.lit]);
    }
    assert.equal(view.sides.find(side => side.id === 'east').lit, false);
    assert.equal(view.sides.find(side => side.id === 'west').lit, true);
    assert.equal(view.sides.find(side => side.id === 'unknown').status, 'Sun estimate unavailable');
    assert.equal(view.sides.find(side => side.id === 'invalid-overhang').status, 'Sun estimate unavailable');
});

test('unknown geometry produces no diagram and a selected night hour does not light a wall', () => {
    const card = cardDay();
    const time = buildingSunTime(card, now);
    assert.equal(buildingSunAt({ ...card, lat: NaN }, time, now, 14), null);
    assert.equal(buildingSunAt({ ...card, sides: [card.sides.at(-1)] }, time, now, 14), null);
    const dark = buildingSunAt(card, time, now, 21);
    assert.equal(dark.sun, null);
    assert.equal(dark.title, 'The sun is down');
    assert.equal(dark.sides.some(side => side.lit), false);
});

test('cardinal bearings put north at the top of the building drawing', () => {
    assert.deepEqual(compassPointAt(0, 50), { x: 0, y: -50 });
    assert.deepEqual(compassPointAt(90, 50), { x: 50, y: 0 });
    assert.deepEqual(compassPointAt(180, 50), { x: 0, y: 50 });
});

// ── One view for the picture, the sides and the headline ──

// Melbourne daylight time, 18 Dec 2026: UTC+11, sun up 5:54am to 8:41pm.
const TODAY = '2026-12-18';
const today = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 18, hour - 11, minute));
const stay = {
    typeCategory: 'Hotel', lat: -37.81, lng: 144.96, timeZone: 'Australia/Melbourne',
    roomTypes: [{ id: 'east', orientation: 'E' }, { id: 'north', orientation: 'N' }, { id: 'west', orientation: 'W' }],
};
const dayOn = on => stayBuildingSunDay({ venue: stay, rooms: stay.roomTypes, date: on, display: stayRoomTypesDisplay(stay) });
const SKY = {
    sun: { cloud_cover: 10, precipitation_probability: 5, precipitation: 0, weather_code: 1 },
    cloud: { cloud_cover: 95, precipitation_probability: 10, precipitation: 0, weather_code: 3 },
    rain: { cloud_cover: 97, precipitation_probability: 95, precipitation: 1.1, weather_code: 61 },
};

/** What the card hands over at `now`: its forecast, and the sky in it. `skyAt(hour)` is null for an hour with no forecast. */
function weatherAt(now, skyAt = () => 'sun') {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    const hourly = {
        time: hours.map(hour => `${TODAY}T${String(hour).padStart(2, '0')}:00`),
        ...Object.fromEntries(Object.keys(SKY.sun).map(key => [key, hours.map(hour => SKY[skyAt(hour)]?.[key] ?? null)])),
    };
    const forecast = venueSunForecast({ venue: stay, now, weather: { utcOffsetSeconds: 11 * 3600, hourly } });
    return { now, forecast, sky: skyNow(forecast) };
}

test('today on the card: now is the reading, and another hour is its forecast', () => {
    const weather = weatherAt(today(12, 20), hour => (hour < 17 ? 'sun' : 'cloud'));
    const now = buildingSunView({ day: dayOn(TODAY), ...weather });
    assert.deepEqual([now.observed, now.hour, now.kind, now.pale, now.view.when], [true, 12, 'sun', false, 'Now']);
    assert.match(now.view.title, /^Sun on the .*north side$/);
    const later = buildingSunView({ day: dayOn(TODAY), ...weather, picked: 16 });
    assert.deepEqual([later.observed, later.hour, later.kind, later.pale, later.view.when], [false, 16, 'sun', false, '4pm']);
    assert.match(later.view.title, /^Sun on the .*west side$/);
    // Cloud hides it: the walls the sun would reach are drawn pale, and called clear-sky sun.
    const cloudy = buildingSunView({ day: dayOn(TODAY), ...weather, picked: 17 });
    assert.deepEqual([cloudy.kind, cloudy.pale], ['cloud', true]);
    assert.match(cloudy.view.title, /^Clear-sky sun on the /);
});

test('an hour with no forecast is pale too', () => {
    const weather = weatherAt(today(12), hour => (hour < 15 ? 'sun' : null));
    const { kind, pale, view } = buildingSunView({ day: dayOn(TODAY), ...weather, picked: 16 });
    assert.deepEqual([kind, pale], ['day', true]);
    assert.match(view.title, /^Clear-sky sun on the /);
});

test('the report has no weather, so its sun is clear-sky sun', () => {
    const { observed, kind, pale, view } = buildingSunView({ day: dayOn(TODAY), now: today(12) });
    assert.deepEqual([observed, kind, pale], [true, null, false]);
    assert.match(view.title, /^Clear-sky sun on the /);
});

test('another date takes nothing from today’s weather', () => {
    const { time, observed, kind, pale, view } = buildingSunView({ day: dayOn(date), ...weatherAt(today(12), () => 'rain') });
    assert.deepEqual([time.live, observed, kind, pale, view.when], [false, false, null, false, '12pm']);
    assert.match(view.title, /^Clear-sky sun on the /);
});

test('an hour the slider doesn’t reach is its nearest one', () => {
    const range = { start: 6, end: 20 };
    const pick = picked => buildingSunView({ day: dayOn(TODAY), ...weatherAt(today(12)), range, picked }).hour;
    assert.deepEqual([pick(2), pick(6), pick(23)], [6, 6, 20]);
});

test('on the card, an hour that is mostly after dark is night, like the rest of the card', () => {
    // 12 November 2026: it sets at 8:05pm, so 8pm is nearly all dark although the sun is still up at 8 sharp.
    const november = stayBuildingSunDay({ venue: stay, rooms: stay.roomTypes, date: '2026-11-12', display: stayRoomTypesDisplay(stay) });
    const at = new Date('2026-11-12T12:00:00+11:00');
    const forecast = venueSunForecast({ venue: stay, now: at, weather: null });
    const card = picked => buildingSunView({ day: november, now: at, picked, forecast, sky: skyNow(forecast) }).view;
    assert.equal(card(20).sun, null);
    assert.equal(card(20).sides.some(side => side.lit), false);
    assert.ok(card(19).sun);
    // The report has nothing else on it to agree with: it keeps the sun it has at 8 sharp.
    assert.ok(buildingSunView({ day: november, now: at, picked: 20 }).view.sun);
});

test('without a date or a side there is nothing to draw', () => {
    assert.equal(buildingSunView({ day: { ...dayOn(TODAY), date: null }, now: today(12) }).view, null);
    assert.equal(buildingSunView({ day: { ...dayOn(TODAY), sides: [] }, now: today(12) }).view, null);
    assert.equal(buildingSunView({ day: null, now: today(12) }).view, null);
});
