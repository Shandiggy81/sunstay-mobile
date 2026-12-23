import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWind } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';
import { weatherLayerKey } from './weatherLayerKey.js';
import { RAIN_BANDS, WIND_BANDS } from './weatherScales.js';

const southerly = { windKmh: 9, windDirection: 180 };
const key = (more = {}) => weatherLayerKey({ layer: 'wind', status: 'ready', weather: southerly, zoom: 10, ...more });

test('no layer, no key', () => {
    assert.equal(key({ layer: null }), null);
});

test('wind says what the header says', () => {
    const { scale, marker, ...words } = key();
    assert.deepEqual(words, {
        layer: 'wind', icon: 'windsock', state: 'info', title: 'Light breeze now', stamp: 'Forecast', detail: '9 km/h', from: 'From the south', arrow: 0,
        note: 'City-wide wind, not street by street.', forecast: null,
    });
    assert.deepEqual(scale.bands.map(band => band.label), WIND_BANDS.map(band => band.label));
    assert.ok(marker > 1 / 5 && marker < 2 / 5, 'the marker sits in the second band, Light');
    for (const windKmh of [6, 9, 25, 35, 60]) {
        const weather = { windKmh, windDirection: 225 }, header = presentWind(weather), view = key({ weather });
        assert.equal(view.title, `${describeWind(header.speedKmh)} now`);
        assert.equal(view.detail, header.speedLabel);
        assert.equal(view.from, 'From the south-west');
        assert.equal(view.arrow, 45, 'the arrow points where the wind is going');
    }
});

test("a calm wind gets no direction, so the arrow can't point against the streaks", () => {
    for (const windKmh of [1, 3, 5]) for (const zoom of [10, 14]) {
        const view = key({ weather: { windKmh, windDirection: 270 }, zoom });
        assert.equal(view.title, 'Calm now');
        assert.equal(view.detail, `${windKmh} km/h`);
        assert.deepEqual([view.arrow, view.from], [null, null]);
    }
});

test('a direction stored the other way still counts, north included', () => {
    const view = key({ weather: { windKmh: 12, wind: { deg: 0 } } });
    assert.equal(view.from, 'From the north');
    assert.equal(view.arrow, 180);
});

test("wind's words don't wait for the streaks", () => {
    assert.deepEqual(key({ status: 'loading' }), key({ status: 'ready' }));
});

test('gusts show only when they add something', () => {
    assert.equal(key({ weather: { ...southerly, windGusts: 31 } }).detail, '9 km/h, gusts to 31');
    for (const windGusts of [0, 9, 4, null, Number.NaN]) assert.equal(key({ weather: { ...southerly, windGusts } }).detail, '9 km/h');
});

test('it never passes city-wide wind off as this street', () => {
    for (const zoom of [undefined, 10, 12]) assert.equal(key({ zoom }).note, 'City-wide wind, not street by street.');
    const close = key({ zoom: 15 });
    assert.equal(close.note, 'City-wide wind. Buildings change it street by street. Zoom out for the map.');
    assert.deepEqual([close.title, close.detail, close.arrow], ['Light breeze now', '9 km/h', 0], 'the reading stays');
    assert.equal(close.stamp, 'Forecast');
});

test("a time is only the one the layer on the map gave", () => {
    const at = new Date('2026-12-23T03:40:00Z');
    assert.equal(key({ time: { layer: 'wind', at } }).note, 'City-wide wind at 2:40pm, not street by street.');
    assert.equal(key({ time: { layer: 'rain', at } }).note, 'City-wide wind, not street by street.');
    assert.equal(key({ layer: 'rain', time: { layer: 'rain', at } }).stamp, 'Observed 2:40pm');
    const unknown = key({ layer: 'rain', time: { layer: 'wind', at } });
    assert.deepEqual([unknown.stamp, unknown.detail], ['Observed', 'Scan time not given. No colour means no rain.']);
});

test('it never invents a reading', () => {
    const words = more => (({ title, detail, from, arrow, marker }) => ({ title, detail, from, arrow, marker }))(key(more));
    const bare = { title: 'Wind now', detail: null, from: null, arrow: null, marker: null };
    assert.deepEqual(words({ weather: null }), bare);
    assert.deepEqual(words({ weather: { windKmh: null, windDirection: 180 } }), bare);
    const { marker, ...known } = words({ weather: { windKmh: 9, windDirection: null } });
    assert.ok(marker > 0);
    assert.deepEqual(known, { title: 'Light breeze now', detail: '9 km/h', from: null, arrow: null });
    assert.deepEqual(words({ weather: { windKmh: 0, windDirection: 180 } }), { ...bare, title: 'Calm now', detail: '0 km/h', marker: 0 });
    const odd = [null, undefined, {}, { windKmh: Number.NaN, windDirection: Number.NaN }, { windKmh: 9, windDirection: 'SW' }, { windKmh: '', wind: {} }];
    for (const weather of odd) for (const layer of ['wind', 'rain']) for (const status of ['loading', 'ready', 'failed', 'unavailable']) {
        const view = weatherLayerKey({ layer, status, weather, zoom: 10 });
        assert.doesNotMatch([view.title, view.stamp, view.detail, view.from, view.note, view.forecast].map(text => text ?? '').join(' '), /null|undefined|NaN/, JSON.stringify({ weather, layer, status }));
    }
});

test('rain waits for the radar before explaining an empty map', () => {
    const loading = key({ layer: 'rain', status: 'loading' });
    assert.deepEqual([loading.state, loading.title, loading.detail, loading.scale], ['loading', 'Loading rain radar...', null, null]);
    const ready = key({ layer: 'rain', time: { layer: 'rain', at: new Date('2026-12-23T03:40:00Z') } });
    assert.deepEqual([ready.state, ready.title, ready.detail], ['info', 'Rain radar', 'No colour means no rain.']);
    assert.deepEqual(ready.scale.bands.map(band => band.label), RAIN_BANDS.map(band => band.label));
    assert.match(ready.scale.label, /Light: pale blue, up to 3 mm an hour\..*Heavy: red.*Extreme: deep red to purple, over 50 mm an hour\./);
});

test('the forecast keeps its own line, apart from what the radar saw', () => {
    const now = new Date('2026-12-23T03:40:00Z');
    const hours = chances => ({ ...southerly, hourly: { time: chances.map((_, i) => `2026-12-23T${14 + i}:00`), precipitation_probability: chances } });
    const forecast = chances => key({ layer: 'rain', weather: hours(chances), now }).forecast;
    assert.equal(forecast([10, 20, 70, 90]), 'Rain likely about 4pm (70%)');
    assert.equal(forecast([60, 20]), 'Rain likely this hour (60%)');
    assert.equal(forecast([10, 40, 20]), 'Rain not likely in the next 3 hours (40% at most)');
    assert.equal(key({ layer: 'rain', now }).forecast, null, 'no forecast, nothing said');
});

test('rain is still drawn up close, so nothing asks you to zoom out', () => {
    const { note, detail } = key({ layer: 'rain', zoom: 16 });
    assert.doesNotMatch(`${note} ${detail}`, /zoom/i);
});

test("a paused map speaks for itself, so the key can't cover its Resume map button", () => {
    for (const layer of ['rain', 'wind']) assert.equal(key({ layer, status: 'paused' }), null);
});

test('a failure says what to do', () => {
    const said = more => (({ state, title, detail, scale, forecast }) => [state, title, detail, scale, forecast])(key(more));
    assert.deepEqual(said({ status: 'failed' }), ['problem', "Wind map didn't load", 'Turn it off and on to try again.', null, null]);
    assert.deepEqual(said({ layer: 'rain', status: 'failed' }), ['problem', "Rain radar didn't load", 'Turn it off and on to try again.', null, null]);
    assert.deepEqual(said({ status: 'unavailable' }), ['problem', "Wind map isn't available right now", null, null, null]);
    assert.deepEqual(said({ layer: 'rain', status: 'unavailable' }), ['problem', "Rain radar isn't available right now", null, null, null]);
});
