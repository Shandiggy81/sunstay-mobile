import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { laneAxis, sunLane } from './sunLane.js';

// Melbourne daylight time (UTC+11) on 19 Oct 2026: sunrise 6:31am, sunset 7:41pm.
const at = (hour, minute = 0) => new Date(`2026-10-19T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const SUNRISE = at(6, 31);
const SUNSET = at(19, 41);
const TZ = 'Australia/Melbourne';
// 6am to 9pm: 15 hours, so one hour is 6.67% of the lane.
const pct = (hour, minute = 0) => Math.round(((hour + minute / 60 - 6) / 15) * 100 * 100) / 100;

describe('laneAxis', () => {
    it('runs from the hour before the first daylight hour to the hour after the last, like the venue card hill', () => {
        assert.deepEqual(laneAxis(6 + 31 / 60, 19 + 41 / 60), { start: 6, end: 21 });
        // A 6am sunrise makes 6am a daylight hour, so the lane starts at 5am.
        assert.deepEqual(laneAxis(6, 20.5), { start: 5, end: 21 });
        assert.deepEqual(laneAxis(5 + 55 / 60, 20 + 40 / 60), { start: 5, end: 22 });
    });

    it('falls back to 6am to 9pm without sun times, and widens to hold now', () => {
        assert.deepEqual(laneAxis(null, null), { start: 6, end: 21 });
        assert.deepEqual(laneAxis(20, 6), { start: 6, end: 21 });
        assert.deepEqual(laneAxis(6.6, 19.7, 22.25), { start: 6, end: 23 });
        assert.deepEqual(laneAxis(6.6, 19.7, 3.5), { start: 3, end: 21 });
    });
});

describe('sunLane', () => {
    it('draws each window as gold on the day, with night either side and labels every three hours', () => {
        const lane = sunLane({ windows: [{ start: at(9, 52), end: at(17, 19) }, { start: at(18, 34), end: at(19, 11) }], sunrise: SUNRISE, sunset: SUNSET, timeZone: TZ });
        assert.deepEqual(lane.axis, { start: 6, end: 21 });
        assert.deepEqual(lane.segments, [
            { left: pct(9, 52), width: Math.round((pct(17, 19) - pct(9, 52)) * 100) / 100, tone: 'sun' },
            { left: pct(18, 34), width: Math.round((pct(19, 11) - pct(18, 34)) * 100) / 100, tone: 'sun' },
        ]);
        assert.deepEqual(lane.nights, [{ left: 0, width: pct(6, 31) }, { left: pct(19, 41), width: Math.round((100 - pct(19, 41)) * 100) / 100 }]);
        assert.deepEqual(lane.ticks.map(tick => [tick.label, tick.left]), [['6am', 0], ['9am', 20], ['12pm', 40], ['3pm', 60], ['6pm', 80], ['9pm', 100]]);
        assert.equal(lane.now, null);
    });

    it('turns the sun pale when the weather hides it, and marks now', () => {
        const lane = sunLane({ windows: [{ start: at(8, 35), end: at(13, 48) }], sunrise: SUNRISE, sunset: SUNSET, now: at(11), timeZone: TZ, pale: true });
        assert.deepEqual(lane.segments.map(segment => segment.tone), ['clear-sky']);
        assert.deepEqual(lane.now, { left: pct(11) });
    });

    it('keeps a shared axis, clips to it, runs a window to midnight, and skips broken windows', () => {
        const axis = { start: 6, end: 21 };
        const lane = sunLane({
            windows: [{ start: at(5), end: at(7) }, { start: at(20), end: new Date('2026-10-20T00:00:00+11:00') }, { start: 'x', end: at(9) }, null],
            sunrise: SUNRISE, sunset: SUNSET, timeZone: TZ, axis,
        });
        assert.deepEqual(lane.axis, axis);
        assert.deepEqual(lane.segments.map(segment => [segment.left, segment.width]), [[0, pct(7)], [pct(20), Math.round((100 - pct(20)) * 100) / 100]]);
    });

    it('draws an empty lane for a side with no direct sun', () => {
        const lane = sunLane({ windows: [], sunrise: SUNRISE, sunset: SUNSET, timeZone: TZ });
        assert.deepEqual(lane.segments, []);
        assert.equal(lane.nights.length, 2);
    });
});
