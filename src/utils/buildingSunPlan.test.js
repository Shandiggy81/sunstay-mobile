import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingSunAt, buildingSunTime, compassPointAt, reportBuildingSunDay, stayBuildingSunDay } from './buildingSunPlan.js';
import { buildStaySunReport, stayRoomTypesDisplay } from './stayRoomTypes.js';
import { sideRows } from './sunReportLayout.js';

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
