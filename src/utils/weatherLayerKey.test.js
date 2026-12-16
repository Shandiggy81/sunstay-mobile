import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWind } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';
import { weatherLayerKey } from './weatherLayerKey.js';

const southerly = { windKmh: 9, windDirection: 180 };
const key = (more = {}) => weatherLayerKey({ layer: 'wind', status: 'ready', weather: southerly, zoom: 10, ...more });

test('no layer, no key', () => {
    assert.equal(key({ layer: null }), null);
});

test('wind says what the header says', () => {
    assert.deepEqual(key(), {
        layer: 'wind', state: 'info', title: 'Light breeze now', detail: '9 km/h from the south', arrow: 0, scale: false,
    });
    for (const windKmh of [6, 9, 25, 35, 60]) {
        const weather = { windKmh, windDirection: 225 }, header = presentWind(weather), view = key({ weather });
        assert.equal(view.title, `${describeWind(header.speedKmh)} now`);
        assert.equal(view.detail, `${header.speedLabel} from the south-west`);
        assert.equal(view.arrow, 45, 'the arrow points where the wind is going');
    }
});

test("a calm wind gets no direction, so the arrow can't point against the streaks", () => {
    for (const windKmh of [1, 3, 5]) for (const zoom of [10, 14]) {
        const view = key({ weather: { windKmh, windDirection: 270 }, zoom });
        assert.equal(view.title, 'Calm now');
        assert.equal(view.detail, zoom === 10 ? `${windKmh} km/h` : 'Zoom out to see it.');
        assert.equal(view.arrow, null);
    }
});

test('a direction stored the other way still counts, north included', () => {
    const view = key({ weather: { windKmh: 12, wind: { deg: 0 } } });
    assert.equal(view.detail, '12 km/h from the north');
    assert.equal(view.arrow, 180);
});

test("wind's words don't wait for the streaks", () => {
    assert.deepEqual(key({ status: 'loading' }), key({ status: 'ready' }));
});

test('zoomed in close it says how to see it', () => {
    assert.equal(key({ zoom: 13 }).detail, 'Zoom out to see it.');
    assert.equal(key({ zoom: 13 }).title, 'Light breeze now');
    assert.equal(key({ zoom: 12 }).detail, '9 km/h from the south');
    assert.equal(key({ zoom: undefined }).detail, '9 km/h from the south');
});

test('it never invents a reading', () => {
    const bare = { layer: 'wind', state: 'info', title: 'Wind now', detail: null, arrow: null, scale: false };
    assert.deepEqual(key({ weather: null }), bare);
    assert.deepEqual(key({ weather: { windKmh: null, windDirection: 180 } }), bare);
    assert.deepEqual(key({ weather: { windKmh: 9, windDirection: null } }), { ...bare, title: 'Light breeze now', detail: '9 km/h' });
    assert.deepEqual(key({ weather: { windKmh: 0, windDirection: 180 } }), { ...bare, title: 'Calm now', detail: '0 km/h' });
    assert.equal(key({ weather: null, zoom: 14 }).detail, 'Zoom out to see it.');
    const odd = [null, undefined, {}, { windKmh: Number.NaN, windDirection: Number.NaN }, { windKmh: 9, windDirection: 'SW' }, { windKmh: '', wind: {} }];
    for (const weather of odd) for (const layer of ['wind', 'rain']) for (const status of ['loading', 'ready', 'failed', 'unavailable']) {
        const view = weatherLayerKey({ layer, status, weather, zoom: 10 });
        assert.doesNotMatch(`${view.title} ${view.detail ?? ''}`.replace(/^null /, ''), /null|undefined|NaN/, JSON.stringify({ weather, layer, status }));
    }
});

test('rain waits for the radar before explaining an empty map', () => {
    assert.deepEqual(key({ layer: 'rain', status: 'loading' }),
        { layer: 'rain', state: 'loading', title: 'Loading rain radar...', detail: null, arrow: null, scale: false });
    assert.deepEqual(key({ layer: 'rain', status: 'ready' }),
        { layer: 'rain', state: 'info', title: null, detail: 'No colour means no rain.', arrow: null, scale: true });
});

test('rain is still drawn up close, so nothing asks you to zoom out', () => {
    assert.equal(key({ layer: 'rain', zoom: 16 }).detail, 'No colour means no rain.');
});

test("a paused map speaks for itself, so the key can't cover its Resume map button", () => {
    for (const layer of ['rain', 'wind']) assert.equal(key({ layer, status: 'paused' }), null);
});

test('a failure says what to do', () => {
    const problem = { state: 'problem', arrow: null, scale: false };
    assert.deepEqual(key({ status: 'failed' }), { layer: 'wind', title: "Wind map didn't load", detail: 'Turn it off and on to try again.', ...problem });
    assert.deepEqual(key({ layer: 'rain', status: 'failed' }), { layer: 'rain', title: "Rain radar didn't load", detail: 'Turn it off and on to try again.', ...problem });
    assert.deepEqual(key({ status: 'unavailable' }), { layer: 'wind', title: "Wind map isn't available right now", detail: null, ...problem });
    assert.deepEqual(key({ layer: 'rain', status: 'unavailable' }), { layer: 'rain', title: "Rain radar isn't available right now", detail: null, ...problem });
});
