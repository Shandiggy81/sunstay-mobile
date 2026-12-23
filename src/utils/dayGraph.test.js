import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dayModelSun, forecastSpans, windRibbon } from './dayGraph.js';
import { layoutSunWindows } from './sunWindowsGraph.js';
import { WIND_BANDS } from './weatherScales.js';

const TZ = 'Australia/Melbourne';
const DAY = '2026-11-12';
const at = (hour, minute = 0) => +new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const hours = kindAt => ({ hours: Array.from({ length: 24 }, (_, hour) => ({ hour, kind: kindAt(hour) })) });
const lanes = (start, end, windBandAt = () => 1) => Array.from({ length: end - start + 1 }, (_, i) => ({ hour: start + i, share: 1, windBand: windBandAt(start + i) }));
const model = (over = {}) => ({
    range: { start: 6, end: 20 }, lanes: lanes(6, 20), selectedHour: 11, nowHour: 11, isNow: true, timeLabel: '11am',
    sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60, shadeSource: 'windows', ...over,
});

describe('forecastSpans', () => {
    it('joins cloudy and rainy hours into spans and leaves clear, unknown and night hours out', () => {
        const kinds = { 9: 'sun', 10: 'cloud', 11: 'cloud', 12: 'rain', 13: null, 14: 'cloud', 21: 'night' };
        assert.deepEqual(forecastSpans(hours(hour => kinds[hour] ?? 'day'), { dayKey: DAY, timeZone: TZ }), [
            { start: at(10), end: at(12), kind: 'cloud' }, { start: at(12), end: at(13), kind: 'rain' }, { start: at(14), end: at(15), kind: 'cloud' },
        ]);
    });

    it('ends the last hour at the next local midnight, and is empty without a forecast or day', () => {
        const [span] = forecastSpans(hours(hour => (hour === 23 ? 'rain' : 'night')), { dayKey: DAY, timeZone: TZ });
        assert.equal(span.end - span.start, 3600_000);
        for (const bad of [null, {}, { hours: null }]) assert.deepEqual(forecastSpans(bad, { dayKey: DAY }), []);
        assert.deepEqual(forecastSpans(hours(() => 'rain'), {}), []);
    });

    it('keeps to real time across the daylight-saving change', () => {
        // 4 October 2026: clocks go from 2am to 3am, so a local 1am to 4am is two hours long.
        const [span, ...rest] = forecastSpans(hours(hour => (hour >= 1 && hour < 4 ? 'cloud' : 'sun')), { dayKey: '2026-10-04', timeZone: TZ });
        assert.equal(rest.length, 0);
        assert.equal((span.end - span.start) / 3600_000, 2);
    });
});

describe('dayModelSun', () => {
    const windows = [{ start: at(9, 15), end: at(13, 40) }, { start: at(15, 5), end: at(19, 26) }];

    it('gives the graph the card’s own windows on the wind chart’s hours', () => {
        const sun = dayModelSun(model(), { dayKey: DAY, timeZone: TZ, windows, now: at(11, 20) });
        assert.deepEqual([sun.axisStart, sun.axisEnd], [at(6), at(21)]);
        assert.deepEqual(sun.windows.map(({ start, end }) => [Math.round(start / 60_000), Math.round(end / 60_000)]),
            windows.map(({ start, end }) => [start / 60_000, end / 60_000]));
        assert.deepEqual([sun.now, sun.markerLabel], [at(11, 20), 'Now']);
        const layout = layoutSunWindows(sun);
        assert.equal(layout.windowCount, 2);
        assert.ok(layout.gaps.some(gap => gap.kind === 'shade'));
    });

    it('puts the marker mid-hour for a chosen hour, with its name', () => {
        const sun = dayModelSun(model({ isNow: false, selectedHour: 16, timeLabel: '4pm' }), { dayKey: DAY, timeZone: TZ, windows, now: at(11) });
        assert.deepEqual([sun.now, sun.markerLabel], [at(16, 30), '4pm']);
    });

    it('is null without a model, its hours or a day', () => {
        for (const bad of [null, undefined, {}, { lanes: [] }]) assert.equal(dayModelSun(bad, { dayKey: DAY }), null);
        assert.equal(dayModelSun(model(), {}), null);
    });
});

describe('windRibbon', () => {
    it('joins hours in the same wind word, in the wind map’s colours', () => {
        const ribbon = windRibbon({ lanes: lanes(6, 9, hour => (hour < 8 ? 0 : 3)) });
        assert.deepEqual(ribbon, [
            { left: 0, width: 50, band: 0, colour: WIND_BANDS[0].day }, { left: 50, width: 50, band: 3, colour: WIND_BANDS[3].day },
        ]);
    });

    it('leaves gaps for hours without a wind forecast, and is null with none at all', () => {
        assert.deepEqual(windRibbon({ lanes: lanes(6, 9, hour => (hour === 7 ? null : 1)) }).map(run => [run.left, run.width]), [[0, 25], [50, 50]]);
        assert.equal(windRibbon({ lanes: lanes(6, 9, () => null) }), null);
        for (const bad of [null, {}, { lanes: [] }]) assert.equal(windRibbon(bad), null);
    });
});
