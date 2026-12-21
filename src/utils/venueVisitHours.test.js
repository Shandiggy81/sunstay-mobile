import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestForMoment } from './bestForMoment.js';
import { cardSunWindows } from './sunWindowsCard.js';
import { venueVisitHours, visitSunDay } from './venueVisitHours.js';
import { goodTimes } from './windToday.js';

const ESPY = { id: 'dv-21' };
const zone = 'Australia/Melbourne';
const local = (day, time) => new Date(day + 'T' + time + ':00+11:00');
const thursday = '2026-12-17';
const model = {
    nowHour: 10, isNow: true, selectedHour: 10,
    slots: [10, 11, 12, 13, 14, 15, 16, 17].map(hour => ({ hour, good: true })),
};
const chart = { columns: model.slots.map(({ hour }) => ({ hour, kmh: 4, night: false })) };

test('Espy Thursday at 10:55 still shows the weather but only recommends noon or later', () => {
    const now = local(thursday, '10:55');
    const hours = venueVisitHours(ESPY, now);
    assert.deepEqual(hours.windows, [{ start: 720, end: 1380 }]);
    assert.equal(goodTimes(model, chart).best.range, 'Now – 6pm');
    const advice = goodTimes(model, chart, hours);
    assert.equal(advice.best.range, '12pm – 6pm');
    assert.deepEqual(advice.pills.map(pill => pill.hour), [12, 13, 14, 15, 16, 17]);
    assert.equal(goodTimes(model, chart, venueVisitHours(ESPY, local(thursday, '12:00'))).best.range, 'Now – 6pm');
});

test('Christmas keeps the published opening note without inventing a closing time', () => {
    const hours = venueVisitHours(ESPY, local('2026-12-25', '10:45'));
    assert.equal(hours.note, 'Christmas Day: 11am until late.');
    assert.equal(hours.unknownClose, true);
    assert.deepEqual(hours.windows, []);
    assert.equal(goodTimes(model, chart, hours).best, null);
});

test('New Year’s Eve clips to the minute and carries its closing time into the next day', () => {
    const hours = venueVisitHours(ESPY, local('2026-12-31', '11:15'));
    assert.equal(goodTimes({ ...model, nowHour: 11 }, chart, hours).best.range, '11:30am – 6pm');
    const overnight = venueVisitHours(ESPY, local('2027-01-01', '01:00'));
    assert.deepEqual(overnight.windows[0], { start: 0, end: 180 });
    assert.equal(overnight.windows[1].start, 720);
});

test('morning sun stays on the original chart but is not morning-coffee advice', () => {
    const now = local(thursday, '07:00');
    const daily = {
        date: thursday, timeZone: zone,
        windows: [{ start: local(thursday, '07:00'), end: local(thursday, '10:00') }],
        totalMinutes: 180,
    };
    assert.equal(bestForMoment(cardSunWindows(daily)).text, 'Best for morning coffee');
    assert.equal(bestForMoment(cardSunWindows(visitSunDay(daily, venueVisitHours(ESPY, now), now))), null);
    assert.equal(daily.totalMinutes, 180);
    assert.equal(visitSunDay(daily, venueVisitHours({ id: 'other' }, now), now), daily);
});

test('heat splits visit suggestions without removing sun from the chart', () => {
    const now = local(thursday, '10:55');
    const daily = {
        date: thursday, timeZone: zone,
        windows: [{ start: local(thursday, '10:00'), end: local(thursday, '17:45') }],
        totalMinutes: 465,
    };
    const times = day => day.windows.map(({ start, end }) => [start.toISOString(), end.toISOString()]);
    const isoWindow = (start, end) => [local(thursday, start).toISOString(), local(thursday, end).toISOString()];
    assert.deepEqual(times(visitSunDay(daily, venueVisitHours(ESPY, now), now, [14, 15])),
        [isoWindow('12:00', '14:00'), isoWindow('16:00', '17:45')]);
    assert.deepEqual(times(daily), [isoWindow('10:00', '17:45')]);
});

test('heat leaves the whole day for a venue without visit hours, so its Best for holds', () => {
    const now = local(thursday, '12:00');
    const daily = {
        date: thursday, timeZone: zone,
        windows: [{ start: local(thursday, '07:00'), end: local(thursday, '11:00') },
            { start: local(thursday, '16:00'), end: local(thursday, '18:00') }],
        totalMinutes: 360,
    };
    const other = venueVisitHours({ id: 'other' }, now);
    // A hot afternoon, or one hot hour after sunset, changes nothing on a cooler day's terms.
    for (const heat of [[], [16, 17], [21]]) assert.equal(visitSunDay(daily, other, now, heat), daily);
});
