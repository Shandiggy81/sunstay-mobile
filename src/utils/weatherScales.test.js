import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWind } from './headerWeatherSummary.js';
import { RAIN_BANDS, RAIN_STOPS, WIND_BANDS, WIND_RANGE, WIND_STOPS, rainOutlook, windScalePosition } from './weatherScales.js';

/** The colour a scale gives a value: the last stop at or below it. */
const colourAt = (stops, value) => { let colour = null; for (let i = 0; i < stops.length; i += 2) if (stops[i] <= value) colour = stops[i + 1]; return colour; };

test('rain bands meet with no gap, and climb in order on the map', () => {
    RAIN_BANDS.slice(1).forEach((band, i) => assert.equal(band.from, RAIN_BANDS[i].to));
    for (let i = 2; i < RAIN_STOPS.length; i += 2) assert.ok(RAIN_STOPS[i] > RAIN_STOPS[i - 2], `stop ${i}`);
    for (const { from, to, paint } of RAIN_BANDS) {
        assert.equal(colourAt(RAIN_STOPS, from), paint[0]);
        assert.equal(colourAt(RAIN_STOPS, to === 87 ? to : to - 0.001), paint[1]);
    }
    for (const dbz of [0, 5, 9.9]) assert.equal(colourAt(RAIN_STOPS, dbz), 'rgba(0,0,0,0)', 'the faintest echoes stay clear');
});

test('the rates in the rain key follow from the reflectivity', () => {
    const rate = dbz => (10 ** (dbz / 10) / 200) ** (5 / 8);
    assert.deepEqual([30, 40, 50].map(dbz => Math.round(rate(dbz))), [3, 12, 49]);
});

test("wind colours change exactly where the header's words do", () => {
    const words = { calm: 'Calm', light: 'Light breeze', breezy: 'Breezy', windy: 'Windy', strong: 'Very windy' };
    for (const { key, from, to, day, night } of WIND_BANDS) for (const kmh of [from, (from + to) / 2]) {
        assert.equal(describeWind(kmh), words[key]);
        assert.equal(colourAt(WIND_STOPS.day, kmh / 3.6), day);
        assert.equal(colourAt(WIND_STOPS.night, kmh / 3.6), night);
    }
});

test("wind colours span the data's full range, which the library measures every speed against", () => {
    for (const stops of Object.values(WIND_STOPS)) assert.deepEqual([stops[0], stops.at(-2)], [WIND_RANGE.min, WIND_RANGE.max]);
});

test('the marker follows the speed along the key', () => {
    assert.deepEqual([0, 6, 13, 20, 40].map(windScalePosition), [0, 0.2, 0.3, 0.4, 0.8]);
    assert.equal(windScalePosition(140), 1);
    for (const bad of [null, undefined, Number.NaN, -3]) assert.equal(windScalePosition(bad), null);
});

test('no forecast, no outlook', () => {
    for (const hours of [null, undefined, [], [{ label: 'Now', isNow: true, rainChance: null }]]) assert.equal(rainOutlook(hours), null);
});
