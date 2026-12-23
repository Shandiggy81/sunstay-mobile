/**
 * The only code that talks to the Xweather library (MapsGL) on the map.
 *
 * Callers say what should be on the map now, as often as they like. The host
 * works towards the latest request one step at a time, so quick taps can't
 * build two controllers or leave two layers on. It retries nothing by itself:
 * a failure is tried again when a layer is turned on again, or when the layer
 * next falls due for an update.
 */
import { whenControllerReady } from './mapsglReady.js';
import { fastestWindKmh, layerIsOld, weatherLayerSpec, windOpacity, windSamplePoints } from './weatherLayers.js';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const attempt = act => { try { act(); } catch { /* The map may already be gone. */ } };

/**
 * Copies of the library whose streaks were drawn on a map that has since gone.
 * The library keeps used streak buffers for later and would hand them to the
 * next map, which can't draw them. So after a lost map the wind is arrows,
 * which also asks less of a phone that has just run out of graphics memory.
 */
const streaksSpent = new WeakSet();

/**
 * @param {object} options
 * @param {object} options.map the Mapbox map
 * @param {{ id: string, secret: string } | null} options.credentials
 * @param {() => Promise<{ MapboxMapController: Function, Account: Function }>} options.loadLibrary
 * @param {(status: 'loading' | 'ready' | 'failed' | 'unavailable' | null, error?: Error) => void} [options.onStatus]
 * @param {(time: { layer: 'rain' | 'wind', at: Date } | null) => void} [options.onTime] the moment the weather on the map
 *   is for, from the service's own list of times; null while nothing is showing or it gives no times
 */
export function createWeatherLayerHost({
    map, credentials, loadLibrary, onStatus = () => {}, onTime = () => {}, pixelRatio = 2, now = Date.now,
    readyTimeoutMs = 15_000, loadTimeoutMs = 30_000, settleMs = 400,
}) {
    const layers = new Map(); // library id → { state, shown, retry, painted, parts, timer }
    let wanted = { layer: null };
    let library = null;
    let controller = null;
    let drewStreaks = false;
    let clockAt = 0; // the moment whose weather the layers show
    let windOnScreenKmh = null; // the fastest wind in the data on screen, which sets how fast the streaks go
    let setupFailed = false;
    let working = null;
    let reported = null;
    let reportedTime = null;
    let stopWaitingForMap = null;
    let disposed = false;

    const zoom = () => map.getZoom();
    const specFor = want => weatherLayerSpec({
        ...want, windKmh: windOnScreenKmh ?? want.windKmh, still: want.still || streaksSpent.has(library), zoom: zoom(), pixelRatio,
    });
    // Wind nobody can see isn't drawn: it would still redraw the map 60 times a second.
    const inSight = want => want.layer === 'rain' || (want.layer === 'wind' && !want.covered && windOpacity(zoom()) > 0);

    /** The newest of the layer's own times that isn't after the library's clock: the one it draws. */
    function timeShown(layer) {
        let newest = null;
        attempt(() => {
            for (const at of layer.parts[0]?.source?.metadata?.getAllValidTimes() ?? []) {
                if (at <= clockAt && (newest === null || at > newest)) newest = at;
            }
        });
        return newest;
    }

    function reportTime(status) {
        const at = status === 'ready' ? timeShown(layers.get(specFor(wanted).id)) : null;
        const key = at && `${wanted.layer} ${at.getTime()}`;
        if (disposed || key === reportedTime) return;
        reportedTime = key;
        onTime(at && { layer: wanted.layer, at });
    }

    function report(error) {
        let status = null;
        if (wanted.layer) {
            if (!credentials) status = 'unavailable';
            else if (setupFailed) status = 'failed';
            else status = layers.get(specFor(wanted).id)?.state ?? 'loading';
        }
        reportTime(status);
        if (disposed || status === reported) return;
        reported = status;
        onStatus(status, error);
    }

    function stopWaiting(layer) {
        clearTimeout(layer.timer);
        layer.timer = null;
    }

    function fail(layer, error) {
        stopWaiting(layer);
        layer.state = 'failed';
        report(error);
    }

    /**
     * The library only starts on a map with nothing left to load. Made any
     * earlier, it waits for a `load` event that has already been and gone.
     */
    function mapLoaded() {
        if (map.isStyleLoaded()) return undefined;
        return new Promise((resolve, reject) => {
            const finish = end => {
                clearTimeout(timer);
                map.off('render', check);
                stopWaitingForMap = null;
                end();
            };
            const check = () => { if (map.isStyleLoaded()) finish(resolve); };
            const timer = setTimeout(() => finish(() => reject(new Error('The map itself is still loading'))), readyTimeoutMs);
            stopWaitingForMap = () => finish(resolve);
            map.on('render', check);
        });
    }

    /** The one controller, built on first use and ready to take layers. */
    async function getReady() {
        if (!controller) {
            library = await loadLibrary();
            if (disposed || !wanted.layer) return;
            await mapLoaded();
            if (disposed || !wanted.layer) return;
            const { MapboxMapController, Account } = library;
            controller = new MapboxMapController(map, { account: new Account(credentials.id, credentials.secret) });
            clockAt = now();
        }
        await whenControllerReady(controller, { timeoutMs: readyTimeoutMs });
    }

    function forgetLayers() {
        layers.forEach(stopWaiting);
        layers.clear();
    }

    function forgetController() {
        const old = controller;
        controller = null;
        if (drewStreaks) streaksSpent.add(library);
        forgetLayers();
        attempt(() => old?.dispose());
    }

    /**
     * Moving the library's clock while a streaks layer exists, shown or hidden,
     * stops its streaks for good. So every layer comes out first, and the one
     * that's wanted goes back in afterwards.
     */
    async function bringUpToDate() {
        for (const id of layers.keys()) attempt(() => controller.removeWeatherLayer(id));
        forgetLayers();
        report();
        const { timeline } = controller;
        const end = new Date(now()), span = timeline.endDate - timeline.startDate;
        timeline.startDate = new Date(end - span);
        timeline.endDate = end;
        timeline.goTo(1);
        clockAt = now();
        await pause(settleMs);
    }

    function hide(id, layer) {
        if (!layer.shown) return;
        layer.shown = false;
        stopWaiting(layer);
        attempt(() => controller.setWeatherLayerVisibility(id, false));
    }

    function paint(layer, look) {
        for (const [path, value] of Object.entries(look)) {
            if (layer.painted[path] === value) continue;
            layer.painted[path] = value;
            for (const part of layer.parts) part.setPaintProperty(path, value);
        }
    }

    /**
     * Streaks move at the speed of the wind data under them, which can run well
     * ahead of the header's reading: on 17 Dec 2026 the wind on screen reached
     * 29 km/h while the header said 16, and the fastest streaks broke into dots.
     * So their speed goes by the fastest wind in that data on screen, read when
     * it arrives and whenever the map comes to rest.
     */
    function readWind() {
        if (disposed) return;
        const spec = specFor(wanted), layer = layers.get(spec.id);
        if (spec.id !== 'wind-particles' || !layer?.shown) return;
        let kmh = null;
        attempt(() => {
            const b = map.getBounds();
            const points = windSamplePoints({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
            kmh = fastestWindKmh(points.map(at => controller.query(at)));
        });
        if (kmh === null || kmh === windOnScreenKmh) return;
        windOnScreenKmh = kmh;
        attempt(() => paint(layer, specFor(wanted).live));
    }

    function add({ id, options, live }) {
        // `options` already carries the live paint, all but the fade. Without options, all of it is still to come.
        const painted = options ? { ...live, opacity: 1 } : { opacity: 1 };
        const layer = { state: 'loading', shown: true, retry: false, painted, parts: [], timer: null };
        layers.set(id, layer);
        drewStreaks ||= id === 'wind-particles';
        const mine = act => () => { if (!disposed && layers.get(id) === layer) act(); };
        const trouble = reason => mine(() => { if (layer.state === 'loading') fail(layer, new Error(reason)); });
        layer.parts = [].concat(controller.addWeatherLayer(id, options) ?? []);
        for (const part of layer.parts) {
            // The first tile means it works, even over a dry city with nothing to draw.
            part.on('tile:load', mine(() => {
                stopWaiting(layer);
                layer.state = 'ready';
                report();
                readWind();
            }));
            part.on('tile:error', trouble(`${id}: the map data was refused`));
            part.source?.on?.('metadata:error', trouble(`${id}: the list of map times was refused`));
        }
        return layer;
    }

    function show(spec) {
        let layer = layers.get(spec.id);
        try {
            layer ??= add(spec);
            paint(layer, spec.live);
            if (!layer.shown) {
                layer.shown = true;
                controller.setWeatherLayerVisibility(spec.id, true);
            }
        } catch (error) {
            fail(layers.get(spec.id), error);
            return;
        }
        // A refused or unreachable sign-in sends no event at all, so loading gets a time limit.
        // It's a long one: on the live site, wind that was on its way has taken more than 14 seconds.
        if (layer.state === 'loading') {
            layer.timer ??= setTimeout(() => fail(layer, new Error(`${spec.id}: nothing arrived in time`)), loadTimeoutMs);
        }
        report();
    }

    async function apply(want) {
        const visible = Boolean(credentials) && inSight(want);
        const id = visible ? specFor(want).id : null;
        for (const [other, layer] of layers) if (other !== id) hide(other, layer);
        report();
        if (!visible || setupFailed) return;
        const overtaken = () => disposed || want !== wanted;
        try {
            await getReady();
            if (overtaken()) return;
            if (layers.get(id)?.retry || (!want.covered && layerIsOld(want.layer, clockAt, now()))) await bringUpToDate();
            if (overtaken()) return;
        } catch (error) {
            if (disposed) return;
            forgetController();
            setupFailed = true;
            report(error);
            return;
        }
        show(specFor(want));
    }

    function work() {
        working ??= (async () => {
            let done = null;
            try {
                while (done !== wanted && !disposed) {
                    done = wanted;
                    await apply(done);
                }
            } finally {
                working = null;
            }
        })();
        return working;
    }

    function again() {
        wanted = { ...wanted };
        return work();
    }

    function onZoom() {
        if (wanted.layer !== 'wind') return;
        const spec = specFor(wanted), layer = layers.get(spec.id);
        if (layer?.shown) attempt(() => paint(layer, { opacity: spec.live.opacity }));
        else if (inSight(wanted)) again();
    }

    function onZoomEnd() {
        if (wanted.layer === 'wind') again();
    }

    map.on('zoom', onZoom);
    map.on('zoomend', onZoomEnd);
    map.on('moveend', readWind);

    return {
        /** What should be on the map now: { layer, night, still, windKmh, covered }. Resolves once it is. */
        async set(request) {
            if (disposed) return;
            const turnedOn = request.layer && request.layer !== wanted.layer;
            wanted = { ...request };
            if (turnedOn) {
                setupFailed = false;
                const layer = layers.get(specFor(wanted).id);
                if (layer?.state === 'failed') Object.assign(layer, { state: 'loading', retry: true });
            }
            report();
            await work();
        },

        /** Call now and then, and when someone comes back to the page. Does nothing unless the layer is old. */
        async refreshIfOld() {
            if (disposed || !controller || !wanted.layer || wanted.covered) return;
            if (layerIsOld(wanted.layer, clockAt, now())) await again();
        },

        /** The map is going away. */
        dispose() {
            if (disposed) return;
            disposed = true;
            attempt(() => map.off('zoom', onZoom));
            attempt(() => map.off('zoomend', onZoomEnd));
            attempt(() => map.off('moveend', readWind));
            attempt(() => stopWaitingForMap?.());
            forgetController();
        },
    };
}
