import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    TOD_DAY_START_MIN,
    TOD_DAY_END_MIN,
    TOD_SLIDER_STEP_MIN,
    describeSliderTime,
    localTimeToSliderMinutes,
    melbourneMinutesNow,
    skyMinutes,
} from './todMinutes.js';
import { MELBOURNE_CBD, isNightAt, venueSunForecast } from './venueSun.js';

describe('localTimeToSliderMinutes', () => {
    it('maps Australia/Melbourne wall-clock hours onto minutes-from-midnight', () => {
        // 00:35 UTC = 10:35 AEST.
        const date = new Date('2026-09-17T00:35:00Z');
        assert.equal(localTimeToSliderMinutes(date), 10 * 60 + 35);
    });

    it('does not use UTC hour when Melbourne is already in the afternoon', () => {
        // 03:00 UTC = 13:00 AEST. UTC hour 3 must not win.
        const afternoon = new Date('2026-09-17T03:00:00Z');
        assert.equal(localTimeToSliderMinutes(afternoon), 13 * 60);
        assert.notEqual(localTimeToSliderMinutes(afternoon), 3 * 60);
    });

    it('snaps to the slider step', () => {
        const date = new Date('2026-09-17T03:02:00Z'); // 13:02 AEST
        assert.equal(localTimeToSliderMinutes(date) % TOD_SLIDER_STEP_MIN, 0);
        assert.equal(localTimeToSliderMinutes(date), 13 * 60);
    });

    it('clamps before the slider range to day start', () => {
        const date = new Date('2026-09-16T16:15:00Z'); // 02:15 AEST
        assert.equal(localTimeToSliderMinutes(date), TOD_DAY_START_MIN);
    });

    it('clamps after the slider range to day end', () => {
        const date = new Date('2026-09-17T12:40:00Z'); // 22:40 AEST
        assert.equal(localTimeToSliderMinutes(date), TOD_DAY_END_MIN);
    });

    it('follows AEDT so midday Melbourne is 12:00, not the UTC hour', () => {
        const noonAedt = new Date('2026-01-15T01:00:00Z'); // 12:00 AEDT
        assert.equal(localTimeToSliderMinutes(noonAedt), 12 * 60);
    });
});

describe('describeSliderTime', () => {
    it('says "Sun right now" in follow-clock mode', () => {
        assert.deepEqual(describeSliderTime(null, 10 * 60 + 17), { label: 'Sun right now', atNow: true });
    });

    it('says later or earlier today when the user has scrubbed away', () => {
        assert.deepEqual(describeSliderTime(15 * 60, 10 * 60), { label: 'Later today', atNow: false });
        assert.deepEqual(describeSliderTime(8 * 60, 10 * 60), { label: 'Earlier today', atNow: false });
    });

    it('names the night instead of implying a shady daytime', () => {
        assert.equal(describeSliderTime(null, 4 * 60).label, 'Before sunrise');
        assert.equal(describeSliderTime(null, 22 * 60).label, 'After 8 pm');
        assert.equal(describeSliderTime(12 * 60, 4 * 60).atNow, false);
        assert.deepEqual(describeSliderTime(TOD_DAY_END_MIN, 22 * 60), { label: 'Earlier today', atNow: false });
        assert.deepEqual(describeSliderTime(TOD_DAY_END_MIN, TOD_DAY_END_MIN), { label: 'Selected time', atNow: false });
        assert.deepEqual(describeSliderTime(TOD_DAY_START_MIN, 4 * 60), { label: 'Later today', atNow: false });
    });
});

describe('melbourneMinutesNow', () => {
    it('reads Melbourne wall-clock time without clamping to the slider', () => {
        // 2026-10-10T17:30Z is 04:30 AEDT on 11 Oct.
        assert.equal(melbourneMinutesNow(new Date('2026-10-10T17:30:00Z')), 4 * 60 + 30);
    });
});

describe('skyMinutes', () => {
    it('is the real time while the slider sits on Now, past either end of the slider', () => {
        assert.equal(skyMinutes(null, 21 * 60 + 34), 21 * 60 + 34);
        assert.equal(skyMinutes(null, 5 * 60 + 30), 5 * 60 + 30);
        assert.equal(skyMinutes(null, 10 * 60 + 17), 10 * 60 + 17);
    });

    it('is the chosen time once the slider has moved', () => {
        assert.equal(skyMinutes(15 * 60, 21 * 60 + 34), 15 * 60);
        assert.equal(skyMinutes(TOD_DAY_END_MIN, 21 * 60 + 34), TOD_DAY_END_MIN);
        assert.equal(skyMinutes(TOD_DAY_START_MIN, 5 * 60 + 30), TOD_DAY_START_MIN);
        assert.equal(skyMinutes(10 * 60 + 15, 10 * 60 + 17), 10 * 60 + 15);
        // 8 pm picked in the afternoon is a preview of 8 pm, not "Now".
        assert.equal(skyMinutes(TOD_DAY_END_MIN, 15 * 60), TOD_DAY_END_MIN);
    });

    it('is the real time before any time is published, as when the map has not loaded', () => {
        assert.equal(skyMinutes(null, 21 * 60 + 34), 21 * 60 + 34);
        assert.equal(skyMinutes(undefined, 10 * 60), 10 * 60);
    });

    it('calls a December evening night once the sun is down, though the slider stops at 8 pm', () => {
        // 18 Dec 2026 in Melbourne (AEDT, UTC+11): sunset is about 8:40 pm.
        const nightAt = (utc, picked = null) => {
            const now = new Date(utc);
            return isNightAt(venueSunForecast({ venue: MELBOURNE_CBD, weather: null, now }), skyMinutes(picked, melbourneMinutesNow(now)));
        };
        assert.equal(nightAt('2026-12-18T09:30:00Z'), false); // 8:30 pm
        assert.equal(nightAt('2026-12-18T09:50:00Z'), true);  // 8:50 pm
        assert.equal(nightAt('2026-12-18T10:34:00Z'), true);  // 9:34 pm
        assert.equal(nightAt('2026-12-18T10:34:00Z', TOD_DAY_END_MIN), false); // selected 8 pm
        assert.equal(nightAt('2026-12-17T18:30:00Z'), true);  // 5:30 am, before sunrise
        assert.equal(nightAt('2026-12-17T19:00:00Z'), false); // 6:00 am
    });
});
