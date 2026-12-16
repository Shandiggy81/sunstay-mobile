import test from 'node:test';
import assert from 'node:assert/strict';
import {
    layerIsOld, nextWeatherLayer, weatherLayerAfterMapLoss, weatherLayerSpec, weatherLayerStatus,
    windDensity, windOpacity, windSpeedFactor,
} from './weatherLayers.js';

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
    assert.equal(windDensity(10.25), 20);
    assert.equal(windDensity(9.98), 32);
    assert.equal(windDensity(11.23), 20);
    assert.equal(windDensity(12), 16);
    const seen = new Set();
    for (let z = 900; z <= 1300; z++) seen.add(windDensity(z / 100));
    assert.deepEqual([...seen].sort((a, b) => a - b), [16, 20, 24, 28, 32]);
    assert.equal(windDensity(undefined), 32);
});

test('speed holds at what 20 km/h gives', () => {
    assert.equal(windSpeedFactor(9, 2), 5);
    assert.equal(windSpeedFactor(20, 2), 5);
    assert.equal(windSpeedFactor(40, 2), 2.5);
    assert.equal(windSpeedFactor(50, 2), 2);
    assert.equal(windSpeedFactor(null, 2), 5, 'no reading: the everyday speed');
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
        assert.equal(stops(day)[1], '#0ea5e9');
        assert.equal(stops(night)[1], '#bae6fd');
        const blank = spec => JSON.stringify({ ...spec, live: { ...spec.live, 'sample.colorscale.stops': null } }).replaceAll(JSON.stringify(stops(spec)), 'null');
        assert.equal(blank(day), blank(night));
    }
});

test("rain is the library's own radar", () => {
    assert.deepEqual(weatherLayerSpec({ layer: 'rain', night: true, still: true, windKmh: 9, zoom: 14, pixelRatio: 3 }),
        { id: 'radar', options: undefined, live: {} });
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
