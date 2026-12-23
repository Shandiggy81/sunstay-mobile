import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherLayerHost } from './weatherLayerHost.js';
import { RAIN_STOPS, WIND_BANDS } from './weatherScales.js';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, START = Date.UTC(2026, 11, 16, 5);
const pause = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
// A limit short enough to run out in a test. Only for tests about running out: a busy computer can use it up at any pause.
const SOON = 25;
const wind = { layer: 'wind', windKmh: 9 }, rain = { layer: 'rain', windKmh: 9 }, off = { layer: null };

function emitter() {
    const listeners = {};
    return {
        on(name, fn) { (listeners[name] ??= []).push(fn); },
        off(name, fn) { listeners[name] = (listeners[name] ?? []).filter(f => f !== fn); },
        emit(name) { for (const fn of listeners[name] ?? []) fn(); },
        listening() { return Object.values(listeners).flat().length; },
    };
}

class Account { constructor(id, secret) { Object.assign(this, { id, secret }); } }

/**
 * A stand-in for the Xweather library that keeps what matters on the real one:
 * - layers stay put when hidden;
 * - moving the clock while a streaks layer exists, shown or hidden, stops its
 *   streaks for good;
 * - it never starts on a map that was still loading when it was made.
 */
class MapboxMapController {
    constructor(map, { account }) {
        const { library, controllers } = map.fake;
        const events = emitter(), layers = new Map(), timeline = {
            span: [new Date(START - DAY), new Date(START)], position: null,
            get startDate() { return this.span[0]; }, set startDate(d) { this.span[0] = d; spoil(); },
            get endDate() { return this.span[1]; }, set endDate(d) { this.span[1] = d; spoil(); },
            goTo(position) { this.position = position; spoil(); },
        };
        const spoil = () => { for (const layer of layers.values()) if (layer.id === 'wind-particles') layer.spoiled = true; };
        Object.assign(this, {
            map, account, library, layers, timeline, isReady: library.ready && map.isStyleLoaded(), disposed: false, adds: [],
            once: events.on, off: events.off,
            becomeReady() { this.isReady = true; events.emit('load'); },
        });
        controllers.push(this);
    }
    addWeatherLayer(id, options) {
        if (this.library.refusesLayers) throw new Error('Style is not done loading');
        const layer = { id, options, visible: true, spoiled: false, paint: {}, source: emitter(), ...emitter(), setPaintProperty(path, value) { this.paint[path] = value; this.changes = (this.changes ?? 0) + 1; } };
        this.layers.set(id, layer);
        this.adds.push(id);
        return layer;
    }
    removeWeatherLayer(id) { this.layers.delete(id); }
    /** The wind data at a point, as the real library answers: `{ [layer]: { value (m/s), angle, nodata } }`. */
    query(coord) { this.queries = (this.queries ?? 0) + 1; return this.library.windAt?.(coord); }
    setWeatherLayerVisibility(id, visible) { this.layers.get(id).visible = visible; }
    dispose() { this.disposed = true; this.layers.clear(); }
}

// The limits are long here, so each test ends by putting its hosts away. Left running, they would hold up the whole file.
const hosts = [];
afterEach(() => { for (const host of hosts.splice(0)) host.dispose(); });

/** One map and its host. Pass `module` to give a second map the library a first one used. */
function setup({ zoom = 10, loaded = true, ready = true, credentials = { id: 'id', secret: 'secret' }, module = { MapboxMapController, Account }, ...options } = {}) {
    const controllers = [], statuses = [], errors = [], times = [], clock = { now: START };
    const library = { ready, downloads: 0, fails: false, refusesLayers: false };
    const map = {
        ...emitter(), zoom, loaded, getZoom: () => map.zoom, isStyleLoaded: () => map.loaded, fake: { library, controllers },
        bounds: { west: 144.85, south: -37.98, east: 145.1, north: -37.68 },
        getBounds: () => ({ getWest: () => map.bounds.west, getSouth: () => map.bounds.south, getEast: () => map.bounds.east, getNorth: () => map.bounds.north }),
    };
    const host = createWeatherLayerHost({
        map, credentials, pixelRatio: 2, now: () => clock.now, readyTimeoutMs: 10_000, loadTimeoutMs: 10_000, settleMs: 1,
        onTime: time => times.push(time),
        loadLibrary: async () => {
            library.downloads += 1;
            await library.arrives;
            if (library.fails) throw new Error('Failed to fetch dynamically imported module');
            return module;
        },
        onStatus: (status, error) => { statuses.push(status); if (error) errors.push(error.message); },
        ...options,
    });
    hosts.push(host);
    const controller = () => controllers.at(-1);
    return {
        host, map, module, library, controllers, controller, statuses, errors, times, clock,
        layer: id => controller()?.layers.get(id),
        onMap: () => [...(controller()?.layers.values() ?? [])].filter(l => l.visible && !l.spoiled).map(l => l.id),
        zoomTo(z) { map.zoom = z; map.emit('zoom'); },
        zoomSettles(z) { map.zoom = z; map.emit('zoom'); map.emit('zoomend'); map.emit('moveend'); return pause(5); },
        moveTo(bounds) { map.bounds = bounds; map.emit('moveend'); },
    };
}

test("the library isn't downloaded until a layer is asked for", async () => {
    const t = setup();
    await t.host.set(off);
    assert.equal(t.library.downloads, 0);
    assert.deepEqual(t.statuses, []);
});

test('turning rain on adds the radar and reports loading, then ready on its first tile', async () => {
    const t = setup({ loadTimeoutMs: SOON });
    await t.host.set(rain);
    assert.deepEqual(t.onMap(), ['radar']);
    assert.deepEqual({ ...t.controller().account }, { id: 'id', secret: 'secret' });
    assert.deepEqual(t.statuses, ['loading']);
    t.layer('radar').emit('tile:load');
    t.layer('radar').emit('tile:load');
    await pause(40);
    assert.deepEqual(t.statuses, ['loading', 'ready'], 'and the time limit no longer applies');
});

test('the rain colours go on after the layer does, and again after an update', async () => {
    const t = setup();
    const painted = () => t.layer('radar').paint['sample.colorscale.masks[0].colorscale.stops'];
    await t.host.set(rain);
    assert.equal(t.layer('radar').options, undefined);
    assert.equal(painted(), RAIN_STOPS);
    t.layer('radar').emit('tile:load');
    t.clock.now += 11 * MINUTE;
    await t.host.refreshIfOld();
    assert.deepEqual(t.controller().adds, ['radar', 'radar']);
    assert.equal(painted(), RAIN_STOPS);
});

test("the time given is the layer's own newest one that isn't in the future", async () => {
    const t = setup();
    const at = minutes => new Date(START + minutes * MINUTE);
    const gives = (id, ...minutes) => { t.layer(id).source.metadata = { getAllValidTimes: () => minutes.map(at) }; };
    await t.host.set(rain);
    assert.deepEqual(t.times, [], 'nothing until it shows');
    gives('radar', -12, -2, -7, 8);
    t.layer('radar').emit('tile:load');
    t.layer('radar').emit('tile:load');
    assert.deepEqual(t.times, [{ layer: 'rain', at: at(-2) }]);
    await t.host.set(wind);
    assert.deepEqual(t.times.at(-1), null, 'the rain time never stands in for the wind');
    t.layer('wind-particles').emit('tile:load');
    assert.deepEqual(t.times.length, 2, 'no times given, none made up');
    await t.host.set(rain);
    assert.deepEqual(t.times.at(-1), { layer: 'rain', at: at(-2) });
    await t.host.set({ layer: null });
    assert.deepEqual(t.times.at(-1), null);
});

test('one at a time', async () => {
    const t = setup();
    await t.host.set(rain);
    t.layer('radar').emit('tile:load');
    await t.host.set(wind);
    assert.deepEqual(t.onMap(), ['wind-particles']);
    assert.equal(t.controllers.length, 1);
    assert.equal(t.statuses.at(-1), 'loading', 'the status is about the wind now');
    t.layer('radar').emit('tile:load');
    assert.equal(t.statuses.at(-1), 'loading', "a late radar tile says nothing about the wind");
});

test("off hides and doesn't remove; on again shows the same layer without loading", async () => {
    const t = setup();
    await t.host.set(wind);
    t.layer('wind-particles').emit('tile:load');
    await t.host.set(off);
    assert.deepEqual(t.onMap(), []);
    assert.equal(t.statuses.at(-1), null);
    await t.host.set(wind);
    assert.deepEqual(t.onMap(), ['wind-particles']);
    assert.deepEqual(t.controller().adds, ['wind-particles'], 'added once');
    assert.deepEqual(t.statuses, ['loading', 'ready', null, 'ready']);
});

test('quick taps while the library downloads end on the last one, with one controller', async () => {
    const t = setup({ ready: false });
    let arrive;
    t.library.arrives = new Promise(resolve => { arrive = resolve; });
    const taps = [wind, rain, off, rain, wind].map(request => t.host.set(request));
    arrive();
    await pause(5);
    t.controller().becomeReady();
    await Promise.all(taps);
    assert.equal(t.controllers.length, 1);
    assert.deepEqual(t.controller().adds, ['wind-particles'], 'the rain was never added');
    assert.deepEqual(t.onMap(), ['wind-particles']);
});

test('switched off again before the library arrives, nothing is built', async () => {
    const t = setup();
    let arrive;
    t.library.arrives = new Promise(resolve => { arrive = resolve; });
    const taps = [wind, off].map(request => t.host.set(request));
    arrive();
    await Promise.all(taps);
    assert.equal(t.controllers.length, 0);
    assert.deepEqual(t.statuses, ['loading', null]);
});

test('a lost map gets nothing', async () => {
    const early = setup();
    let arrive;
    early.library.arrives = new Promise(resolve => { arrive = resolve; });
    const asked = early.host.set(rain);
    early.host.dispose();
    arrive();
    await asked;
    assert.equal(early.controllers.length, 0, 'lost while downloading');

    const late = setup({ ready: false });
    const waiting = late.host.set(wind);
    await pause(5);
    late.host.dispose();
    late.controller().becomeReady();
    await waiting;
    assert.deepEqual(late.controller().adds, [], 'lost while the library was starting');
    assert.equal(late.controller().disposed, true);
    assert.equal(late.map.listening(), 0, 'no longer listening to the map');

    const shown = setup({ loadTimeoutMs: SOON });
    await shown.host.set(wind);
    const streaks = shown.layer('wind-particles');
    shown.host.dispose();
    streaks.emit('tile:load');
    await shown.host.set(rain);
    await pause(40);
    for (const t of [early, late, shown]) assert.deepEqual(t.statuses, ['loading'], 'nothing is reported after it goes');
});

test('no key is unavailable and downloads nothing', async () => {
    const t = setup({ credentials: null });
    await t.host.set(wind);
    assert.deepEqual(t.statuses, ['unavailable']);
    assert.equal(t.library.downloads, 0);
});

test("a failed download is tried again next time it's turned on, not on a weather update", async () => {
    const t = setup();
    t.library.fails = true;
    await t.host.set(wind);
    assert.deepEqual(t.statuses, ['loading', 'failed']);
    assert.match(t.errors[0], /Failed to fetch/);
    await t.host.set({ ...wind, windKmh: 12 });
    await t.zoomSettles(10.4);
    assert.equal(t.library.downloads, 1, 'no retry on its own');
    t.library.fails = false;
    await t.host.set(off);
    await t.host.set(wind);
    assert.deepEqual(t.onMap(), ['wind-particles']);
    assert.equal(t.statuses.at(-1), 'loading');
});

test('a controller that never gets ready is thrown away and replaced next time', async () => {
    const t = setup({ ready: false, readyTimeoutMs: SOON });
    await t.host.set(rain);
    assert.equal(t.statuses.at(-1), 'failed');
    assert.equal(t.controllers[0].disposed, true);
    t.library.ready = true;
    await t.host.set(off);
    await t.host.set(rain);
    assert.equal(t.controllers.length, 2);
    assert.deepEqual(t.onMap(), ['radar']);
});

test('no tile in time, refused tiles and a refused layer list all report failed; a late tile makes it ready', async () => {
    const trouble = {
        'no tile in time': () => pause(40),
        'tiles refused': layer => layer.emit('tile:error'),
        'layer list refused': layer => layer.source.emit('metadata:error'),
    };
    for (const [name, happens] of Object.entries(trouble)) {
        const t = setup({ loadTimeoutMs: SOON });
        await t.host.set(rain);
        await happens(t.layer('radar'));
        assert.deepEqual(t.statuses, ['loading', 'failed'], name);
        t.layer('radar').emit('tile:load');
        assert.equal(t.statuses.at(-1), 'ready', `${name}, then a tile`);
    }
});

test('one refused tile after the map has loaded is not a failure', async () => {
    const t = setup();
    await t.host.set(rain);
    t.layer('radar').emit('tile:load');
    t.layer('radar').emit('tile:error');
    assert.equal(t.statuses.at(-1), 'ready');
});

test('off and on after a failure takes the layer out and puts it back', async () => {
    const t = setup();
    await t.host.set(wind);
    const first = t.layer('wind-particles');
    first.emit('tile:error');
    await t.host.set(off);
    await t.host.set(wind);
    assert.notEqual(t.layer('wind-particles'), first);
    assert.deepEqual(t.onMap(), ['wind-particles']);
    assert.equal(t.statuses.at(-1), 'loading');
    first.emit('tile:load');
    assert.equal(t.statuses.at(-1), 'loading', 'the old layer has no say');
    t.layer('wind-particles').emit('tile:load');
    assert.equal(t.statuses.at(-1), 'ready');
});

test('an old layer is brought up to date once', async () => {
    for (const [request, id, minutes] of [[rain, 'radar', 11], [wind, 'wind-particles', 31]]) {
        const t = setup();
        await t.host.set(request);
        t.layer(id).emit('tile:load');
        t.clock.now += (minutes - 2) * MINUTE;
        await t.host.refreshIfOld();
        assert.deepEqual(t.controller().adds, [id], `${id} is still fresh`);
        t.clock.now += 2 * MINUTE;
        await t.host.refreshIfOld();
        await t.host.refreshIfOld();
        assert.deepEqual(t.controller().adds, [id, id], `${id} replaced once`);
        assert.deepEqual(t.onMap(), [id], `${id} is still drawing`);
        const { timeline } = t.controller();
        assert.equal(timeline.endDate.getTime(), t.clock.now);
        assert.equal(timeline.endDate - timeline.startDate, DAY, 'the same length of time as before');
        assert.equal(timeline.position, 1, 'and the newest moment of it');
    }
});

test('a layer turned on later uses the weather of that moment', async () => {
    const t = setup();
    await t.host.set(wind);
    await t.host.set(rain);
    await t.host.set(off);
    t.clock.now += 40 * MINUTE;
    await t.host.set(wind);
    assert.equal(t.controller().timeline.endDate.getTime(), t.clock.now);
    assert.deepEqual(t.onMap(), ['wind-particles']);
});

test('covered: streaks stop and rain stays, and neither is refreshed; uncovered: they come back, up to date', async () => {
    const t = setup();
    await t.host.set(wind);
    t.layer('wind-particles').emit('tile:load');
    await t.host.set({ ...wind, covered: true });
    assert.deepEqual(t.onMap(), []);
    t.clock.now += 31 * MINUTE;
    await t.host.refreshIfOld();
    assert.deepEqual(t.controller().adds, ['wind-particles']);
    await t.host.set({ ...wind, covered: false });
    assert.deepEqual(t.controller().adds, ['wind-particles', 'wind-particles']);
    assert.deepEqual(t.onMap(), ['wind-particles']);

    const r = setup();
    await r.host.set(rain);
    await r.host.set({ ...rain, covered: true });
    r.clock.now += 11 * MINUTE;
    await r.host.refreshIfOld();
    await r.host.set({ ...rain, covered: true, windKmh: 12 });
    assert.deepEqual(r.onMap(), ['radar']);
    assert.deepEqual(r.controller().adds, ['radar']);
    await r.host.set(rain);
    assert.deepEqual(r.controller().adds, ['radar', 'radar']);
});

test("a layer covered before its first tile isn't called a failure", async () => {
    const t = setup({ loadTimeoutMs: SOON });
    await t.host.set(wind);
    await t.host.set({ ...wind, covered: true });
    await pause(40);
    assert.equal(t.statuses.at(-1), 'loading');
    await t.host.set(wind);
    await pause(40);
    assert.equal(t.statuses.at(-1), 'failed', 'the time limit starts again once it can be seen');
});

test('zooming fades the streaks, and past 13 they stop until you zoom back out', async () => {
    const t = setup();
    await t.host.set(wind);
    const streaks = t.layer('wind-particles');
    t.zoomTo(12.25);
    assert.equal(streaks.paint.opacity, 0.5);
    await t.zoomSettles(13.4);
    assert.equal(streaks.paint.opacity, 0);
    assert.deepEqual(t.onMap(), []);
    t.zoomTo(12.25);
    await pause(5);
    assert.deepEqual(t.onMap(), ['wind-particles'], 'back before the zoom has settled');
    assert.equal(streaks.paint.opacity, 0.5);
    assert.deepEqual(t.controller().adds, ['wind-particles']);
});

test('wind turned on while zoomed in waits, and never reports failed', async () => {
    const t = setup({ zoom: 14, loadTimeoutMs: SOON });
    await t.host.set(wind);
    await pause(40);
    assert.deepEqual(t.onMap(), []);
    assert.deepEqual(t.statuses, ['loading']);
    await t.zoomSettles(11);
    assert.deepEqual(t.onMap(), ['wind-particles']);
});

test('rain ignores the zoom', async () => {
    const t = setup();
    await t.host.set(rain);
    await t.zoomSettles(15);
    assert.deepEqual(t.onMap(), ['radar']);
    assert.equal(t.layer('radar').changes, 2, 'its colours and fade, once');
});

test('density changes only when the zoom settles on a new value', async () => {
    const t = setup({ zoom: 10 });
    await t.host.set(wind);
    const streaks = t.layer('wind-particles');
    assert.equal(streaks.options.paint.particle.density, 16);
    assert.equal(streaks.changes, undefined, 'added as it should look, so nothing to correct');
    t.zoomTo(10.98);
    assert.equal('particle.density' in streaks.paint, false, 'not mid-zoom: a change restarts the streaks');
    await t.zoomSettles(10.98);
    assert.equal(streaks.paint['particle.density'], 32);
    const before = streaks.changes;
    await t.zoomSettles(10.97);
    assert.equal(streaks.changes, before, 'same density, nothing sent');
});

test('After Dark and a new wind speed change a live layer without adding it again', async () => {
    const t = setup();
    await t.host.set(wind);
    const streaks = t.layer('wind-particles');
    await t.host.set({ ...wind, night: true });
    assert.equal(streaks.paint['sample.colorscale.stops'][1], WIND_BANDS[0].night);
    await t.host.set({ ...wind, night: true, windKmh: 40 });
    assert.equal(streaks.paint['particle.speedFactor'], 2.25, 'with no wind data to read, the header sets the speed');
    assert.deepEqual(t.controller().adds, ['wind-particles']);
});

// 7.4 m/s is 26.6 km/h, so 27 rounded up, along the top of the screen; 4 m/s everywhere else.
const windyNorth = ({ lat }) => ({ 'conditions.wind_speed.particle': { value: lat > -37.75 ? 7.4 : 4, angle: 3.6, nodata: false } });

test("streaks keep to the speed the fastest wind on screen allows, read from the wind data as it arrives, not the header's", async () => {
    const t = setup();
    t.library.windAt = windyNorth;
    await t.host.set({ ...wind, windKmh: 16 });
    const streaks = t.layer('wind-particles');
    assert.equal(streaks.options.paint.particle.speedFactor, 5, 'until the data arrives, the header: 16 km/h is under the hold');
    streaks.emit('tile:load');
    const fastest = 27 * streaks.paint['particle.speedFactor'];
    assert.ok(Math.abs(fastest - 18 * 5) < 1e-9, `the fastest streak moves as 18 km/h at full speed would, not ${fastest / 5}`);
    assert.deepEqual(t.controller().adds, ['wind-particles'], 'the same layer, its speed changed');
});

test('moving the map reads the wind data again, and the same answer sends nothing', async () => {
    const t = setup();
    t.library.windAt = windyNorth;
    await t.host.set({ ...wind, windKmh: 16 });
    const streaks = t.layer('wind-particles');
    streaks.emit('tile:load');
    const changes = streaks.changes;
    t.moveTo({ west: 144.86, south: -37.99, east: 145.11, north: -37.69 });
    assert.equal(streaks.changes, changes, 'still 27 km/h at the fastest');
    t.library.windAt = () => ({ 'conditions.wind_speed.particle': { value: 4, angle: 3.6, nodata: false } });
    t.moveTo({ west: 144.85, south: -38.3, east: 145.1, north: -38 });
    assert.equal(streaks.paint['particle.speedFactor'], 5, 'out of the wind: full speed again');
});

test("wind data that can't be read leaves the header in charge, and nothing is reported", async () => {
    const t = setup();
    t.library.windAt = () => { throw new Error('no data here'); };
    await t.host.set({ ...wind, windKmh: 40 });
    const streaks = t.layer('wind-particles');
    streaks.emit('tile:load');
    t.moveTo({ west: 144.86, south: -37.99, east: 145.11, north: -37.69 });
    assert.equal(streaks.options.paint.particle.speedFactor, 2.25);
    assert.equal('particle.speedFactor' in streaks.paint, false, 'nothing to correct');
    assert.deepEqual(t.statuses, ['loading', 'ready']);
    assert.deepEqual(t.errors, []);
});

test("rain and the reduced-motion arrows don't read the wind data", async () => {
    const t = setup();
    t.library.windAt = windyNorth;
    await t.host.set(rain);
    t.layer('radar').emit('tile:load');
    t.moveTo({ west: 144.86, south: -37.99, east: 145.11, north: -37.69 });
    await t.host.set({ ...wind, still: true });
    t.layer('wind-dir').emit('tile:load');
    t.moveTo({ west: 144.85, south: -37.98, east: 145.1, north: -37.68 });
    assert.equal(t.controller().queries, undefined);
});

test('reduced motion swaps streaks for arrows', async () => {
    const t = setup();
    await t.host.set(wind);
    await t.host.set({ ...wind, still: true });
    assert.deepEqual(t.onMap(), ['wind-dir']);
});

test('a library error is reported as failed, never thrown', async () => {
    const t = setup();
    t.library.refusesLayers = true;
    await t.host.set(rain);
    assert.deepEqual(t.statuses, ['loading', 'failed']);
    assert.match(t.errors[0], /Style is not done loading/);
    t.library.refusesLayers = false;
    await t.host.set(off);
    await t.host.set(rain);
    assert.deepEqual(t.onMap(), ['radar']);
});

test("a layer that can't be brought up to date says so, and turning it on again starts afresh", async () => {
    const t = setup();
    await t.host.set(rain);
    t.layer('radar').emit('tile:load');
    t.controller().timeline = null;
    t.clock.now += 11 * MINUTE;
    await t.host.refreshIfOld();
    assert.equal(t.statuses.at(-1), 'failed');
    assert.equal(t.controllers[0].disposed, true);
    await t.host.set(off);
    await t.host.set(rain);
    assert.equal(t.controllers.length, 2);
    assert.deepEqual(t.onMap(), ['radar']);
});

test("zooming about doesn't put off the time limit", async () => {
    const t = setup({ loadTimeoutMs: 200 });
    await t.host.set(wind);
    await pause(140);
    await t.zoomSettles(10.5);
    await pause(140);
    assert.equal(t.statuses.at(-1), 'failed');
});

test("slow weather gets 30 seconds to arrive before it's called a failure", async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { host, statuses } = setup({ loadTimeoutMs: undefined }); // the app's own limit
    await host.set(wind);
    t.mock.timers.tick(29_000);
    assert.deepEqual(statuses, ['loading']);
    t.mock.timers.tick(1_000);
    assert.deepEqual(statuses, ['loading', 'failed']);
});

test('asked for while the map is still loading, it waits for the map and then works', async () => {
    const t = setup({ loaded: false });
    const asked = t.host.set(rain);
    await pause(5);
    t.map.emit('render');
    await pause(5);
    assert.equal(t.controllers.length, 0, 'the library would never start on this map yet');
    assert.deepEqual(t.statuses, ['loading']);
    t.map.loaded = true;
    t.map.emit('render');
    await asked;
    assert.deepEqual(t.onMap(), ['radar']);
    assert.deepEqual(t.statuses, ['loading']);
});

test('switched off, or the map lost, while the map is still loading: nothing is built', async () => {
    const off1 = setup({ loaded: false });
    const asked = [rain, off].map(request => off1.host.set(request));
    off1.map.loaded = true;
    await pause(5);
    off1.map.emit('render');
    await Promise.all(asked);
    const lost = setup({ loaded: false });
    const waiting = lost.host.set(wind);
    await pause(5);
    lost.host.dispose();
    lost.map.loaded = true;
    lost.map.emit('render');
    await waiting;
    for (const t of [off1, lost]) {
        assert.equal(t.controllers.length, 0);
    }
    assert.equal(lost.map.listening(), 0, 'no longer listening to the map');
    assert.deepEqual(lost.statuses, ['loading']);
});

test('a map that never finishes loading reports failed, and turning it on again tries again', async () => {
    const t = setup({ loaded: false, readyTimeoutMs: SOON });
    await t.host.set(wind);
    assert.deepEqual(t.statuses, ['loading', 'failed']);
    assert.equal(t.controllers.length, 0);
    t.map.loaded = true;
    await t.host.set(off);
    await t.host.set(wind);
    assert.deepEqual(t.onMap(), ['wind-particles']);
});

test("once a map that drew streaks has gone, the next map's wind is arrows: the library can't draw streaks twice", async () => {
    const first = setup();
    await first.host.set(wind);
    first.host.dispose();
    const second = setup({ module: first.module });
    await second.host.set(wind);
    assert.deepEqual(second.onMap(), ['wind-dir']);
    second.layer('wind-dir').emit('tile:load');
    assert.deepEqual(second.statuses, ['loading', 'ready']);
    await second.zoomSettles(13.4);
    assert.deepEqual(second.onMap(), [], 'and they fade out with the zoom as streaks do');
});

test('a lost map that only ever showed rain leaves streaks to the next one', async () => {
    const first = setup();
    await first.host.set(rain);
    first.host.dispose();
    const second = setup({ module: first.module });
    await second.host.set(wind);
    assert.deepEqual(second.onMap(), ['wind-particles']);
});
