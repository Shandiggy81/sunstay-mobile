import test from 'node:test';
import assert from 'node:assert/strict';
import {
    fastestWindKmh, layerIsOld, nextWeatherLayer, weatherLayerAfterMapLoss, weatherLayerSpec, weatherLayerStatus,
    windDensity, windOpacity, windSamplePoints, windSpeedFactor,
} from './weatherLayers.js';
import { RAIN_STOPS, WIND_STOPS } from './weatherScales.js';

const MINUTE = 60_000;
const wind = (more = {}) => weatherLayerSpec({ layer: 'wind', windKmh: 9, zoom: 10, pixelRatio: 2, ...more });

test('tapping a switch turns it on, off, or hands over', () => {
    assert.equal(nextWeatherLayer(null, 'wind'), 'wind');
    assert.equal(nextWeatherLayer('wind', 'wind'), null);
    assert.equal(nextWeatherLayer('rain', 'wind'), 'wind');
    assert.equal(nextWeatherLayer('wind', 'rain'), 'rain');
});

test('a lost map turns wind off and leaves rain on', () => {
    assert.equal(weatherLayerAfterMapLoss('wind'), null);
    assert.equal(weatherLayerAfterMapLoss('rain'), 'rain');
    assert.equal(weatherLayerAfterMapLoss(null), null);
});

test('streaks are full to zoom 11.5 and gone by 13', () => {
    assert.equal(windOpacity(9.98), 1);
    assert.equal(windOpacity(11.5), 1);
    assert.equal(windOpacity(12.25), 0.5);
    assert.equal(windOpacity(13), 0);
    assert.equal(windOpacity(15), 0);
    assert.equal(windOpacity(undefined), 1, 'before the map has reported a zoom');
});

test('density evens out the streaks across a zoom step', () => {
    assert.equal(windDensity(10), 16);
    assert.equal(windDensity(10.49), 16);
    assert.equal(windDensity(10.5), 32);
    assert.equal(windDensity(9.98), 32);
    assert.equal(windDensity(12), 16);
    assert.equal(windDensity(undefined), 32);
});

test('streaks only use grid sizes the library draws cleanly', () => {
    // The library keeps them in a grid twice the density wide. When that isn't a power of two, some
    // graphics chips read the wrong cells, which put dark red specks all over the map.
    for (let z = 900; z <= 1300; z++) {
        const width = 2 * windDensity(z / 100);
        assert.ok(Number.isInteger(Math.log2(width)), `zoom ${z / 100} asks for a grid ${width} wide`);
    }
});

test('speed holds once the fastest wind on screen passes 18 km/h', () => {
    assert.equal(windSpeedFactor(9, 2), 5);
    assert.equal(windSpeedFactor(18, 2), 5);
    assert.equal(windSpeedFactor(36, 2), 2.5);
    assert.equal(windSpeedFactor(45, 2), 2);
    assert.equal(windSpeedFactor(null, 2), 5, 'no reading: the everyday speed');
    // On 17 Dec 2026 the wind on screen ran to 29 km/h while the header said 16, and the fastest streaks broke into dots.
    assert.ok(Math.abs(29 * windSpeedFactor(29, 2) - 18 * 5) < 1e-9, 'the fastest streak keeps to the approved calm look');
});

const near = (a, b) => Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lon - b.lon) < 1e-9;

test('the wind data is read across the whole map on screen, edges included', () => {
    const points = windSamplePoints({ west: 144.9, south: -38, east: 145.1, north: -37.6 });
    assert.equal(points.length, 81);
    const corners = [{ lat: -38, lon: 144.9 }, { lat: -38, lon: 145.1 }, { lat: -37.6, lon: 144.9 }, { lat: -37.6, lon: 145.1 }];
    for (const corner of corners) assert.ok(points.some(p => near(p, corner)), JSON.stringify(corner));
    assert.ok(points.some(p => near(p, { lat: -37.8, lon: 145 })), 'the middle');
    for (const p of points) assert.ok(p.lat > -38.000001 && p.lat < -37.599999 && p.lon > 144.899999 && p.lon < 145.100001);
});

test("the fastest wind in the library's answers, in whole km/h rounded up", () => {
    const at = (value, nodata = false) => ({ 'conditions.wind_speed.particle': { value, angle: 3.6, nodata } });
    assert.equal(fastestWindKmh([at(4.56), at(7.94), at(5.92)]), 29, '7.94 m/s is 28.6 km/h');
    assert.equal(fastestWindKmh([at(5), at(30, true), {}, undefined, at(NaN)]), 18, 'gaps in the data are skipped');
    assert.equal(fastestWindKmh([{}, undefined, null, at(9, true)]), null, 'nothing to go on');
    assert.equal(fastestWindKmh([]), null);
});

test("a sharper screen doesn't run faster", () => {
    // The library multiplies the factor by half the screen's pixel ratio.
    for (const ratio of [1, 2, 3]) assert.ok(Math.abs(windSpeedFactor(9, ratio) * ratio / 2 - 5) < 1e-9, `at ${ratio}x`);
    assert.equal(windSpeedFactor(9, undefined), 5);
});

test('wind is moving streaks, or still arrows for reduced motion', () => {
    const streaks = wind(), arrows = wind({ still: true });
    assert.equal(streaks.id, 'wind-particles');
    assert.equal(streaks.options.paint.particle.density, 16);
    assert.equal(streaks.options.paint.particle.speedFactor, 5);
    assert.equal(streaks.live['particle.density'], 16);
    assert.equal(streaks.live['particle.speedFactor'], 5);
    assert.equal(arrows.id, 'wind-dir');
    assert.deepEqual(Object.keys(arrows.live).filter(path => path.startsWith('particle')), []);
});

test('After Dark changes only the colours', () => {
    for (const still of [false, true]) {
        const day = wind({ still }), night = wind({ still, night: true });
        const stops = spec => spec.live['sample.colorscale.stops'];
        assert.deepEqual([stops(day), stops(night)], [WIND_STOPS.day, WIND_STOPS.night]);
        const blank = spec => JSON.stringify({ ...spec, live: { ...spec.live, 'sample.colorscale.stops': null } }).replaceAll(JSON.stringify(stops(spec)), 'null');
        assert.equal(blank(day), blank(night));
    }
});

test("rain is the library's own radar with only its rain colours changed", () => {
    const spec = weatherLayerSpec({ layer: 'rain', night: true, still: true, windKmh: 9, zoom: 14, pixelRatio: 3 });
    // As options, the scale would replace snow's and mixed rain's too; checked against MapsGL 1.11.0.
    assert.deepEqual([spec.id, spec.options], ['radar', undefined]);
    assert.deepEqual(spec.live, { opacity: 0.8, 'sample.colorscale.masks[0].colorscale.stops': RAIN_STOPS });
});

test('rain is old after 10 minutes, wind after 30', () => {
    const at = 1_000_000;
    assert.equal(layerIsOld('rain', at, at + 9 * MINUTE), false);
    assert.equal(layerIsOld('rain', at, at + 11 * MINUTE), true);
    assert.equal(layerIsOld('wind', at, at + 29 * MINUTE), false);
    assert.equal(layerIsOld('wind', at, at + 31 * MINUTE), true);
});

test('the status is honest about the map first', () => {
    assert.equal(weatherLayerStatus({ mapError: true, mapReady: true, host: 'ready' }), 'unavailable');
    assert.equal(weatherLayerStatus({ mapPaused: true, mapReady: true, host: 'ready' }), 'paused');
    assert.equal(weatherLayerStatus({ mapError: true, mapPaused: true, host: 'ready' }), 'unavailable');
    assert.equal(weatherLayerStatus({ mapReady: false, host: 'ready' }), 'loading');
    assert.equal(weatherLayerStatus({ mapReady: true, host: null }), 'loading');
    for (const host of ['loading', 'ready', 'failed', 'unavailable']) assert.equal(weatherLayerStatus({ mapReady: true, host }), host);
});
